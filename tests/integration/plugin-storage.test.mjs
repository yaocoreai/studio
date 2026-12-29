import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { environment } from '../../packages/services/environment.mjs'
import { filesystem } from '../../packages/services/files.mjs'
import { grantedHostServices } from '../../packages/contracts/descriptors.mjs'
import { pluginStorageRequest, storageLocations } from '../../packages/services/plugin-storage.mjs'

function fixture(t) {
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-plugin-storage-'))
  const original = process.env.HOME
  process.env.HOME = home
  t.after(() => {
    if (original === undefined) delete process.env.HOME
    else process.env.HOME = original
    fs.rmSync(home, { recursive: true, force: true })
  })
  const root = join(home, 'explorer')
  fs.mkdirSync(root)
  const opts = { root, home: join(home, '.studio') }
  const plugin = {
    id: 'outline',
    active: true,
    services: ['pluginStorage'],
    permissions: ['plugin.storage.read', 'plugin.storage.write'],
  }
  const row = {
    type: 'plugin',
    id: plugin.id,
    active: true,
    source: 'npm',
    packageName: 'outline-plugin',
  }
  const call = (args, config = {}) =>
    pluginStorageRequest(
      { ...opts, ...config.opts },
      storageLocations(config.env ?? {}),
      { ...plugin, ...config.plugin },
      { ...row, ...config.row },
      { version: 1, area: 'config', ...args },
    )
  return { call, home, opts, plugin }
}
const read = { action: 'read', key: 'View' }
const write = { ...read, action: 'write', format: 'json', value: { dark: false }, revision: null }

test('User storage isolates installations and survives cache eviction and first global sync', (t) => {
  const { call, opts, home } = fixture(t)
  assert.equal(call(read), null)
  assert.deepEqual(call({ action: 'list' }), [])
  assert(!fs.existsSync(opts.home))
  const revision = call(write)
  const saved = { revision, format: 'json', value: write.value }
  assert.deepEqual(call(read), saved)
  const local = { home: join(opts.root, '.studio') }
  const shared = join(opts.home, 'store', 'a'.repeat(64))
  const owner = { installationHome: opts.home, path: shared }
  assert.deepEqual(call(read, { opts: local, row: owner }), saved)
  assert.equal(call(read, { opts: local, row: { ...owner, installationHome: local.home } }), null)
  const updated = { ...owner, path: join(opts.home, 'store', 'b'.repeat(64)) }
  assert.deepEqual(call(read, { row: updated }), saved)
  const installed = join(opts.home, 'plugins', 'outline')
  assert.deepEqual(call(read, { opts: local, row: { path: installed, global: true } }), saved)
  assert.equal(call(read, { opts: local, row: { global: true } }), null)
  assert.equal(call(read, { opts: local }), null)
  assert.equal(call(read, { row: { packageName: 'other' } }), null)
  assert.equal(call(read, { row: { localBuild: true } }), null)
  assert.equal(call(read, { row: { registry: 'https://registry.invalid/' } }), null)
  for (const area of ['config', 'cache', 'data']) {
    const peer = { row: { id: 'peer' }, plugin: { id: 'peer' } }
    const held = call({ ...write, area, value: 'private' }, peer)
    assert.equal(call({ ...read, area }, peer).revision, held)
    assert.notEqual(call({ ...read, area })?.value, 'private')
    assert.throws(() => call({ ...write, area, revision: held }), /CONFLICT/)
    assert.throws(() => call({ ...read, action: 'remove', area, revision: held }), /CONFLICT/)
  }
  assert.equal(call(read, { row: { id: 'other' }, plugin: { id: 'other' } }), null)
  call({ ...write, key: 'view' })
  assert.deepEqual(call({ action: 'list' }), ['View', 'view'])
  for (const area of ['cache', 'data']) {
    assert.equal(call({ ...read, area }), null)
    call({ ...write, area, format: 'bytes', value: 'AP8=' })
  }
  fs.rmSync(join(opts.home, 'plugin-storage/cache'), { recursive: true })
  assert.equal(call({ ...read, area: 'cache' }), null)
  assert.equal(call({ ...read, area: 'data' }).value, 'AP8=')
  assert.deepEqual(call(read), saved)
  const files = filesystem({ ...opts, root: home })
  assert(!files.list('.studio').some((r) => r.name === 'plugin-storage'))
  assert.throws(() => files.list('.studio/plugin-storage'))
})

