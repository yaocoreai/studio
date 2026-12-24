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
  const root = join(home, 'explorer')
  fs.mkdirSync(root)
  const local = join(root, '.studio'),
    global = join(home, '.studio')
  const cli = (...args) =>
    execFileSync(process.execPath, ['--import', new URL('../fixtures/install-terminal.mjs',import.meta.url).href, resolve('packages/cli/index.mjs'), 'extension', ...args], {
      cwd: root,
      env: { ...process.env, HOME: home },
      encoding: 'utf8',
      stdio: 'pipe',
    })
  return { cli, home, root, local, global }
}
const source = (home) => join(home, 'development/plugins/journal')
const installation = (home) => join(home, 'plugins/journal')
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
  assert(!fs.existsSync(join(global,'extensions.lock.json')))
  for (const action of ['dev', 'deploy']) {
    const plan = JSON.parse(cli(action, 'journal', '--global', '--dry-run', '--json'))
    assert.deepEqual(plan.permissions, ['read', 'write'])
    assert.equal(plan.source, dir)
    assert.throws(() => cli(action, 'journal', '--global'), /--yes/)
  }
  assert(!fs.existsSync(join(global,'extensions.lock.json')))
  assert(!fs.existsSync(join(dir, 'view.js')))
  fs.symlinkSync(global, local)
  assert.throws(() => cli('deploy', 'journal', '--local', '--yes'))
  fs.unlinkSync(local)
  cli('create', 'journal', '--local')
  fs.renameSync(join(local, 'development'), join(home, 'original'))
  fs.symlinkSync(join(global, 'development'), join(local, 'development'))
  assert.throws(() => cli('dev', 'journal', '--local', '--yes'), /linked/)
  assert.throws(() => cli('create', 'another', '--local'))
  assert(!fs.existsSync(join(global, 'development/plugins/another')))
})

test('Personal and project deployment respect disabled overrides', (t) => {
  const { cli, local, global } = fixture(t)
  for (const [scope, base] of [
    ['--global', global],
    ['--local', local],
  ]) {
    cli('create', 'journal', scope)
    const dir = source(base)
    const meta = JSON.parse(read(dir, 'plugin.json'))
    fs.writeFileSync(
      join(dir, 'plugin.json'),
      JSON.stringify({
        id: meta.id,
        apiVersion: 1,
        version: meta.version,
        type: 'plugin',
        title: scope,
        host: 'host.js',
        commands: [{ id: 'hello', title: 'Hello' }],
      }),
    )
    fs.writeFileSync(join(dir, 'host.js'), 'function execute(){return {message:"' + scope + '"}}')
    fs.writeFileSync(join(dir, 'private.txt'), 'fixture')
    assert.equal(JSON.parse(cli('deploy', 'journal', scope, '--yes', '--json')).id, 'journal')
    assert.deepEqual(fs.readdirSync(installation(base)).sort(), [
      'host.js',
      'package.json',
      'plugin.json',
    ])
    assert.equal(JSON.parse(read(installation(base), 'plugin.json')).title, scope)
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
  assert(!fs.existsSync(installation(local)))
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
    fs.writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ ...meta, ...fields }))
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
