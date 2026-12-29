import defaultPreset from '../../presets/default.json' with { type: 'json' }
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
    execFileSync(process.execPath, ['--import', new URL('../fixtures/install-terminal.mjs',import.meta.url).href, resolve('packages/cli/index.mjs'), ...args], {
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
    'useQuery',
    'useQueryClient',
    'useViewLifecycle',
    'useExtensionEvents',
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
  const viewer = list('docs', 'slots', 'explorer').find((row) => row.id === 'resource.views')
  assert.equal(viewer.mode, 'single')
  assert.equal(viewer.selectable, true)
  assert.deepEqual(viewer.mapping.keys, ['item.dir', 'item.ext'])
  assert(ui.find((r) => r.name === 'Button').fields.some((k) => k.startsWith('variant')))
  assert(!JSON.stringify({ sdk, ui }).includes(process.cwd()))
  const all = list('docs', 'interfaces')
  assert.equal(all.length, defaultPreset.length)
  assert(all.every((r) => r.active))
  assert(list('docs', 'slots').some((r) => r.id === 'shell.root'))
  assert(list('docs', 'slots', 'dashboard').some((r) => r.id === 'dashboard.widgets'))
  assert(list('docs', 'services', 'explorer').some((r) => r.id === 'explorer.validate-name'))
  assert(list('docs', 'interfaces', 'privacy').services.some((r) => r.id === 'redact-text'))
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
  assert.throws(() => run(change, true), /Read-only window/)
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

test('Guide access is independent of project discovery and respects local overrides', (t) => {
  const { root, home, cli } = fixture(t)
  cli('extension','list','--global')
  const lock = join(home, '.studio/extensions.lock.json')
  assert(!fs.existsSync(lock))
  const child = join(root, 'child'),
    other = join(home, 'other')
  for (const path of [root, child, other]) fs.mkdirSync(path, { recursive: true })
  const guide = path => cli('extension','skill','document','-w',path)
  for(const path of [root,child,other]){
    assert.match(guide(path), /index.mdx/)
    assert(!fs.existsSync(join(path,'AGENTS.md')))
  }
  const mcp = () => {
    const messages = [
      { method: 'initialize' },
      { method: 'tools/call', params: { name: 'studio.skill', arguments: { target: 'document' } } },
    ]
    const output = execFileSync(process.execPath, [resolve('packages/cli/index.mjs'), 'mcp'], {
      cwd: root, encoding: 'utf8', env: { ...process.env, HOME: home },
      input: messages.map((m,id) => JSON.stringify({jsonrpc:'2.0',id,...m})).join('\n') + '\n',
    })
    return JSON.parse(output.trim().split('\n').at(-1)).result
  }
  assert.equal(mcp().content[0].text, guide(root))
  assert.throws(()=>cli('skill','select','studio-document'))
  assert.throws(()=>cli('init'))
  assert.match(guide(child), /index.mdx/)
  assert(!fs.existsSync(lock))
  cli('extension','disable','document','--local')
  assert.throws(()=>guide(root))
  assert(mcp().isError)
  assert.match(guide(other),/index.mdx/)
  assert(!fs.existsSync(join(root,'.studio/skills.json')))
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
  cli('extension', 'create', 'outline', '--project')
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
  cli('extension', 'deploy', './provider', '--global', '--yes')
  m.services.push('pluginStorage')
  m.permissions.push('plugin.storage.read', 'plugin.storage.write')
  m.consumes = ['explorer.validate-name', 'provider.echo', 'peer.changed']
  m.consumesSettings = ['provider.color:read']
  fs.writeFileSync(path, JSON.stringify(m))
  cli('extension', 'deploy', './outline', '--global', '--yes')
  cli('extension', 'create', 'peer', '--project')
  const peerDir = join(root, 'peer')
  fs.symlinkSync(resolve('node_modules'), join(peerDir, 'node_modules'), 'dir')
  const peerPath = join(peerDir, 'plugin.json')
  const peerMeta = json(peerPath)
  peerMeta.services = ['pluginStorage']
  peerMeta.provides = [...(peerMeta.provides || []), {
    id: 'changed', kind: 'event', runtime: 'view', command: 'changed', effect: 'read',
    input: {type:'object', properties: {project:{type:'string'}}, required:['project']},
    output: {type:'string'},
  }]
  peerMeta.permissions = ['plugin.storage.read', 'plugin.storage.write']
  fs.writeFileSync(peerPath, JSON.stringify(peerMeta))
  cli('extension', 'deploy', './peer', '--global', '--yes')
  const opts = { root, home: join(home, '.studio'), base }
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
  const info = JSON.parse(cli('docs', 'interfaces', 'provider', '--global', '--json'))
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
    (await call('callService', { id: 'explorer.validate-name', payload: '  Notes ' })).value,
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
  const event = { kind: 'event', id: 'peer.changed', payload: { project: 'fictional' } }
  const response = await new Promise((ok, fail) => {
    const req = request(app.url + '/api', {
      method: 'POST',
      headers: { host: new URL(plugin.origin).host, origin: plugin.origin, 'x-studio': secret },
    }, ok)
    req.on('error', fail)
    req.end(JSON.stringify({ op: 'observeChanges', args: { topics: [
      event, { kind: 'setting', owner: setting.owner, key: setting.key },
    ] } }))
  })
  t.after(() => response.destroy())
  response.setTimeout(5000, () => response.destroy(Error('Subscription stalled')))
  const lines = (await import('node:readline')).createInterface({input: response})[Symbol.asyncIterator]()
  const marker = async index => {
    const message = JSON.parse((await lines.next()).value)
    assert.deepEqual(Object.keys(message), ['index', 'revision'])
    assert.equal(message.index, index)
    assert.equal(typeof message.revision, 'string')
    return message.revision
  }
  const beforePublication = await marker(0)
  const beforeWrite = await marker(1)
  assert.equal((await call('publishEvent', event)).error, 'PERMISSION_DENIED')
  assert.equal((await rpc({op:'publishEvent', args:event}, peerSecret, peer.origin)).value, true)
  assert.notEqual(await marker(0), beforePublication)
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
  assert.notEqual(await marker(1), beforeWrite)
  response.destroy()
  assert(!Object.hasOwn((await boot()).config, 'showTitle'))
  env.toggle('plugin', 'outline', false)
  assert.equal((await boot()).catalog.find((p) => p.id === 'outline').active, false)
  assert((await call('pluginSetting', setting)).error)
  assert((await call('pluginStorage', store)).error)
  env.toggle('plugin', 'outline', true)
  await boot()
  assert((await call('pluginStorage', store)).error)
  const next = (await boot()).plugins.find(p => p.id === plugin.id)
  assert.notEqual(next.origin, plugin.origin)
  const renewed = (await rpc(undefined, undefined, next.origin)).match(/name="studio" content="([^"]+)"/)[1]
  assert.equal((await rpc({ op: 'pluginStorage', args: store }, renewed, next.origin)).value.value, change.value)
})

test('Guide authorization rejects changed and pending sources', async () => {
  const {readGuide}=await import('../../packages/cli/extension-query.mjs')
  const row={active:true,meta:{skill:'skill/SKILL.md'},path:resolve('plugins/document')}
  assert.match(readGuide(row),/index.mdx/)
  for(const deny of [{pending:true},{changed:true},{active:false}])
    assert.throws(()=>readGuide({...row,...deny}),/unavailable/)
  assert.throws(()=>readGuide(row,'unknown.md'),/Undeclared/)
})
