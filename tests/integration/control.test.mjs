import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { serve } from '../../packages/server/index.mjs'
import { environment, base } from '../../packages/services/environment.mjs'
import { hash } from '../../packages/services/files.mjs'
import { discover } from '../../packages/services/control.mjs'

test('CLI matches one root, validates targets and waits for the chosen tab', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-control-test-'))
  const before = process.env.HOME
  process.env.HOME = temp
  t.after(() => {
    process.env.HOME = before
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const root = join(temp, 'workspace'),
    home = join(temp, '.studio')
  fs.mkdirSync(join(root, 'docs'), { recursive: true })
  fs.writeFileSync(join(root, 'docs/a b.md'), 'fictional body')
  fs.symlinkSync(join(root, 'docs/a b.md'), join(root, 'alias'))
  const opts = { root, home, wid: hash(root), base }
  const env = environment(opts)
  env.sync()
  const cli = async (...args) => {
    const { stdout } = await promisify(execFile)(process.execPath, [
      join(base, 'packages/cli/index.mjs'),
      '-w',
      root,
      ...args,
    ])
    return stdout
  }
  assert.equal(JSON.parse(await cli('status', '--json')).running, false)
  const app = await serve(opts, env, 0, true)
  t.after(() => {
    app.server.close()
    app.server.closeAllConnections()
  })
  assert.equal(await discover(join(root, 'docs')), undefined)
  assert.equal(await discover(root, join(root, '.studio')), undefined)
  const alias = join(temp, 'home-alias')
  fs.symlinkSync(temp, alias, 'dir')
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [join(base, 'packages/cli/index.mjs'), '-w', root, 'status', '--json'],
    { env: { ...process.env, HOME: alias } },
  )
  assert.equal(JSON.parse(stdout).port, app.server.address().port)
  const status = JSON.parse(await cli('status', '--json'))
  assert.equal(status.port, app.server.address().port)
  assert.equal(status.clients, 0)
  assert.equal((await fetch(app.url + '/control', { method: 'POST', body: '{}' })).ok, false)
  const token = (await (await fetch(app.url)).text()).match(/name="studio" content="([^"]+)"/)[1]
  const call = async (op, args) =>
    (
      await (
        await fetch(app.url + '/api', {
          method: 'POST',
          headers: { origin: app.url, 'x-studio': token },
          body: JSON.stringify({ op, args }),
        })
      ).json()
    ).value
  const tab = randomUUID(),
    other = randomUUID()
  const poll = async () => (await call('poll', { tab, visible: true, focused: true })).control
  await poll()
  await call('poll', { tab: other })
  const opening = cli('open', '--json', 'docs/', 'docs/a b.md', 'docs/a b.md')
  let job
  for (let i = 0; i < 100 && !job; i++) {
    await delay(30)
    job = await poll()
  }
  assert.deepEqual(
    job.items.map((i) => i.path),
    ['docs', 'docs/a b.md'],
  )
  assert(!JSON.stringify(job).includes('fictional body'))
  assert.equal((await call('poll', { tab: other })).control, undefined)
  const ack = { id: job.id, results: ['opened', 'focused'] }
  await call('controlAck', { ...ack, tab: other })
  assert.equal((await poll()).id, job.id)
  await call('controlAck', { ...ack, tab })
  assert.equal(JSON.parse(await opening).status, 'ok')
  assert.equal(await poll(), undefined)
  const client = await discover(root)
  assert.deepEqual((await client.open(['../bad', '/abs', 'alias', 'missing'])).results, [
    'blocked',
    'blocked',
    'blocked',
    'failed',
  ])
  await cli('init')
  await cli('skill', 'select', 'studio-workbench')
  assert(
    JSON.parse(await cli('skill', 'active', '--json')).some((s) => s.id === 'studio-workbench'),
  )
  assert.match(await cli('skill', 'show', 'studio-workbench'), /studio open --json/)
  await cli('skill', 'unselect', 'studio-workbench')
  await assert.rejects(cli('skill', 'show', 'studio-workbench'))
})
