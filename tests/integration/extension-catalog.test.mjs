import { isolateStorage } from '../fixtures/storage-env.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { request } from 'node:http'
import { valid } from '../../packages/contracts/index.mjs'
import { extensionServices } from '../../packages/services/extensions.mjs'
import { publicSettings } from '../../packages/services/plugin-settings.mjs'
import { environment, base } from '../../packages/services/environment.mjs'
import { serve } from '../../packages/server/index.mjs'
import { hash, json } from '../../packages/services/files.mjs'

function fixture(t) {
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-api-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const root = join(home, 'work')
  fs.mkdirSync(root)
  const cli = (...args) =>
    execFileSync(process.execPath, [resolve('packages/cli/index.mjs'), ...args], {
      cwd: root,
      env: { ...process.env, HOME: home },
      encoding: 'utf8',
      stdio: 'pipe',
    })
  return { root, home, cli }
}

test('Offline types and CLI use real manifests', (t) => {
  const { cli } = fixture(t)
  const list = (...args) => JSON.parse(cli(...args, '--json'))
  const sdk = list('docs', 'sdk'),
    ui = list('docs', 'ui')
  for (const name of [
    'pluginStorage',
    'projectFiles',
    'Slot',
    'usePluginSettings',
    'useExtensionCatalog',
    'useExtensionServices',
  ])
    assert(sdk.some((r) => r.name === name && r.signature && r.example))
  assert(!sdk.some((r) => ['ContextAPI', 'ViewerSelection', 'ResourceLink', 'useResourceLink'].includes(r.name)))
  assert(!ui.some((r) => r.name === 'ResourceLinks'))
  const locales = ['ja', 'ko', 'de']
  for (const name of [
    'Slot',
    'SlotChoice',
    'resourceKind',
    'Associations',
    'SlotDescriptor',
    'ResourceView',
    'useResourceProviders',
    'resolveViewer',
    'requestViewer',
    'useSlotMappings',
    'ViewerSwitcher',
  ]) {
    const entry = (name === 'ViewerSwitcher' ? ui : sdk).find((r) => r.name === name)
    assert(entry?.description && entry.example, name)
    for (const language of locales) {
      const messages = json(join('languages', language, 'plugin.json')).contributes.slots[0]
        .messages
      assert(messages[entry.description], language + ' ' + name)
    }
  }
  const viewer = list('plugin', 'slots', 'workspace').find((row) => row.id === 'resource.views')
  assert.equal(viewer.mode, 'single')
  assert.equal(viewer.selectable, true)
  assert.deepEqual(viewer.mapping.keys, ['item.dir', 'item.ext'])
  assert(ui.find((r) => r.name === 'Button').fields.some((k) => k.startsWith('variant')))
  assert(!JSON.stringify({ sdk, ui }).includes(process.cwd()))
  const all = list('plugin', 'interfaces')
  assert.equal(all.length, 6)
  assert(all.every((r) => r.active))
  assert(list('docs', 'slots').some((r) => r.id === 'shell.root'))
  assert(list('plugin', 'slots', 'dashboard').some((r) => r.id === 'dashboard.widgets'))
  assert(list('plugin', 'services', 'workspace').some((r) => r.id === 'workspace.validate-name'))
  assert(list('plugin', 'interfaces', 'privacy').services.some((r) => r.id === 'redact-text'))
})

test('Service contracts reject invalid descriptors, callers and outputs', async () => {
  const service = {
    id: 'lookup',
    command: 'lookup',
    input: {
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'integer' } } },
      required: ['ids'],
    },
    output: { type: 'string' },
  }
  const p = {
    type: 'plugin',
    apiVersion: 1,
    version: '1.0.0',
    id: 'sample',
    host: 'host.js',
    commands: [{ id: 'lookup', title: 'Query' }],
    provides: [service],
    active: true,
  }
  valid(p, 'plugin')
  for (const extra of [
    { provides: [service, service] },
    { provides: [{ ...service, input: { type: 'bad' } }] },
    {
      exposes: { settings: [{ key: 'secret', type: 'string', access: 'sensitive', default: 'x' }] },
    },
    { exposes: { slots: [{ id: 'shell.root' }] } },
    { consumesSettings: ['invalid'] },
  ]) {
    assert.throws(() => valid({ ...p, ...extra }, 'plugin'))
  }
  let invoked = 0
  const registry = extensionServices(
    () => [p],
    async () => (++invoked === 1 ? 'OK' : 123),
  )
  const caller = { id: 'consumer', consumes: ['sample.lookup'] }
  const call = (payload) => registry.call(caller, 'sample.lookup', payload)
  await assert.rejects(registry.call({ id: 'other' }, 'sample.lookup', { ids: [1] }))
  for (const payload of [{}, { ids: [1.1] }, { ids: [1], extra: true }])
    await assert.rejects(call(payload), /input/)
  assert.equal(await call({ ids: [1] }), 'OK')
  await assert.rejects(call({ ids: [] }), /output/)
  p.active = false
  assert.deepEqual(registry.list(), [])
  await assert.rejects(call({ ids: [] }))
  assert.equal(invoked, 2)
})

