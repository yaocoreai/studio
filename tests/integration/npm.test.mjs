import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { environment, workspaceExtensions } from '../../packages/services/environment.mjs'
import * as tar from 'tar'
test('npm installation and removal preserve workspace data', (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-npm-'))
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }))
  const env = {
    ...process.env,
    HOME: temp,
    npm_config_cache: process.env.npm_config_cache || join(temp, 'cache'),
    npm_config_audit: 'false',
    npm_config_fund: 'false',
  }
  const run = (cwd, cmd, ...args) =>
    execFileSync(cmd, args, { cwd, encoding: 'utf8', env, timeout: 90000 })
  const packed = JSON.parse(
    run(process.cwd(), 'npm', 'pack', '--json', '--ignore-scripts', '--pack-destination', temp),
  )[0]
  assert(!packed.files.some((f) => /^(archive|studio-debug|tests)\//.test(f.path)))
  const pkg = join(temp, packed.filename)
  const root = join(temp, 'Project A'),
    project = join(temp, 'Apply'),
    prefix = join(temp, 'prefix')
  for (const d of [root, project]) fs.mkdirSync(d)
  fs.writeFileSync(join(project, 'package.json'), '{"private":true,"scripts":{"dev":"example"}}')
  run(
    project,
    'npm',
    'install',
    '--save-dev',
    pkg,
    '--omit=optional',
    '--ignore-scripts',
    '--prefer-offline',
  )
  const local = join(project, 'node_modules/.bin/studio')
  // Resolve the provider and driver from the tarball alone, without build tools.
  run(
    project,
    process.execPath,
    '--input-type=module',
    '-e',
    `
    import assert from 'node:assert/strict'
    import { activate } from './node_modules/@yaocoreai/studio/dist/providers/privacy.mjs'
    const options = { root: process.cwd() }
    const password = 'fixture-only'
    for (const action of ['create', 'unlock']) {
      const provider = activate(options)
      try {
        const request = (action, args = {}) => provider.handle(null, JSON.stringify({ action, ...args }))
        assert.equal((await request('status')).ready, true)
        const { token } = await request(action, { password })
        assert(token)
        assert.deepEqual(await request('list', { token }), [])
      } finally {
        provider.dispose()
      }
    }
  `,
  )
  run(project, local, 'plugin', 'create', 'sample')
  assert(fs.existsSync(join(project, 'sample/types/sdk/project.d.ts')))
  assert(fs.existsSync(join(project, 'node_modules/@yaocoreai/studio/dist/plugin-sdk/sdk.js')))
  const alias = join(temp, 'home-alias')
  fs.symlinkSync(temp, alias, 'dir')
  const throughAlias = (...args) =>
    execFileSync(local, args, { cwd: root, encoding: 'utf8', env: { ...env, HOME: alias } })
  throughAlias('sync')
  assert(throughAlias('doctor', '--global').includes('Studio environment ' + join(temp, '.studio')))
  run(root, local, 'sync')
  assert.deepEqual(fs.readdirSync(root), [])
  assert(fs.existsSync(join(temp, '.studio/plugins/layout/plugin.json')))
  run(project, local, 'sync', '-w', root, '--local')
  assert(fs.existsSync(join(root, '.studio/skills/official/studio-document/SKILL.md')))
  const localHome = join(root, '.studio')
  assert(run(root, local, 'doctor').includes('Studio environment ' + localHome))
  assert(run(project, local, 'doctor', '-w', root).includes('Studio environment ' + localHome))
  run(project, local, 'skill', 'disable', 'studio-document', '-w', root)
  assert.equal(
    environment({ home: localHome }).load().entries['skill:studio-document'].enabled,
    false,
  )
  assert.equal(
    environment({ home: join(temp, '.studio') }).load().entries['skill:studio-document'].enabled,
    true,
  )
  assert(
    run(root, local, 'doctor', '--global').includes('Studio environment ' + join(temp, '.studio')),
  )
  assert.throws(() => run(root, local, 'doctor', '--global', '--local'), /mutually exclusive/)
  const nested = join(root, 'nested')
  fs.mkdirSync(nested)
  assert(run(nested, local, 'doctor').includes('Studio environment ' + join(temp, '.studio')))
  fs.symlinkSync(localHome, join(nested, '.studio'), 'dir')
  assert.throws(() => run(nested, local, 'doctor'), /symbolic link/)
  assert(
    run(nested, local, 'doctor', '--home', localHome).includes('Studio environment ' + localHome),
  )
  run(project, local, 'init', '-w', root)
  run(project, local, 'init', '-w', root)
  assert.doesNotMatch(
    fs.readFileSync(join(root, 'AGENTS.md'), 'utf8'),
    /studio skill (active|show)/,
  )
  assert.equal(fs.readFileSync(join(root, 'AGENTS.md'), 'utf8').match(/studio:begin/g).length, 1)
  assert(fs.existsSync(join(localHome, 'skills/official/studio-workbench/SKILL.md')))
  run(project, 'npm', 'uninstall', '@yaocoreai/studio', '--ignore-scripts')
  assert.equal(JSON.parse(fs.readFileSync(join(project, 'package.json'))).scripts.dev, 'example')
  run(temp, 'npm', 'install', '--prefix', prefix, '-g', pkg, '--ignore-scripts', '--prefer-offline')
  if (process.platform === 'darwin') {
    const cli = join(prefix, 'bin/studio')
    assert.equal(JSON.parse(run(root, cli, 'app', 'status')).installed, false)
    const bundle = run(root, cli, 'app', 'install', '--window', '-w', root).trim()
    assert(fs.existsSync(join(prefix,'lib/node_modules/@yaocoreai/studio/packages/cli/mac-window.js')))
    assert(fs.existsSync(join(prefix,'lib/node_modules/@yaocoreai/studio/packages/cli/mac-choose.js')))
    assert(fs.statSync(join(bundle, 'Contents/Resources/Studio.icns')).size > 0)
    assert(fs.readFileSync(join(bundle, 'Contents/MacOS/Studio'), 'utf8').includes(prefix))
    run(root, cli, 'app', 'uninstall')
    assert(!fs.existsSync(bundle))
  }
  run(root, join(prefix, 'bin/studio'), 'sync', '--home', join(temp, 'custom'))
  run(temp, 'npm', 'uninstall', '--prefix', prefix, '-g', '@yaocoreai/studio', '--ignore-scripts')
  assert(fs.existsSync(join(temp, 'custom/extensions.lock.json')))
  assert(fs.existsSync(join(root, '.studio/plugins/privacy/plugin.json')))
})
// Use an actual CLI launch so implicit environment selection and startup order are covered.
async function launchWorkspace(root, env, ...flags) {
  const child = spawn(
    process.execPath,
    [resolve('packages/cli/index.mjs'), '-p', '0', '--no-open', ...flags],
    { cwd: root, env, timeout: 15000, stdio: ['ignore', 'pipe', 'inherit'] },
  )
  const exit = once(child, 'exit')
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      if (!line.startsWith('http://127.0.0.1:')) continue
      const response = await fetch(line + '/instance')
      assert(response.ok)
      return
    }
    assert.fail('Workspace server did not start')
  } finally {
    child.kill()
    await exit
  }
}

