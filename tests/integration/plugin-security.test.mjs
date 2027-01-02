import defaultPreset from '../../presets/default.json' with { type: 'json' }
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import * as tar from 'tar'

test('doctor, standalone and toolkit transactions share non-executing plugin diagnostics', async (t) => {
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-security-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const dir = join(home, 'package'),
    cwd = join(home, 'explorer'),
    bin = join(home, 'bin')
  for (const d of [dir, cwd, bin]) fs.mkdirSync(d)
  const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value))
  const read = (file) => JSON.parse(fs.readFileSync(file))
  const cli = (...args) =>
    spawnSync(process.execPath, ['--import', new URL('../fixtures/install-terminal.mjs',import.meta.url).href, resolve('packages/cli/index.mjs'), ...args], {
      cwd,
      env: { ...process.env, HOME: home, PATH: bin + ':' + process.env.PATH },
      encoding: 'utf8',
    })
  const run = (...args) => {
    const result = cli(...args)
    assert.equal(result.status, 0, result.stderr)
    return result.stdout
  }
  const denied = (...args) => {
    const result = cli(...args)
    assert.notEqual(result.status, 0)
    return result.stderr
  }
  fs.writeFileSync(
    join(bin, 'npm'),
    `#!/bin/sh
[ "$1" = pack ] || exit 1
cp "$HOME/demo.tgz" demo.tgz
echo '[{"name":"demo","unpackedSize":2048,"filename":"demo.tgz"}]'
`,
    { mode: 0o755 },
  )
  const pack = async (version, fields) => {
    write(join(dir, 'package.json'), {
      name: 'demo',
      version,
      studio: {type: 'plugin',

      apiVersion: 1,
      id: 'demo',
      host: 'host.js',
      ...fields,}
    })
    fs.writeFileSync(join(dir, 'host.js'), "require('node:fs').writeFileSync('executed','bad')")
    await tar.c({ cwd: home, file: join(home, 'demo.tgz') }, ['package'])
  }
  const doctor = () => JSON.parse(run('doctor', '--security', '--json', '--global'))
  const demo = () => doctor().plugins.find((p) => p.id === 'demo')
  const lock = join(home, '.studio/extensions.lock.json')
  const install = ['extension', 'install', 'demo', '--global']
  const update = ['extension', 'update', 'demo', '--global']
  assert.equal(doctor().plugins.length, defaultPreset.length)
  assert(!fs.existsSync(lock))
  fs.writeFileSync(join(dir, 'demo.html'), '<p>Demo</p>')
  const replacement = {
    view: 'demo.html',
    contributes: { slots: [{ slot: 'layout.content', id: 'dashboard', render: true }] },
  }
  await pack('1.0.0', replacement)
  assert.match(run(...install, '--dry-run'), /VIEW_OVERRIDE/)
  assert(!fs.existsSync(lock))
  assert.match(denied(...install), /VIEW_OVERRIDE/)
  run(...install, '--yes')
  assert.equal(demo().level, 'review')
  assert.equal(demo().scope, 'global')
  const audit=doctor()
  assert.equal(audit.summary.blocked,0)
  assert.equal(audit.summary.clear,12)
  for(const id of ['authorization','privacy-contract','resource-contract','web-contract','service-contract','theme-zinc','language-en','language-ja','language-zh-cn','language-de','language-ko']) assert.equal(audit.plugins.find(p=>p.id===id).level,'clear')
  assert(audit.plugins.find(p=>p.id==='explorer').findings.some(f=>f.code==='FILE_OR_MANAGEMENT_ACCESS'))
  assert.deepEqual(JSON.parse(run('doctor', '--global', '--json')).security, doctor())
  await pack('1.1.0', {
    permissions: ['read', 'write', 'manage'],
    services: ['read', 'save', 'extension'],
    consumesSettings: ['theme.color:write'],
  })
  const before = fs.readFileSync(lock)
  assert.match(run(...update, '--dry-run'), /ADDED_GRANTS/)
  assert.match(denied(...update), /CROSS_PLUGIN_SETTINGS_WRITE/)
  assert.deepEqual(fs.readFileSync(lock), before)
  run(...update, '--yes')
  const report = demo()
  assert.deepEqual(report.services, ['read', 'save', 'extension'])
  assert(report.findings.some((f) => f.code === 'ADDED_GRANTS' && f.evidence.from === '1.0.0'))
  const after = fs.readFileSync(lock)
  assert.equal(JSON.parse(run(...update, '--json')).unchanged, true)
  assert.deepEqual(fs.readFileSync(lock), after)
  assert.deepEqual(demo(), report)
  run('extension', 'disable', 'demo', '--global')
  assert.equal(demo().active, false)
  const state = read(lock)
  const original = fs.readFileSync(lock)
  state.entries['plugin:demo'].permissions = []
  write(lock, state)
  assert.equal(demo().findings[0].code, 'GRANT_MISMATCH')
  assert.match(denied(...update, '--yes'), /GRANT_MISMATCH/)
  fs.writeFileSync(lock, original)
  const host = join(home, '.studio/store', state.entries['plugin:demo'].hash, 'host.js')
  const data = fs.readFileSync(host)
  fs.appendFileSync(host, '//changed')
  assert.equal(demo().level, 'blocked')
  assert.match(denied(...install, '--yes'), /INTEGRITY_FAILED/)
  assert.match(denied(...update, '--yes'), /INTEGRITY_FAILED/)
  fs.writeFileSync(host, data)
  const snapshot = join(
    home,
    '.studio/backups',
    state.entries['plugin:demo'].grantSnapshot,
    'snapshot.json',
  )
  const snapshotData = read(snapshot)
  const originalSnapshot = fs.readFileSync(snapshot)
  snapshotData.records[0].old.permissions = ['manage']
  write(snapshot, snapshotData)
  const noHistory = demo()
  assert(noHistory.findings.some(f => f.code === 'HISTORY_UNAVAILABLE'))
  assert(!noHistory.findings.some(f => f.code === 'ADDED_GRANTS'))
  assert.match(denied('extension', 'rollback', 'demo', '--global'), /GRANT_MISMATCH/)
  assert.deepEqual(fs.readFileSync(lock), original)
  fs.writeFileSync(snapshot, originalSnapshot)
  run('extension', 'rollback', 'demo', '--global')
  assert.equal(demo().version, '1.0.0')
  run('extension', 'uninstall', 'demo', '--global')
  assert.equal(demo(), undefined)
  const kit = join(cwd, 'kit.json')
  write(kit, {
    id: 'kit',
    version: '1.0.0',
    members: [{ type: 'plugin', package: 'demo', id: 'demo', version: '1.1.0' }],
  })
  assert.match(run('extension', 'install', kit, '--dry-run'), /FILE_OR_MANAGEMENT_ACCESS/)
  run('extension', 'install', kit, '--yes')
  assert.equal(demo().level, 'review')
  assert.equal(JSON.parse(run('extension', 'update', 'kit', '--json')).unchanged, true)
  assert.match(denied(...update, '--yes'), /Managed by toolkit/)
  assert.match(denied(...install, '--yes'), /Managed by toolkit/)
  assert.deepEqual(JSON.parse(run('extension', 'update', '--all', '--global', '--json')), [])
  write(kit, { id: 'kit', version: '2.0.0', members: [] })
  assert.match(run('extension', 'update', 'kit', '--dry-run', '--json'), /"removals":[^]*"demo"/)
  assert.equal(demo().version, '1.1.0')
  fs.appendFileSync(host, '//changed')
  assert.match(denied('extension', 'update', 'kit', '--yes'), /INTEGRITY_FAILED/)
  assert.match(denied('extension', 'update', 'kit', '--dry-run'), /INTEGRITY_FAILED/)
  assert.deepEqual(fs.readdirSync(cwd), ['kit.json'])

  // Restoring a copied project must not create new approvals on this machine.
  await pack('1.0.0', {
    view: 'demo.html',
    contributes: { slots: [{ slot: 'settings.content', id: 'dashboard', render: true }] },
  })
  run('extension', 'install', 'demo', '--local')
  await pack('1.1.0', replacement)
  run('extension', 'update', 'demo', '--local', '--yes')
  fs.renameSync(join(home, '.studio-trust'), join(home, 'previous-approvals'))
  run('extension', 'rollback', 'demo', '--local')
  const local = JSON.parse(run('doctor', '--security', '--json')).plugins.find(
    (p) => p.id === 'demo',
  )
  assert.equal(local.scope, 'local')
  assert.equal(local.active, false)
  assert.deepEqual(
    local.findings.map((f) => f.code),
    ['PENDING_TRUST'],
  )
  assert(!fs.existsSync(join(home, '.studio-trust')))
  run('extension', 'enable', 'demo', '--local')
  const approved = JSON.parse(run('doctor', '--security', '--json')).plugins.find(
    (p) => p.id === 'demo',
  )
  assert.equal(approved.level, 'clear')
  assert.equal(approved.active, true)
  await pack('1.2.0', replacement)
  assert.match(denied('extension', 'update', '--all', '--local'), /VIEW_OVERRIDE/)
})