test('Settings enforce scope, version, access and provider availability', (t) => {
  const { root } = fixture(t)
  const path = join(root, 'public.json')
  const owner = {
    id: 'demo',
    active: true,
    exposes: {
      settings: [
        {
          key: 'theme',
          access: 'readwrite',
          type: 'string',
          enum: ['light', 'dark'],
          default: 'light',
        },
      ],
    },
  }
  const caller = { id: 'caller', active: true, consumesSettings: ['demo.theme:read'] }
  const run = (fields = {}, ro = false) =>
    publicSettings(path, ro, [owner, caller], caller, {
      owner: 'demo',
      key: 'theme',
      action: 'read',
      ...fields,
    })
  const first = run()
  assert.equal(first.value, 'light')
  const change = { action: 'write', value: 'dark', revision: first.revision }
  assert.throws(() => run(change))
  caller.consumesSettings.push('demo.theme:write')
  assert.throws(() => run({ ...change, value: 'foo' }))
  assert.throws(() => run(change, true), /Read-only workspace/)
  assert.throws(() => run({ key: 'private' }))
  assert(!fs.existsSync(path))
  assert.equal(run(change).value, 'dark')
  assert.throws(() => run(change), /changed/)
  assert.equal(run().value, 'dark')
  for (const revision of ['', null, false])
    assert.throws(() => run({ ...change, revision }), /changed/)
  const saved = fs.readFileSync(path)
  fs.writeFileSync(path, '[]')
  assert.throws(() => run({ action: 'write', value: 'dark' }), /Invalid settings/)
  assert.equal(fs.readFileSync(path, 'utf8'), '[]')
  fs.writeFileSync(path, saved)
  owner.exposes.settings[0].access = 'read'
  assert.throws(() => run({ ...change, revision: run().revision }))
  owner.active = false
  assert.throws(() => run())
})

test('Project selection validates root, source, links and write access', (t) => {
  const { root, home, cli } = fixture(t)
  cli('sync', '--global')
  const lock = join(home, '.studio/extensions.lock.json')
  const baseline = fs.readFileSync(lock)
  const child = join(root, 'child'),
    other = join(home, 'other')
  for (const path of [root, child, other]) fs.mkdirSync(path, { recursive: true })
  const active = (path = root) => JSON.parse(cli('skill', 'active', '--json', '-w', path))
  const select = (...args) => cli('skill', 'select', 'studio-document', ...args)
  assert.throws(() => select())
  cli('init')
  assert.deepEqual(active(), [])
  assert.throws(() => cli('skill', 'show', 'studio-document'))
  select('--dry-run')
  assert(!fs.existsSync(join(root, '.studio')))
  assert.throws(() => select('--readonly'))
  select()
  fs.writeFileSync(join(root, '.studio/.DS_Store'), 'fixture')
  assert.deepEqual(
    active().map((r) => r.id),
    ['studio-document'],
  )
  assert(cli('skill', 'show', 'studio-document').includes('studio-document'))
  assert.deepEqual(active(child), [])
  cli('init', '-w', other)
  assert.deepEqual(active(other), [])
  assert(cli('doctor').includes(join(home, '.studio')))
  assert.deepEqual(fs.readFileSync(lock), baseline)
  const config = join(root, '.studio/skills.json')
  const body = fs.readFileSync(config)
  cli('skill', 'unselect', 'studio-document')
  assert.deepEqual(active(), [])
  fs.unlinkSync(config)
  fs.symlinkSync(lock, config)
  assert.throws(() => select())
  fs.unlinkSync(config)
  fs.writeFileSync(config, body)
  cli('sync', '--local')
  assert.deepEqual(active(), [])
  assert.equal(JSON.parse(cli('skill', 'active', '--json', '--global')).length, 1)
  assert.throws(() => cli('skill', 'show', 'studio-document'))
  select('--local')
  assert.throws(() => cli('skill', 'unselect', 'studio-document', '--global'), /source mismatch/)
  assert.equal(active().length, 1)
  cli('skill', 'disable', 'studio-document', '--local')
  assert.deepEqual(active(), [])
  assert.deepEqual(fs.readFileSync(lock), baseline)
})

