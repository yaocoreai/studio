import {hash} from '../../packages/services/files.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { environment, directoryExtensions } from '../../packages/services/environment.mjs'

function fixture(t) {
  const home = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'studio-private-')))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const previous = process.env.HOME
  process.env.HOME = home
  t.after(() => {
    process.env.HOME = previous
  })
  const root = join(home, 'explorer')
  fs.mkdirSync(root)
  const local = join(home,'.studio','projects',hash(root)),
    global = join(home, '.studio')
  const cli = (...args) =>
    execFileSync(
      process.execPath,
      [
        '--import',
        new URL('../fixtures/install-terminal.mjs', import.meta.url).href,
        resolve('packages/cli/index.mjs'),
        'extension',
        ...args,
      ],
      {
        cwd: root,
        env: { ...process.env, HOME: home },
        encoding: 'utf8',
        stdio: 'pipe',
      },
    )
  return { cli, home, root, local, global }
}
const source = (home) => join(home, 'plugins/journal')
const installation = (home) =>
  join(
    process.env.HOME,
    '.studio/store',
    JSON.parse(read(home, 'extensions.lock.json')).entries['plugin:journal'].hash,
  )
const read = (dir, name) => fs.readFileSync(join(dir, name), 'utf8')

test('Local plugin dry runs enforce source and build restrictions', (t) => {
  const { cli, home, root, local, global } = fixture(t)
  cli('create', 'journal', '--local', '--dry-run')
  for (const args of [
    ['dev', 'journal'],
    ['create', 'journal', '--global', '--local'],
    ['create', 'journal', '--local', '--readonly'],
    ['create', 'files', '--global'],
    ['create', '../outside', '--local'],
  ])
    assert.throws(() => cli(...args))
  assert(!fs.existsSync(local))
  assert(!fs.existsSync(global))
  assert(!fs.existsSync(join(root, 'AGENTS.md')))
  cli('create', 'journal', '--global')
  assert(!fs.existsSync(local))
  const dir = source(global)
  assert(fs.existsSync(join(dir, 'index.tsx')))
  assert.throws(() => cli('create', 'journal', '--global'))
  assert(!fs.existsSync(join(global, 'extensions.lock.json')))
  assert.throws(() => cli('deploy','journal','--global'), /--yes/)
  const modules = join(dir, 'node_modules')
  fs.mkdirSync(modules)
  fs.cpSync(resolve('node_modules/react'), join(modules, 'react'), { recursive: true })
  const partial = JSON.parse(cli('deploy', 'journal', '--global', '--dry-run', '--json'))
  assert.deepEqual(partial.missingBuildModules, ['react-dom', 'react-dom/client'])
  assert.match(partial.buildHint, /source directory/)
  assert.throws(() => cli('deploy','journal','--global'), /Missing build modules/)
  fs.renameSync(modules, join(home, 'partial'))
  fs.symlinkSync(resolve('node_modules'), modules, 'dir')
  for (const action of ['dev', 'deploy']) {
    const plan = JSON.parse(cli(action, 'journal', '--global', '--dry-run', '--json'))
    assert.deepEqual(plan.permissions, ['read', 'write'])
    assert.equal(plan.source, dir)
    assert.throws(() => cli(action, 'journal', '--global'), /--yes/)
  }
  assert(!fs.existsSync(join(global, 'extensions.lock.json')))
  assert(!fs.existsSync(join(dir, 'view.js')))
  fs.mkdirSync(join(global,'projects'),{recursive:true})
  fs.symlinkSync(global, local)
  assert.throws(() => cli('deploy', 'journal', '--local', '--yes'))
  fs.unlinkSync(local)
  cli('create', 'journal', '--local')
  fs.renameSync(join(local, 'plugins'), join(home, 'original'))
  fs.symlinkSync(join(global, 'plugins'), join(local, 'plugins'))
  assert.throws(() => cli('dev', 'journal', '--local', '--yes'), /linked/)
  assert.throws(() => cli('create', 'another', '--local'))
  assert(!fs.existsSync(join(global, 'plugins/another')))
})

