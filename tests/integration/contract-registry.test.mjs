import {packageMeta} from '../../packages/contracts/package.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { valid } from '../../packages/contracts/index.mjs'
import { contractCatalog, declarationGroup, resolveAll } from '../../packages/contracts/registry.mjs'
import { publicAPI } from '../../packages/services/public-api.mjs'
import { extensionServices } from '../../packages/services/extensions.mjs'
import { pool } from '../../packages/extension-host/index.mjs'

const read = (id, file) => readFileSync('examples/contracts/' + id + '/' + file, 'utf8')
const sample = id => ({ ...valid(packageMeta(JSON.parse(read(id, 'package.json'))), 'plugin'), active: true })
const dep = { contract: 'wordkit.clean', version: 1 }

test('Independent implementations, bindings, composition and revocation run in isolated hosts', async t => {
  const plugins = ['wordkit','trimtext','foldtext','wordclient'].map(sample)
  const [publisher, trim, fold, client] = plugins
  const workers = pool()
  t.after(() => workers.close())
  const bindings = {}
  const api = publicAPI({ snapshot: () => ({ plugins }), verify() {}, bindings })
  const host = extensionServices(() => plugins, (p, request) =>
    workers.run(p.id, read(p.id, 'host.js'), request, true, args => api.call(p, args, host, true)), bindings)
  const run = () => api.call(client, { id: dep, payload: '  Book  ' }, host)
  await assert.rejects(run, /AMBIGUOUS_PROVIDER/)
  bindings['wordkit.clean@1'] = trim.id
  assert.equal(await api.call(client, { id: 'wordclient.run', payload: '  Book  ' }, host), 'Book')
  bindings['wordkit.clean@1'] = fold.id
  assert.equal(await run(), 'book')
  fold.active = false
  await assert.rejects(run, /SERVICE_NOT_FOUND/)
  fold.active = true
  fold.provides[0].permissions = ['read']
  await assert.rejects(run, /SERVICE_NOT_FOUND/)
  fold.provides[0].permissions = []
  delete bindings['wordkit.clean@1']
  publisher.contracts[0].selection = 'multiple'
  assert.deepEqual(await run(), [{ provider: 'foldtext', value: 'book' }, { provider: 'trimtext', value: 'Book' }])
  publisher.contracts[0].selection = 'pipeline'
  assert.equal(await run(), 'book')
  await assert.rejects(api.call(client, { id: dep, payload: 1 }, host), /INVALID_INPUT/)
  client.consumes = []
  await assert.rejects(run, /PERMISSION_DENIED/)
})

test('Contract namespaces, versions, effects and schemas are checked', () => {
  const meta = sample('wordkit')
  const entry = meta.contracts[0]
  for (const change of [{ id: 'other.clean' }, { version: 0 }, { input: { type: 'bad' } },
    { effect: 'write', selection: 'multiple' }, { selection: 'pipeline', output: { type: 'boolean' } }])
    assert.throws(() => valid({ ...meta, contracts: [{ ...entry, ...change }] }, 'plugin'))
  const grouped = { ...entry, group: 'wordkit.tools' }
  assert.throws(() => valid({ ...meta, contracts: [grouped,
    { ...grouped, id: 'wordkit.extra', defaultProvider: meta.id }] }, 'plugin'), /group defaults/)
  assert.throws(() => resolveAll([meta], { ...dep, version: 2 }), /CONTRACT_NOT_FOUND/)
})

