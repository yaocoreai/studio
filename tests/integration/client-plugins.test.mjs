import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { digest } from '../../packages/services/extension-store.mjs'
import { hash, atomic } from '../../packages/services/files.mjs'
test('alternate client works without Launcher, changes invalidate trust', (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(join(process.env.TMPDIR || '/tmp', 'alternate-')))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const dir = join(home, 'alternate'),
    notes = join(home, 'notes')
  for (const path of [dir, notes]) fs.mkdirSync(path)
  const run = (...args) =>
    execFileSync(process.execPath, [resolve('packages/cli/index.mjs'), ...args], {
      cwd: notes,
      env: { ...process.env, HOME: home, TMPDIR: home },
      stdio: 'pipe',
      timeout: 15000,
      encoding: 'utf8',
    })
  const id = 'alternate'
  atomic(join(dir, 'package.json'), {
    name: id,
    version: '1.0.0',
    type: 'module',
    studio: { type: 'plugin', apiVersion: 1, id, client: { entry: 'client.mjs', commands: ['start'] } },
  })
  const entry = join(dir, 'client.mjs')
  fs.writeFileSync(
    entry,
    `import assert from 'node:assert/strict'
 const sdk=await import(process.env.STUDIO_CLIENT_SDK)
 const app=await sdk.startSession({id:process.env.STUDIO_CLIENT_ID},{root:process.cwd()})
 try{assert(app.owned);assert((await fetch(app.url)).ok);assert(await app.grant());console.log('ALTERNATE OK')}finally{app.close()}`,
  )
  run('launcher', 'add', notes)
  run('launcher', 'rename', notes, 'Journal')
  assert.match(run('launcher', 'startup', 'fixed', notes), /Journal/)
  run('launcher', 'startup', 'choose')
  run('launcher', 'remove', notes)
  assert.deepEqual(fs.readdirSync(notes), [])
  assert.throws(() => run('link', dir), /Invalid, duplicate or reserved plugin/)
  assert.equal(JSON.parse(run('client', 'list')).find((c) => c.selected).id, 'launcher')
  run('link', '-g', dir)
  run('client', 'use', id)
  run('client', 'disable', 'launcher')
  const start = () => run('client', 'start')
  assert.throws(start, /requires trust/)
  const approve = () =>
    atomic(join(home, '.studio/trust/clients', hash(id) + '.json'), {
      digest: hash(JSON.stringify([id, 'client', dir, 'client.mjs', digest(dir, { npmTree: true })])),
    })
  approve()
  assert.match(start(), /ALTERNATE OK/)
  fs.appendFileSync(entry, '\n// changed')
  assert.throws(start, /requires trust/)
  approve()
  run('client', 'revoke', id)
  assert.throws(start, /requires trust/)
})

test('distribution can omit all clients or supply another trusted integration', async (t) => {
  const home = fs.mkdtempSync(join(process.env.TMPDIR || '/tmp', 'preset-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const file = join(home, 'packages/cli/client-catalog.mjs')
  fs.mkdirSync(join(home, 'packages/cli'), { recursive: true })
  fs.copyFileSync(resolve('packages/cli/client-catalog.mjs'), file)
  const empty = await import(file)
  assert.equal(empty.bundledClients.size, 0)
  assert.equal(await empty.productClient(), undefined)
  const dir = join(home, 'clients/alternative')
  fs.mkdirSync(dir, { recursive: true })
  atomic(join(home, 'presets/desktop.json'), { defaultClient: 'alternative', clients: ['alternative'] })
  atomic(join(dir, 'package.json'), {
    studio: {
      id: 'alternative',
      client: {
        entry: 'start.mjs',
        integration: 'native.mjs',
        commands: ['start'],
        installation: { platform: process.platform, bundle: 'Alternative.app' },
      },
    },
  })
  fs.writeFileSync(join(dir, 'native.mjs'), "export const createClient=()=>({id:'alternative'})")
  const custom = await import(file + '?custom')
  assert.equal((await custom.productClient()).createClient().id, 'alternative')
  assert.equal(custom.installedBundle(home), join(home, 'Applications/Alternative.app'))
  assert(!custom.bundledClients.has('launcher'))
})
