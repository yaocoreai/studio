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
  const root = join(temp, 'explorer'),
    home = join(temp, '.studio')
  fs.mkdirSync(join(root, 'docs'), { recursive: true })
  fs.writeFileSync(join(root, 'docs/a b.md'), 'fictional body')
  fs.symlinkSync(join(root, 'docs/a b.md'), join(root, 'alias'))
  const opts = { root, home, base }
  const env = environment(opts)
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
  const probe = t.mock.method(process, 'kill', () => { throw Object.assign(Error(), {code:'EPERM'}) })
  try {
    assert.equal((await discover(root)).url, app.url)
  } finally { probe.mock.restore() }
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
  await assert.rejects(cli('open', 'docs/a b.md', '--verify'), /connected Studio tab/)
  await assert.rejects(cli('open', 'docs/a b.md', '--verify', '--no-open'), /--verify/)
  assert.equal(status.workspace, root)
  assert.equal(status.url, app.url)
  const all = JSON.parse((await promisify(execFile)(process.execPath, [
    join(base, 'packages/cli/index.mjs'), 'status', '--all', '--json',
  ])).stdout)
  assert.deepEqual(all.instances.map((x) => x.url), [app.url])
  assert(!JSON.stringify(all).includes('instanceId'))
  const link = JSON.parse(await cli('open', '--no-open', '--json', 'docs/a b.md'))
  assert.equal(link.reused, true)
  assert.equal(link.resources[0].status, 'ready')
  assert.equal(new URL(link.resources[0].url).origin, app.url)
  assert(!link.resources[0].url.includes('docs'))
  await assert.rejects(cli('open', '--no-open', '--json', 'alias', 'missing'), (error) => {
    const result = JSON.parse(error.stdout)
    return result.status === 'incomplete' && result.resources.every((x) => !x.url)
  })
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
  const id = new URL(link.resources[0].url).hash.slice(6)
  assert.equal((await call('controlResource', { id })).items[0].path, 'docs/a b.md')
  assert.equal(await call('controlResource', { id: randomUUID() }), null)
  fs.renameSync(join(root, 'docs/a b.md'), join(root, 'docs/removed'))
  assert.equal(await call('controlResource', { id }), null)
  fs.renameSync(join(root, 'docs/removed'), join(root, 'docs/a b.md'))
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
  await assert.rejects(client.dispatch({channel:'cli',project:{action:'deploy',id:'demo'}}), /PERMISSION_DENIED/)
  const verify = client.open(['docs/a b.md'], false, true)
  let verification
  for (let i = 0; i < 100 && !verification; i++) {
    await delay(30)
    verification = await poll()
  }
  assert.equal(verification.verify, true)
  await call('controlAck', {tab, id:verification.id, results:['opened'], viewer:'unsafe/view'})
  const unverified = await verify
  assert.equal(unverified.status, 'incomplete')
  assert.deepEqual(unverified.verification, {visible:false})
  assert.deepEqual((await client.open(['../bad', join(temp,'absent'), 'alias', 'missing'])).results, [
    'failed',
    'failed',
    'blocked',
    'failed',
  ])
  await cli('extension','list')
  assert.match(await cli('extension','skill','studio'), /studio open --json/)
})

test('Headless open starts one folder service and concurrent callers reuse its canonical root', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-open-'))
  const root = join(temp, 'folder')
  const alias = join(temp, 'alias')
  fs.mkdirSync(root)
  fs.symlinkSync(root, alias, 'dir')
  fs.writeFileSync(join(root, 'demo #1.md'), '# Demo')
  const env = { ...process.env, HOME: temp, TMPDIR: temp }
  const cli = async (...args) => JSON.parse((await promisify(execFile)(process.execPath,
    [join(base, 'packages/cli/index.mjs'), ...args, '--json'],
    { env, cwd: root, timeout: 15000 })).stdout)
  t.after(async () => {
    // Only retire the processes registered inside this test's private directory.
    for (const dir of fs.readdirSync(temp).filter(name => name.startsWith('studio-control-'))) {
      for (const file of fs.readdirSync(join(temp, dir))) {
        if (!/^(?:app-)?[a-f0-9]{64}-/.test(file)) continue
        const path = join(temp, dir, file)
        const { pid } = JSON.parse(fs.readFileSync(path, 'utf8'))
        process.kill(pid, 'SIGTERM')
        for (let i = 0; i < 100 && fs.existsSync(path); i++) await delay(30)
        assert(!fs.existsSync(path))
      }
    }
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const opened = await Promise.all([alias, root, '.'].map(dir =>
    cli('open', 'demo #1.md', '-w', dir, '--no-open')))
  assert.equal(new Set(opened.map(row => row.url)).size, 1)
  for (const row of opened) {
    assert.equal(row.workspace, root)
    assert.equal(row.clients, 0)
    assert.equal(row.resources[0].status, 'ready')
    assert.equal(new URL(row.resources[0].url).origin, row.url)
  }
  const repeated = await cli(alias, '--no-open')
  assert(repeated.reused)
  assert.equal(repeated.url, opened[0].url)
  assert.equal((await cli('status', '--all')).instances.length, 1)
  const readonly = await cli('open', '--readonly', '--no-open', 'demo #1.md')
  assert.equal(readonly.readonly, true)
  assert.notEqual(readonly.url, repeated.url)
  await assert.rejects(cli('open', '--no-open', 'demo #1.md'), /Multiple Studio instances/)
  const selected = await cli('open', '--no-open', 'demo #1.md', '-p', String(repeated.port))
  assert.equal(selected.url, repeated.url)
  assert.equal(selected.reused, true)
})