test('Personal and project deployment respect disabled overrides', (t) => {
  const { cli, local, global } = fixture(t)
  for (const [scope, base] of [
    ['--global', global],
    ['--local', local],
  ]) {
    cli('create', 'journal', scope)
    const dir = source(base)
    const meta = JSON.parse(read(dir, 'package.json'))
    fs.writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        ...meta,studio:{id: meta.studio.id,
        apiVersion: 1,

        type: 'plugin',
        title: scope,
        host: 'host.js',
        commands: [{ id: 'hello', title: 'Hello' }],}
      }),
    )
    fs.writeFileSync(join(dir, 'host.js'), 'function execute(){return {message:"' + scope + '"}}')
    fs.writeFileSync(join(dir, 'private.txt'), 'fixture')
    assert.equal(JSON.parse(cli('deploy', 'journal', scope, '--yes', '--json')).id, 'journal')
    assert.deepEqual(fs.readdirSync(installation(base)).sort(), [
      'host.js',
      'package.json',
    ])
    assert.equal(JSON.parse(read(installation(base), 'package.json')).studio.title, scope)
  }
  const dir = source(local)
  const first = read(installation(local), 'host.js')
  assert.throws(() => cli('update', 'journal', '--local', '--dry-run'), /deploy/)
  cli('disable', 'journal', '--local')
  fs.writeFileSync(join(dir, 'host.js'), 'function execute(){return {message:"v2"}}')
  cli('deploy', 'journal', '--local', '--yes')
  assert.match(read(installation(local), 'host.js'), /v2/)
  assert.equal(
    JSON.parse(read(local, 'extensions.lock.json')).entries['plugin:journal'].enabled,
    false,
  )
  const merged = directoryExtensions(environment({ home: local }), environment({ home: global }))
  const matches = merged.inspect().filter((row) => row.id === 'journal')
  assert.equal(matches.length, 1)
  assert.equal(matches[0].active, false)
  assert.equal(matches[0].path, installation(local))
  assert.match(read(installation(global), 'host.js'), /global/)
  cli('rollback', 'journal', '--local')
  assert.equal(read(installation(local), 'host.js'), first)
  assert.match(read(dir, 'host.js'), /v2/)
  cli('uninstall', 'journal', '--local')
  assert(fs.existsSync(installation(local)))
  assert(JSON.parse(read(local, 'extensions.lock.json')).entries['plugin:journal'].removed)
  assert(fs.existsSync(join(dir, 'index.tsx')))
  assert(fs.existsSync(installation(global)))
})

function commandSource(t) {
  const fixtureData = fixture(t)
  const { cli, local } = fixtureData
  cli('create', 'journal', '--local')
  const dir = source(local)
  const meta = {
    id: 'journal',
    type: 'plugin',
    version: '1.0.0',
    apiVersion: 1,
    host: 'host.js',
    commands: [{ id: 'hello', title: 'Hello' }],
  }
  const manifest = (fields = {}) =>
    fs.writeFileSync(join(dir, 'package.json'), JSON.stringify({name:'journal',version:'1.0.0',studio:{ ...meta, ...fields }}))
  manifest()
  fs.writeFileSync(join(dir, 'host.js'), 'function execute(){return {message:"ok"}}')
  return { ...fixtureData, dir, manifest }
}

for (const script of ['host.js', 'client.js']) {
  test('Failed deployment preserves release and lock ' + script, (t) => {
    const { cli, dir, local, manifest } = commandSource(t)
    cli('deploy', 'journal', '--local', '--yes')
    const lock = read(local, 'extensions.lock.json')
    const previous = read(installation(local), 'host.js')
    if (script === 'client.js') {
      fs.writeFileSync(join(dir, 'view.html'), '<main></main>')
      manifest({ view: 'view.html', viewScript: script })
    }
    fs.writeFileSync(join(dir, script), 'const broken = ;')
    assert.throws(
      () => cli('deploy', 'journal', '--local', '--yes'),
      /SyntaxError|Unexpected token/,
    )
    assert.equal(read(local, 'extensions.lock.json'), lock)
    assert.equal(read(installation(local), 'host.js'), previous)
  })
}

test('Dry runs enforce dependencies, collisions and source boundaries', (t) => {
  const { cli, manifest, dir } = commandSource(t)
  for (const action of ['dev', 'deploy']) {
    const preview = () => cli(action, 'journal', '--local', '--dry-run', '--json')
    for (const dep of ['missing', 'studio-document', 'journal']) {
      manifest({ requires: [dep] })
      assert.throws(preview)
    }
    manifest({ requires: ['explorer'] })
    assert.deepEqual(JSON.parse(preview()).requires, ['explorer'])
    manifest({ host: 'missing.js' })
    assert.throws(preview)
    manifest({ entry: 'missing.tsx', viewBundle: 'view.js' })
    assert.throws(preview)
    assert(!fs.existsSync(join(dir, 'view.js')))
  }
})

test('Installed folders are invalid development sources', (t) => {
  const { cli, local } = commandSource(t)
  cli('deploy', 'journal', '--local', '--yes')
  assert.throws(() => cli('deploy', installation(local), '--local', '--dry-run'))
})

