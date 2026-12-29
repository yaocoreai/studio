import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { EventEmitter } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { hash } from '../../packages/services/files.mjs'

async function fixture(t, native = false) {
  const dir = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-dev-plugins-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const root = join(dir, 'work')
  const source = join(dir, 'plugins/git')
  fs.mkdirSync(source, { recursive: true })
  fs.mkdirSync(join(dir, 'tools'))
  fs.mkdirSync(join(root, 'plugins/git'), { recursive: true })
  fs.writeFileSync(join(root, 'plugins/git/plugin.json'), 'invalid')
  fs.symlinkSync(resolve('packages'), join(dir, 'packages'), 'dir')
  fs.symlinkSync(resolve('node_modules'), join(dir, 'node_modules'), 'dir')
  fs.copyFileSync('tools/dev-plugins.mjs', join(dir, 'tools/dev-plugins.mjs'))
  const { developmentPlugins } = await import(join(dir, 'tools/dev-plugins.mjs'))
  const meta = {
    id: 'git',
    apiVersion: 1,
    type: 'plugin',
    title: 'Fixture',
    version: '1.0.0',
    runtime: 'native',
    host: 'host.mjs',
    permissions: ['system.native.run'],
  }
  fs.writeFileSync(
    join(source, 'package.json'),
    JSON.stringify({
      name: 'test-plugin',
      version: meta.version,
      studio: { type: 'plugin', manifest: 'plugin.json' },
    }),
  )
  fs.writeFileSync(join(source, 'plugin.json'), JSON.stringify(meta))
  const host = join(source, 'host.mjs')
  fs.writeFileSync(host, 'export function execute(){return 1}')
  const env = { load: () => ({ entries: {} }), inspect: () => [], productCatalog: () => ({}) }
  const opts = { dev: true, root, home: join(root, '.studio') }
  if (native) env.globalLock = join(dir, 'extensions.lock.json')
  const preview = native
    ? (options, runtime, approve) => developmentPlugins(options, runtime, approve, async () => true)
    : developmentPlugins
  return { opts, env, source, host, developmentPlugins: preview }
}
async function until(ok) {
  for (let n = 0; n < 100; n++) {
    if (ok()) return
    await delay(100)
  }
  assert.fail('Preview did not settle')
}
test('Development previews are optional and fail closed on refusal or a stale grant', async (t) => {
  const { opts, env, developmentPlugins } = await fixture(t, true)
  let calls = 0
  const refuse = async () => {
    calls++
    throw Error('Declined')
  }
  for (const extra of [{ readonly: true }, { detached: true }, { dev: false }, {}]) {
    const app = await developmentPlugins({ ...opts, ...extra }, env, refuse)
    assert.deepEqual(app.runtime.inspect(), [])
    app.close()
  }
  assert.equal(calls, 1)
  const stale = await developmentPlugins(opts, env, async () => new Map([['git', 'wrong']]))
  assert.equal(opts.nativeHosts.size, 0)
  assert.deepEqual(stale.runtime.inspect(), [])
  stale.close()
  const disabled = await developmentPlugins(
    opts,
    { ...env, inspect: () => [{ id: 'git', type: 'plugin', active: false }] },
    refuse,
  )
  assert.equal(disabled.runtime.inspect()[0].active, false)
  assert.equal(calls, 1)
  disabled.close()
  assert(!fs.existsSync(opts.home))
})
test('Development previews retain approved code through edits and clean up on close', async (t) => {
  const { opts, env, host, developmentPlugins } = await fixture(t, true)
  const grants = []
  let deny = false
  const app = await developmentPlugins(opts, env, async ([{ meta }], file) => {
    const digest = hash(fs.readFileSync(file(meta)))
    grants.push(digest)
    if (deny) throw Error('Declined')
    return new Map([[meta.id, digest]])
  })
  t.after(() => app.close())
  const server = new EventEmitter()
  app.watch(server)
  const row = () => app.runtime.inspect()[0]
  const original = row()
  assert(original.preview && original.active)
  assert.equal(opts.nativeHosts.get('git'), grants[0])
  server.emit('dev-edit', 'tab', true)
  fs.writeFileSync(host, 'export function execute(){return 2}')
  await delay(800)
  assert.equal(grants.length, 1)
  server.emit('dev-edit', 'tab', false)
  await until(() => row().hash !== original.hash)
  assert(!fs.existsSync(original.path))
  assert.notEqual(grants[0], grants[1])
  assert.equal(opts.nativeHosts.get('git'), grants[1])
  const last = row()
  deny = true
  fs.writeFileSync(host, 'export function execute(){return 3}')
  await until(() => grants.length === 3)
  assert.equal(row().hash, last.hash)
  assert.equal(opts.nativeHosts.get('git'), grants[1])
  server.emit('close')
  assert.equal(server.listenerCount('dev-edit'), 0)
  assert.equal(opts.nativeHosts.size, 0)
  assert(!fs.existsSync(last.path))
  assert(!fs.existsSync(opts.home))
})