test('Local registry install, upgrade, rollback and conflict checks', async (t) => {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-registry-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const home = join(root, 'home'),
    manager = environment({ home })
  manager.sync()
  const artifacts = new Map()
  const reg = createServer((req, res) => {
    const out = artifacts.get(req.url)
    if (!out) {
      res.writeHead(404)
      return res.end()
    }
    res.setHeader(
      'content-type',
      Buffer.isBuffer(out) ? 'application/octet-stream' : 'application/json',
    )
    res.end(out)
  })
  reg.listen(0, '127.0.0.1')
  await once(reg, 'listening')
  const addr = 'http://127.0.0.1:' + reg.address().port + '/'
  const prev = process.env.npm_config_registry
  process.env.npm_config_registry = addr
  t.after(() => {
    reg.close()
    if (prev) process.env.npm_config_registry = prev
    else delete process.env.npm_config_registry
  })
  const pkg = join(root, 'package')
  fs.mkdirSync(pkg)
  for (const type of ['plugin', 'skill']) {
    const name = 'fixture-studio-' + type,
      id = 'demo-' + type,
      versions = {}
    for (const version of ['1.0.0', '1.1.0']) {
      const meta = {
        name,
        version,
        studio: { type, manifest: type + '.json' },
      }
      fs.writeFileSync(join(pkg, 'package.json'), JSON.stringify(meta))
      fs.writeFileSync(
        join(pkg, type + '.json'),
        JSON.stringify({
          id,
          type,
          version,
          apiVersion: 1,
          title: 'Fixture',
          description: 'Release ' + version,
        }),
      )
      fs.writeFileSync(join(pkg, 'SKILL.md'), '# fixture ' + version)
      const fname = name + '-' + version + '.tgz'
      await tar.create({ cwd: root, file: join(root, fname), gzip: true }, ['package'])
      const bytes = fs.readFileSync(join(root, fname))
      artifacts.set('/' + fname, bytes)
      versions[version] = {
        ...meta,
        dist: {
          tarball: addr + fname,
          integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64'),
        },
      }
    }
    artifacts.set('/' + name, JSON.stringify({ name, 'dist-tags': { latest: '1.1.0' }, versions }))
  }
  const workspace = join(root, 'workspace')
  fs.mkdirSync(workspace)
  for (const [scope, type] of [
    ['--local', 'plugin'],
    ['--global', 'skill'],
  ]) {
    execFileSync(
      process.execPath,
      [
        resolve('packages/cli/index.mjs'),
        type,
        'install',
        join(root, 'fixture-studio-' + type + '-1.0.0.tgz'),
        scope,
      ],
      {
        cwd: workspace,
        env: { ...process.env, HOME: root, npm_config_fetch_retries: '0' },
        timeout: 20000,
      },
    )
  }
  for (const [base, type] of [
    [workspace, 'plugin'],
    [root, 'skill'],
  ]) {
    const installed = environment({ home: join(base, '.studio') })
      .inspect()
      .filter((r) => r.active)
    assert(installed.some((r) => r.id === 'layout'))
    assert.deepEqual(
      installed.filter((r) => r.id.startsWith('demo-')).map((r) => r.type),
      [type],
    )
  }
  const local = environment({ home: join(workspace, '.studio') })
  const globalEnv = environment({ home: join(root, '.studio') })
  const doctor = (...flags) =>
    execFileSync(process.execPath, [resolve('packages/cli/index.mjs'), 'doctor', ...flags], {
      cwd: workspace,
      encoding: 'utf8',
      env: { ...process.env, HOME: root },
    })
  const detected = doctor()
  assert.match(detected, /demo-plugin/)
  assert.match(detected, /demo-skill/)
  assert.doesNotMatch(doctor('--local'), /demo-skill/)
  assert.doesNotMatch(doctor('--global'), /demo-plugin/)
  const combined = workspaceExtensions(local, globalEnv)
  const merged = combined.inspect()
  assert(merged.some((r) => r.id === 'demo-plugin' && r.active && !r.global))
  assert(merged.some((r) => r.id === 'demo-skill' && r.active && r.global))
  assert.equal(merged.filter((r) => r.id === 'studio-document').length, 1)
  assert.deepEqual(
    Object.fromEntries(
      local
        .inspect()
        .filter((r) => r.type === 'skill' && r.source === 'builtin')
        .map((r) => [r.id, r.active]),
    ),
    {
      'studio-document': true,
      'studio-workbench': true,
      'studio-plugin-dev': false,
      'studio-skill-dev': false,
    },
  )
  local.toggle('skill', 'studio-plugin-dev', true)
  local.sync()
  assert(local.inspect().find((r) => r.id === 'studio-plugin-dev').active)
  local.toggle('skill', 'studio-document', false)
  assert(!combined.inspect().find((r) => r.id === 'studio-document').active)
  assert(globalEnv.inspect().find((r) => r.id === 'studio-document').active)
  const before = combined.load()
  globalEnv.toggle('skill', 'demo-skill', false)
  assert.notDeepEqual(combined.load(), before)
  assert(!combined.inspect().find((r) => r.id === 'demo-skill').active)
  const project = join(root, 'index-project')
  fs.mkdirSync(project)
  const guide = join(project, 'AGENTS.md')
  const index = () => fs.readFileSync(guide, 'utf8')
  fs.writeFileSync(
    guide,
    'user prefix\r\n<!-- studio:begin -->\r\n<!-- studio:end -->\r\nuser suffix',
  )
  // npm pack is synchronous inside the CLI. Use an async child so the registry can serve requests.
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  // Two connected projects share one global installation. Only the launched root may change.
  const second = join(root, 'second')
  fs.mkdirSync(second)
  const isolated = { ...process.env, HOME: root, npm_config_fetch_retries: '0' }
  const cli = (cwd, ...args) =>
    promisify(execFile)(process.execPath, [resolve('packages/cli/index.mjs'), ...args], {
      cwd,
      env: isolated,
      timeout: 30000,
    })
  const secondGuide = join(second, 'AGENTS.md')
  const secondIndex = () => fs.readFileSync(secondGuide, 'utf8')
  const prefix = 'Custom rules  \r\n<!-- studio:begin -->\r\n'
  const suffix = '<!-- studio:end -->\r\nKeep this too.'
  await cli(workspace, 'skill', 'enable', 'demo-skill', '--global')
  for (const cwd of [workspace, second]) {
    fs.writeFileSync(join(cwd, 'AGENTS.md'), prefix + suffix)
    await cli(cwd, 'skill', 'select', 'demo-skill')
  }
  const initial = secondIndex()
  assert.match(initial, /Release 1\.0\.0/)
  const selection = join(second, '.studio', 'skills.json')
  const selected = fs.readFileSync(selection)
  await cli(workspace, 'skill', 'update', 'demo-skill', '--global')
  assert.match(fs.readFileSync(join(workspace, 'AGENTS.md'), 'utf8'), /Release 1\.1\.0/)
  assert.equal(secondIndex(), initial)
  for (const mode of ['--readonly', '--dry-run']) {
    await launchWorkspace(second, isolated, mode)
    assert.equal(secondIndex(), initial)
  }
  await launchWorkspace(second, isolated)
  assert.equal(secondIndex(), initial.replace('Release 1.0.0', 'Release 1.1.0'))
  const updated = fs.statSync(secondGuide)
  await launchWorkspace(second, isolated)
  assert.equal(fs.statSync(secondGuide).ino, updated.ino)
  assert.equal(fs.statSync(secondGuide).mtimeMs, updated.mtimeMs)
  await cli(workspace, 'skill', 'disable', 'demo-skill', '--global')
  await launchWorkspace(second, isolated)
  assert.equal(secondIndex(), prefix + suffix)
  await cli(workspace, 'skill', 'enable', 'demo-skill', '--global')
  await launchWorkspace(second, isolated)
  assert.match(secondIndex(), /Release 1\.1\.0/)
  await cli(workspace, 'skill', 'uninstall', 'demo-skill', '--global')
  assert.match(secondIndex(), /Release 1\.1\.0/)
  await launchWorkspace(second, isolated)
  assert.equal(secondIndex(), prefix + suffix)
  assert.deepEqual(fs.readFileSync(selection), selected)
  assert(!fs.existsSync(join(second, '.studio', 'extensions.lock.json')))
  for (const type of ['plugin', 'skill']) {
    const id = 'demo-' + type
    const run = async (...args) =>
      promisify(execFile)(
        process.execPath,
        [resolve('packages/cli/index.mjs'), type, ...args, '--home', home, '-w', project],
        {
          timeout: 30000,
          env: { ...process.env, npm_config_fetch_retries: '0' },
        },
      )
    await run('install', 'fixture-studio-' + type + '@1.0.0')
    const row = () => manager.inspect().find((r) => r.id === id)
    assert.equal(row().version, '1.0.0')
    {
      const inherited = environment({
        home,
        inherited: true,
        trustDir: join(root, 'receipts'),
      })
      const pending = () => inherited.inspect().find((item) => item.id === id)
      assert(!pending().active)
      inherited.toggle(type, id, true)
      assert(pending().active)
      if (type === 'plugin') {
        const original = fs.readFileSync(inherited.lock)
        try {
          for (const change of [{ registry: 'https://other.invalid/' }, { localBuild: true }]) {
            const state = JSON.parse(original)
            Object.assign(Object.values(state.entries).find(r => r.id === id), change)
            fs.writeFileSync(inherited.lock, JSON.stringify(state))
            assert(pending().pending)
            assert(!pending().active)
          }
          const state = JSON.parse(original)
          Object.values(state.entries).find(r => r.id === id).permissions = ['privacy.decrypt.run']
          fs.writeFileSync(inherited.lock, JSON.stringify(state))
          assert(!row().active)
          assert.throws(() => inherited.toggle(type, id, true))
        } finally {
          fs.writeFileSync(inherited.lock, original)
        }
        assert(pending().active)
      }
    }
    if (type === 'skill') {
      await run('select', id)
      assert.match(index(), /studio skill show demo-skill.*Release 1\.0\.0/)
      await run('update', id, '--dry-run')
      assert.match(index(), /Release 1\.0\.0/)
      await run('update', id)
      assert.match(index(), /Release 1\.1\.0/)
      assert.doesNotMatch(index(), /Release 1\.0\.0|# fixture|skill active/)
      await run('rollback', id)
      assert.match(index(), /Release 1\.0\.0/)
    }
    await run('disable', id)
    if (type === 'skill') assert.doesNotMatch(index(), /demo-skill/)
    await run('update', id)
    assert.equal(row().version, '1.1.0')
    assert(!row().active)
    await run('rollback', id)
    assert.equal(row().version, '1.0.0')
    await run('enable', id)
    if (type === 'skill') assert.match(index(), /Release 1\.0\.0/)
    assert(row().active)
    const file = join(row().path, 'SKILL.md')
    const before = fs.readFileSync(file)
    fs.writeFileSync(file, 'user change')
    await assert.rejects(run('uninstall', id))
    assert.equal(fs.readFileSync(file, 'utf8'), 'user change')
    fs.writeFileSync(file, before)
    await run('uninstall', id)
    assert(!fs.existsSync(file))
    if (type === 'skill')
      assert.equal(
        index(),
        'user prefix\r\n<!-- studio:begin -->\r\n<!-- studio:end -->\r\nuser suffix',
      )
  }
})

test('Development defaults to the selected workspace root', (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-dev-'))
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }))
  const cwd = join(temp, 'project')
  fs.mkdirSync(join(cwd, 'tools'), { recursive: true })
  // Exercise the actual launcher and CLI without rebuilding or starting a server.
  for (const script of ['dev.mjs', 'dev-server.mjs', 'build-plan.mjs'])
    fs.copyFileSync(join('tools', script), join(cwd, 'tools', script))
  fs.symlinkSync(resolve('packages'), join(cwd, 'packages'), 'dir')
  fs.writeFileSync(join(cwd, 'tools/build.mjs'), '')
  const run = (...args) =>
    execFileSync(process.execPath, [join(cwd, 'tools/dev.mjs'), 'doctor', ...args], {
      cwd,
      env: { ...process.env, HOME: temp },
      encoding: 'utf8',
    })
      .split('\n')
      .slice(0, 2)
  assert.deepEqual(run(), ['Workspace ' + cwd, 'Studio environment ' + join(cwd, '.studio')])
  assert(!fs.existsSync(join(cwd, 'studio-debug')))
  const other = join(cwd, 'demo')
  fs.mkdirSync(other)
  for (const args of [['-w', 'demo'], ['--workspace=demo']])
    assert.deepEqual(run(...args), [
      'Workspace ' + other,
      'Studio environment ' + join(other, '.studio'),
    ])
})