test('Writes require a current revision, a live owner and explicit storage grants', (t) => {
  const { call, plugin } = fixture(t)
  assert.deepEqual(grantedHostServices(plugin, ['read', 'write']), [])
  assert.deepEqual(grantedHostServices(plugin, plugin.permissions), ['pluginStorage'])
  for (const config of [
    { plugin: { active: false } },
    { row: { active: false } },
    { row: { preview: true } },
    { opts: { preview: true } },
    { plugin: { permissions: ['read', 'write'] } },
    { plugin: { services: [] } },
    { row: { id: 'other' } },
  ])
    assert.throws(() => call(read, config), /DENIED/)
  for (const extra of [
    { key: '../View' },
    { key: 'x/y' },
    { key: 'x\\y' },
    { area: 'keys' },
    { owner: 'other' },
    { version: 2 },
    { path: '/' },
    { action: 'clear' },
    { format: 'bytes', value: 'bad!' },
  ])
    assert.throws(() => call({ ...write, ...extra }), /INVALID/)
  assert.throws(() => call({ ...write, value: 'x'.repeat(1048576) }), /LIMIT/)
  const revision = call(write)
  const remove = { ...read, action: 'remove', revision }
  for (const config of [
    { opts: { readonly: true } },
    { opts: { dryRun: true } },
    { plugin: { permissions: ['plugin.storage.read'] } },
  ]) {
    assert.equal(call(read, config).revision, revision)
    assert.throws(() => call(remove, config))
    assert.throws(() => call({ ...write, revision }, config))
  }
  const next = call({ ...write, revision })
  assert.notEqual(next, revision)
  assert.throws(() => call(remove), /CONFLICT/)
  assert.throws(() => call({ ...write, revision }), /CONFLICT/)
  assert(call({ ...remove, revision: next }))
  assert.equal(call(read), null)
})

test('Storage follows host locations, rejects links and never falls back on location errors', (t) => {
  const { call, opts, home } = fixture(t)
  const disk = join(home, 'disk')
  fs.mkdirSync(disk)
  const custom = { env: { STUDIO_PLUGIN_STORAGE_DIR: disk, STUDIO_PLUGIN_CACHE_DIR: home } }
  const revision = call(write, custom)
  assert.equal(call(read), null)
  assert.equal(call(read, custom).revision, revision)
  call({ ...write, area: 'cache' }, custom)
  assert(fs.existsSync(join(home, '.studio-plugin-storage/cache')))
  const moved = join(home, 'other-disk')
  fs.mkdirSync(moved)
  const root = join(disk, '.studio-plugin-storage')
  const relocated = join(moved, '.studio-plugin-storage')
  fs.renameSync(root, relocated)
  const settings = { env: { STUDIO_PLUGIN_CONFIG_DIR: moved } }
  assert.equal(call(read, settings).revision, revision)
  assert.equal(call(read, custom), null)
  assert.equal(call(read, { ...settings, row: { id: 'other' }, plugin: { id: 'other' } }), null)
  fs.renameSync(relocated, root)
  const files = filesystem({ ...opts, root: disk })
  assert.deepEqual(files.list(), [])
  assert.throws(() => files.list('.studio-plugin-storage'))
  assert.throws(() => filesystem({ ...opts, root }))
  for (const path of ['relative', opts.root, join(home, 'missing')])
    assert.throws(() => call(read, { env: { STUDIO_PLUGIN_STORAGE_DIR: path } }), /STORAGE_/)
  const area = join(root, 'config')
  const dir = join(area, fs.readdirSync(area)[0])
  const path = join(dir, fs.readdirSync(dir)[0])
  fs.linkSync(path, join(home, 'link'))
  assert.throws(() => call(read, custom), /^Error: STORAGE_UNAVAILABLE$/)
  fs.unlinkSync(path)
  fs.symlinkSync(join(home, 'link'), path)
  assert.throws(() => call(write, custom), /STORAGE_UNAVAILABLE/)
  fs.renameSync(area, join(root, 'backup'))
  fs.symlinkSync(join(root, 'backup'), area)
  assert.throws(() => call(read, custom), /STORAGE_UNAVAILABLE/)
})

test('Area quota counts encoded records and replaces only the current key', (t) => {
  const { call, opts } = fixture(t)
  const mib = 1024 * 1024
  const revision = call({ ...write, value: '' })
  const area = join(opts.home, 'plugin-storage/config')
  const dir = join(area, fs.readdirSync(area)[0])
  const overhead = fs.statSync(join(dir, fs.readdirSync(dir)[0])).size
  // Seed 63 sparse records so the boundary test needs only one MiB of writes.
  for (let i = 0; i < 63; i++) {
    const path = join(dir, Buffer.from('seed' + i).toString('hex') + '.json')
    fs.writeFileSync(path, '')
    fs.truncateSync(path, mib)
  }
  const value = 'x'.repeat(mib - overhead)
  const full = call({ ...write, revision, value })
  assert.throws(() => call({ ...write, revision: full, value: value + 'x' }), /STORAGE_LIMIT/)
  assert.throws(() => call({ ...write, key: 'extra' }), /STORAGE_LIMIT/)
  assert.equal(call(read).revision, full)
  call({ ...write, area: 'cache' })
  call(write, { row: { id: 'peer' }, plugin: { id: 'peer' } })
  call({ ...write, revision: full })
  call({ ...write, key: 'extra' })
})