test('Development discovers local and personal source manifests before building approved previews', async (t) => {
  const { opts, env, developmentPlugins } = await fixture(t)
  const personal = join(opts.root, 'personal')
  env.globalLock = join(personal, 'extensions.lock.json')
  const write = (base, id, compiled = false) => {
    const path = join(base, 'plugins', id)
    fs.mkdirSync(path, { recursive: true })
    fs.writeFileSync(
      join(path, 'package.json'),
      JSON.stringify({
        name: 'fixture-' + id,
        version: '1.0.0',
        studio: { type: 'plugin', manifest: 'plugin.json', compiled },
      }),
    )
    fs.writeFileSync(
      join(path, 'plugin.json'),
      JSON.stringify({ id, type: 'plugin', version: '1.0.0', apiVersion: 1 }),
    )
    return path
  }
  const source = write(opts.home, 'local')
  write(personal, 'local')
  write(personal, 'personal')
  write(opts.home, 'installed', true)
  write(opts.home, 'declined')
  fs.symlinkSync(source, join(opts.home, 'plugins', 'linked'), 'dir')
  const seen = []
  const app = await developmentPlugins(
    opts,
    env,
    async () => {
      throw Error('No native access')
    },
    async (candidate) => {
      seen.push(candidate)
      return candidate.id !== 'declined'
    },
  )
  t.after(() => app.close())
  assert.deepEqual(seen.map((s) => s.id).sort(), ['declined', 'local', 'personal'])
  assert.equal(seen.find((s) => s.id === 'local').source, source)
  assert.deepEqual(
    app.runtime
      .inspect()
      .map((row) => row.id)
      .sort(),
    ['local', 'personal'],
  )
  assert(app.runtime.inspect().every((row) => row.preview && row.active))
  assert(!fs.existsSync(join(opts.home, 'extensions.lock.json')))
  assert(!fs.existsSync(env.globalLock))
  const server = new EventEmitter()
  app.watch(server)
  const row = () => app.runtime.inspect((r) => r.id === 'local')[0]
  const previous = row().hash
  const manifest = join(source, 'plugin.json')
  fs.writeFileSync(
    manifest,
    JSON.stringify({ ...JSON.parse(fs.readFileSync(manifest)), title: 'Updated' }),
  )
  await until(() => row().hash !== previous)
  assert.equal(row().meta.title, 'Updated')
  server.emit('close')
})

test('Live source discovery adds, removes and restores previews without restarting', async t => {
  const { opts, env, developmentPlugins } = await fixture(t)
  const seen = []
  const app = await developmentPlugins(opts, env, async () => new Map(), async ({ id }) => {
    seen.push(id)
    return id !== 'denied'
  })
  t.after(app.close)
  const server = new EventEmitter()
  app.watch(server)
  const create = id => {
    const dir = join(opts.home, 'plugins', id)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(join(dir, 'package.json'), JSON.stringify({
      name: id, version: '1.0.0', studio: { type: 'plugin', manifest: 'plugin.json' },
    }))
    fs.writeFileSync(join(dir, 'plugin.json'), JSON.stringify({
      id, type: 'plugin', apiVersion: 1, version: '1.0.0',
    }))
    return dir
  }
  const row = id => app.runtime.inspect(r => r.id === id)[0]
  server.emit('dev-edit', 'tab', true)
  const dir = create('live')
  create('denied')
  create('other')
  await delay(750)
  assert.deepEqual(seen, [])
  server.emit('dev-edit', 'tab', false)
  await until(() => row('live') && row('other'))
  const other = row('other').hash
  const original = row('live')
  server.emit('dev-edit', 'tab', true)
  fs.rmSync(dir, { recursive: true })
  await delay(750)
  assert.equal(row('live').hash, original.hash)
  server.emit('dev-edit', 'tab', false)
  await until(() => !row('live'))
  assert(!fs.existsSync(original.path))
  create('live')
  await until(() => row('live'))
  assert.notEqual(row('live').hash, original.hash)
  const replacement = row('live').hash
  fs.renameSync(dir, join(opts.home, 'old-source'))
  create('live')
  await until(() => row('live') && row('live').hash !== replacement)
  assert.equal(seen.filter(id => id === 'live').length, 3)
  assert.equal(row('other').hash, other)
  assert.equal(seen.filter(id => id === 'denied').length, 1)
  assert(!row('denied'))
  server.emit('close')
  assert.equal(server.listenerCount('dev-edit'), 0)
  assert.deepEqual(app.runtime.inspect(), [])
})