test('Shared packages deduplicate across environments without sharing activation or modifying source', (t) => {
  const { cli, local, global, home, root, dir } = commandSource(t)
  const other = join(home, 'second')
  fs.mkdirSync(other)
  const deploy = (target) => cli('deploy', dir, '--local', '--yes', '-w', target)
  deploy(root)
  const path = installation(local)
  const original = read(dir, 'host.js')
  const before = fs.statSync(path).ino
  deploy(other)
  const second = join(global,'projects',hash(other))
  assert.equal(installation(second), path)
  assert.equal(fs.statSync(path).ino, before)
  assert.equal(fs.existsSync(join(second, 'plugins')), false)
  assert.deepEqual(fs.readdirSync(join(global, 'store')), [path.split('/').at(-1)])
  assert(!read(second, 'extensions.lock.json').includes(path))
  const store = (...args) => JSON.parse(cli('store', ...args, '--json'))
  assert.equal(store('list').entries[0].references.length, 2)
  const firstEnv = environment({ home: local })
  const secondEnv = environment({ home: second })
  const installed = (env) => env.inspect().find((r) => r.id === 'journal')
  assert(installed(firstEnv).active && installed(secondEnv).active)
  assert.notEqual(installed(firstEnv).installationHome, installed(secondEnv).installationHome)
  cli('disable', 'journal', '--local')
  assert(!installed(firstEnv).active && installed(secondEnv).active)
  fs.writeFileSync(join(dir, 'host.js'), 'function execute(){return 2}')
  deploy(root)
  assert.notEqual(installation(local), path)
  assert.equal(installation(second), path)
  cli('rollback', 'journal', '--local')
  assert.equal(installation(local), path)
  cli('uninstall', 'journal', '--local')
  assert(installed(secondEnv).active)
  const current = store('list').entries.find(item => path.endsWith(item.digest))
  assert(current.references.some(ref => ref.home === local && ref.snapshot))
  assert(current.references.some(ref => ref.home === second && ref.enabled))
  const preview = store('prune', '--dry-run')
  assert.equal(preview.entries.length, 1)
  assert.equal(store('prune').removedBytes, preview.reclaimableBytes)
  assert(installed(secondEnv).active)
  assert.equal(read(dir, 'host.js'), 'function execute(){return 2}')
  for (const folder of fs.readdirSync(join(local, 'backups'))) {
    assert.deepEqual(fs.readdirSync(join(local, 'backups', folder)), ['snapshot.json'])
  }
  fs.appendFileSync(join(path, 'host.js'), ' ')
  assert(!installed(secondEnv).active)
  fs.writeFileSync(join(dir, 'host.js'), original)
  assert.throws(() => deploy(root), /integrity failure/)
  assert.equal(fs.statSync(path).ino, before)
})

test('An open folder follows its first local deployment, updates and lock removal', async t => {
  const { cli, root, local, global } = fixture(t)
  const { folderExtensions, base } = await import('../../packages/services/environment.mjs')
  const { serve } = await import('../../packages/server/index.mjs')
  const env = folderExtensions(root, environment({ home: global }), false)
  const app = await serve({ root, home: global, base }, env, 0, true)
  t.after(() => {
    app.server.closeAllConnections()
    app.server.close()
  })
  const token = (await (await fetch(app.url, { headers: { connection: 'close' } })).text()).match(/name="studio" content="([^"]+)"/)[1]
  async function request(op) {
    const response = await fetch(app.url + '/api', {
      method: 'POST', headers: { connection: 'close', origin: app.url, 'x-studio': token },
      body: JSON.stringify({ op, args: {} }),
    })
    return (await response.json()).value
  }
  const plugin = async () => (await request('bootstrap')).plugins.find(p => p.id === 'journal')
  const initial = await request('poll')
  assert(!fs.existsSync(local))
  cli('create', 'journal', '--local')
  assert.equal(await plugin(), undefined)
  const manifest = join(source(local), 'package.json')
  const deploy = title => {
    fs.writeFileSync(manifest, JSON.stringify({
      name:'journal',version:'1.0.0',studio:{id: 'journal', type: 'plugin', apiVersion: 1, title},
    }))
    cli('deploy', 'journal', '--local', '--yes')
  }
  deploy('First')
  assert.notEqual((await request('poll')).revision, initial.revision)
  const first = await plugin()
  assert(first.active)
  assert.equal(first.installationScope, 'local')
  deploy('Second')
  assert.equal((await plugin()).title, 'Second')
  assert.notEqual((await plugin()).generation, first.generation)
  const lock = join(local, 'extensions.lock.json')
  const saved = fs.readFileSync(lock)
  fs.unlinkSync(lock)
  assert.equal(await plugin(), undefined)
  fs.symlinkSync(join(global, 'extensions.lock.json'), lock)
  assert.throws(() => env.load(), /Linked/)
  fs.unlinkSync(lock)
  fs.writeFileSync(lock, saved)
  assert.equal((await plugin()).title, 'Second')
  cli('uninstall', 'journal', '--local', '--yes')
  assert(!(await plugin())?.active)
})

test('Unqualified development stays local and team inspection never builds a checkout', t => {
  const {cli,local,global} = fixture(t)
  cli('create','journal','--global')
  assert.throws(()=>cli('dev','journal','--dry-run'))
  assert.throws(()=>cli('deploy','journal','--dry-run'))
  const created=JSON.parse(cli('create','journal','--json'))
  assert.equal(created.source,source(local))
  assert.match(read(source(local),'skill/SKILL.md'), /name: journal/)
  assert.equal(JSON.parse(cli('dev','journal','--dry-run','--json')).source,source(local))
  assert.equal(JSON.parse(cli('deploy','journal','--dry-run','--json')).environment,local)
  assert.equal(JSON.parse(cli('list','--sources','--json'))[0].source,source(local))
  assert.equal(JSON.parse(cli('list','--sources','--global','--json'))[0].source,source(global))
  assert(!fs.existsSync(join(local,'extensions.lock.json')))
  fs.symlinkSync(source(global),join(local,'plugins/alias'))
  assert.equal(JSON.parse(cli('list','--sources','--json')).length,1)
})