test('Project scaffolds use host-validated services and release contributions', async (t) => {
  const { root, home, cli } = fixture(t)
  const oldHome = process.env.HOME
  process.env.HOME = home
  isolateStorage(t)
  t.after(() => {
    if (oldHome === undefined) delete process.env.HOME
    else process.env.HOME = oldHome
  })
  cli('plugin', 'create', 'outline')
  const source = join(root, 'outline')
  fs.symlinkSync(resolve('node_modules'), join(source, 'node_modules'), 'dir')
  const path = join(source, 'plugin.json')
  const m = json(path)
  const provider = join(root, 'provider')
  fs.mkdirSync(provider)
  fs.writeFileSync(
    join(provider, 'package.json'),
    JSON.stringify({
      name: 'studio-plugin-provider',
      version: '1.0.0',
      studio: { type: 'plugin', manifest: 'plugin.json' },
    }),
  )
  fs.writeFileSync(
    join(provider, 'plugin.json'),
    JSON.stringify({
      id: 'provider',
      services: ['read', 'save', 'toggle'],
      version: '1.0.0',
      apiVersion: 1,
      type: 'plugin',
      host: 'host.js',
      provides: [
        { id: 'echo', command: 'echo', input: { type: 'string' }, output: { type: 'string' } },
      ],
      exposes: {
        settings: [{ key: 'color', type: 'string', default: 'blue', access: 'readwrite' }],
      },
    }),
  )
  fs.writeFileSync(
    join(provider, 'host.js'),
    "function execute({kind,command,payload}){ if(kind!=='service-call'||command!=='echo')throw Error(); return payload.toUpperCase() }",
  )
  cli('plugin', 'deploy', './provider', '--global', '--yes')
  m.services.push('pluginStorage')
  m.permissions.push('plugin.storage.read', 'plugin.storage.write')
  m.consumes = ['workspace.validate-name', 'provider.echo']
  m.consumesSettings = ['provider.color:read']
  fs.writeFileSync(path, JSON.stringify(m))
  cli('plugin', 'deploy', './outline', '--global', '--yes')
  cli('plugin', 'create', 'peer')
  const peerDir = join(root, 'peer')
  fs.symlinkSync(resolve('node_modules'), join(peerDir, 'node_modules'), 'dir')
  const peerPath = join(peerDir, 'plugin.json')
  const peerMeta = json(peerPath)
  peerMeta.services = ['pluginStorage']
  peerMeta.permissions = ['plugin.storage.read', 'plugin.storage.write']
  fs.writeFileSync(peerPath, JSON.stringify(peerMeta))
  cli('plugin', 'deploy', './peer', '--global', '--yes')
  const opts = { root, home: join(home, '.studio'), wid: hash(root), base }
  const env = environment(opts)
  const app = await serve(opts, env, 0, true)
  t.after(() => {
    app.server.closeAllConnections()
    app.server.close()
  })
  const token = (await (await fetch(app.url)).text()).match(/name="studio" content="([^"]+)"/)[1]
  const boot = async () =>
    (
      await (
        await fetch(app.url + '/api', {
          method: 'POST',
          headers: { origin: app.url, 'x-studio': token },
          body: JSON.stringify({ op: 'bootstrap' }),
        })
      ).json()
    ).value
  const data = await boot()
  const info = JSON.parse(cli('plugin', 'interfaces', 'provider', '--global', '--json'))
  assert.deepEqual(info.hostServices, data.catalog.find((p) => p.id === 'provider').hostServices)
  const plugin = data.plugins.find((p) => p.id === 'outline')
  assert(data.catalog.find((p) => p.id === plugin.id).settings.some((f) => f.key === 'showTitle'))
  assert(!data.catalog.some((p) => Object.hasOwn(p, 'script')))
  function rpc(body, secret, origin = plugin.origin) {
    return new Promise((ok, fail) => {
      const req = request(
        app.url + (body ? '/api' : '/'),
        {
          method: body ? 'POST' : 'GET',
          headers: { host: new URL(origin).host, origin, 'x-studio': secret || '' },
        },
        (res) => {
          let result = ''
          res.on('data', (d) => (result += d))
          res.on('end', () => ok(body ? JSON.parse(result) : result))
        },
      )
      req.on('error', fail)
      req.end(body && JSON.stringify(body))
    })
  }
  const secret = (await rpc()).match(/name="studio" content="([^"]+)"/)[1]
  const call = (op, args) => rpc({ op, args }, secret)
  assert.equal(
    (await call('callService', { id: 'workspace.validate-name', payload: '  Notes ' })).value,
    'Notes',
  )
  assert((await call('callService', { id: 'files.normalize-text', payload: 'text' })).error)
  assert.equal(
    (await call('callService', { id: 'provider.echo', payload: 'Hello' })).value,
    'HELLO',
  )
  assert((await call('callService', { id: 'provider.echo', payload: 12 })).error)
  assert((await call('execute', { id: 'provider', command: 'echo', payload: 'Hello' })).error)
  const store = { version: 1, action: 'read', area: 'config', key: 'style' }
  assert.equal((await call('pluginStorage', store)).value, null)
  const change = { ...store, action: 'write', format: 'json', revision: null, value: 'synthetic-blue' }
  const stored = await call('pluginStorage', change)
  assert.equal(typeof stored.value, 'string')
  assert.equal((await call('pluginStorage', change)).error, 'STORAGE_CONFLICT')
  assert.equal((await call('pluginStorage', store)).value.value, change.value)
  assert((await call('pluginStorage', { ...store, owner: 'provider' })).error)
  const peer = data.plugins.find((entry) => entry.id === 'peer')
  const peerSecret = (await rpc(undefined, undefined, peer.origin)).match(/name="studio" content="([^"]+)"/)[1]
  const peerCall = (args) => rpc({ op: 'pluginStorage', args }, peerSecret, peer.origin)
  assert.equal((await peerCall(store)).value, null)
  assert((await peerCall({ ...store, owner: plugin.id })).error)
  assert((await rpc({ op: 'pluginStorage', args: store }, secret, peer.origin)).error)
  const peerRevision = (await peerCall({ ...change, value: 'synthetic-red' })).value
  assert.notEqual(peerRevision, stored.value)
  assert.equal((await peerCall({ ...change, revision: stored.value })).error, 'STORAGE_CONFLICT')
  assert.equal((await peerCall({ ...store, action: 'remove', revision: stored.value })).error, 'STORAGE_CONFLICT')
  assert.equal((await peerCall(store)).value.value, 'synthetic-red')
  assert.equal((await call('pluginStorage', store)).value.value, change.value)
  for (const value of [change.value, 'synthetic-red'])
    assert(!JSON.stringify(await boot()).includes(value))
  const direct = await fetch(app.url + '/api', {
    method: 'POST', headers: { origin: app.url, 'x-studio': token },
    body: JSON.stringify({ op: 'pluginStorage', args: store }),
  })
  assert.equal(direct.status, 400)
  const color = { owner: 'provider', key: 'color', action: 'read' }
  assert.equal((await call('pluginSetting', color)).value.value, 'blue')
  assert((await call('pluginSetting', { ...color, action: 'write', value: 'red' })).error)
  env.toggle('plugin', 'provider', false)
  assert((await call('callService', { id: 'provider.echo', payload: 'Hello' })).error)
  assert((await call('pluginSetting', color)).error)
  env.toggle('plugin', 'provider', true)
  assert.equal(
    (await call('callService', { id: 'provider.echo', payload: 'Again' })).value,
    'AGAIN',
  )
  const setting = { owner: 'outline', key: 'showTitle', action: 'read' }
  const initial = (await call('pluginSetting', setting)).value
  assert.equal(initial.value, true)
  assert.equal(
    (
      await call('pluginSetting', {
        ...setting,
        action: 'write',
        revision: initial.revision,
        value: false,
      })
    ).value.value,
    false,
  )
  assert(!Object.hasOwn((await boot()).config, 'showTitle'))
  env.toggle('plugin', 'outline', false)
  assert.equal((await boot()).catalog.find((p) => p.id === 'outline').active, false)
  assert((await call('pluginSetting', setting)).error)
  assert((await call('pluginStorage', store)).error)
  env.toggle('plugin', 'outline', true)
  await boot()
  assert((await call('pluginStorage', store)).error)
  const renewed = (await rpc()).match(/name="studio" content="([^"]+)"/)[1]
  assert.equal((await rpc({ op: 'pluginStorage', args: store }, renewed)).value.value, change.value)
})