test('Vault selection is atomic and absence cannot silently route requests to a new plugin', () => {
  const official = { ...packageMeta(JSON.parse(readFileSync('dist/plugins/privacy/package.json'))), active: true }
  const alternate = { id: 'other', active: true, provides: structuredClone(official.provides) }
  const standard = packageMeta(JSON.parse(readFileSync('dist/plugins/privacy-contract/package.json')))
  const plugins = [official, alternate, {...standard,active:true}]
  const binding = { 'privacy.encryption@1': 'other', 'privacy.authorization@1':'other' }
  const resolve = (id, prefs) => resolveAll(plugins, { contract: 'privacy.' + id, version: 1 }, prefs).rows[0].owner.id
  assert.equal(resolve('encrypt'), 'privacy')
  assert.equal(resolve('approve-grant',binding), 'other')
  assert.equal(resolve('decrypt',binding), 'other')
  const caller = { active: true, id: 'client', permissions: ['privacy.decrypt.run'],
    consumes: [{ contract: 'privacy.decrypt', version: 1 }] }
  const api = publicAPI({ snapshot: () => ({ plugins: [...plugins,caller] }), bindings: binding, verify() {} })
  assert.throws(() => api.resolve(caller, { id: caller.consumes[0], expectedProvider: 'privacy',
    payload: { data: 'fixture' } }), /PROVIDER_CHANGED/)
  official.active = false
  assert.throws(() => resolve('encrypt'), /SERVICE_NOT_FOUND/)
  assert.equal(resolve('encrypt',binding), 'other')
  alternate.provides = alternate.provides.filter(r => r.id !== 'approve-grant')
  assert.throws(() => resolve('approve-grant',binding), /SERVICE_NOT_FOUND/)
  assert.equal(resolve('encrypt',binding),'other')
  alternate.provides = alternate.provides.filter(r => r.id !== 'decrypt')
  assert.throws(() => resolve('encrypt',binding), /SERVICE_NOT_FOUND/)
  assert.equal(contractCatalog(plugins,binding).find(r => r.contract === 'privacy.encrypt').error, 'SERVICE_NOT_FOUND')
})

test('Contract-only classification follows declarations even when disabled', () => {
  const meta = { ...sample('wordkit'), skill: 'skill.md', resources: [], contributions: [] }
  delete meta.active
  assert.deepEqual(declarationGroup(meta), { kind: 'contracts', count: meta.contracts.length })
  for (const extra of [
    { contracts: [] }, { entry: 'index.tsx' }, { server: 'index.mjs' },
    { commands: [{ id: 'go' }] }, { contributes: { slots: [{ slot: 'settings.fields' }] } },
    { provides: [{ id: 'run' }] }, { viewBundle: 'view.js' },
    { exposes: { settings: [{ id: 'theme' }] } }, { contributions: [{ slot: 'settings.content' }] },
    { futureCapability: true },
  ]) assert.equal(declarationGroup({ ...meta, ...extra }), undefined)
})

test('Single-slot packs group once across source and compiled manifests', () => {
  for (const slot of ['ui.languages', 'ui.themes', 'ui.icons', 'ui.fonts']) {
    const slots = [{ slot, id: 'one' }, { slot, id: 'two' }]
    const pack = { id: 'example', contributes: { slots }, resources: ['assets/font.woff2'] }
    for (const meta of [pack, { contributions: slots }, { ...pack, contributions: slots }])
      assert.deepEqual(declarationGroup(meta), { kind: slot, count: 2 })
    for (const extra of [
      { contracts: [{}] }, { contributes: { slots, keybindings: [{}] } },
      { contributions: [{ slot: 'settings.fields' }] }, { server: 'run.mjs' },
      { contributes: { slots: [{ slot, render: true }] } },
      { exposes: { settings: [{}] } }, { unknown: true },
    ]) assert.equal(declarationGroup({ ...pack, ...extra }), undefined)
  }
  assert.equal(declarationGroup({ contributes: { slots: [{ slot: 'ui.other' }] } }), undefined)
  assert.equal(declarationGroup({ contributions: [{ slot: 'ui.icons' }, { slot: 'ui.fonts' }] }), undefined)
})

test('Optional consumption describes fallback without changing resolution or call IDs', () => {
  const publisher = sample('wordkit')
  const client = sample('wordclient')
  const optional = { ...dep, optional: true }
  client.consumes = [optional]
  valid(client, 'plugin')
  const other = { ...client, id: 'required', consumes: [dep], active: false }
  const plugins = [publisher, client, other]
  const row = () => contractCatalog(plugins).find(r => r.contract === dep.contract)
  assert.equal(row().optional, true)
  assert.throws(() => resolveAll(plugins, dep), /SERVICE_NOT_FOUND/)
  other.active = true
  assert(!row().optional)
  plugins.push(sample('trimtext'))
  assert.deepEqual(row().active, ['trimtext'])
  assert.throws(() => valid({ ...client, consumes: [{ ...dep, optional: 'yes' }] }, 'plugin'), /Invalid service reference/)
})