test('Concurrent selection and integrity failures deny authorization', async (t) => {
  const { root } = fixture(t)
  const { projectSkills } = await import('../../packages/services/project-skills.mjs')
  const { connectSkills } = await import('../../packages/services/skill-guide.mjs')
  const { filesystem } = await import('../../packages/services/files.mjs')
  const opts = { root, home: join(root, '.studio') }
  const files = filesystem(opts)
  connectSkills(files, root)
  const project = projectSkills(opts, files)
  const r = { type: 'skill', id: 'demo', active: true, meta: { id: 'demo' } }
  const info = (row = r) => project.describe([row]).skills[0]
  const before = info().selectionVersion
  project.change(r, true, before)
  assert.throws(() => project.change(r, false, before), /changed/)
  assert(info().active)
  assert.equal(info({ ...r, pending: true }).reason, 'pending')
  assert.equal(info({ ...r, changed: true }).reason, 'changed')
  assert.deepEqual(project.describe([]).missing, ['demo'])
  const path = join(opts.home, 'skills.json')
  fs.writeFileSync(
    path,
    '{"version":1,"enabled":[{"id":"demo","source":"local","token":"not-allowed"}]}',
  )
  assert.equal(info().reason, 'invalid')
  assert.throws(() => project.change(r, true))
})
