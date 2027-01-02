import defaultPreset from '../../presets/default.json' with { type: 'json' }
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
import { environment, directoryExtensions } from '../../packages/services/environment.mjs'
import * as tar from 'tar'
const projectHome = (home, root) =>
  join(home, '.studio', 'projects', createHash('sha256').update(fs.realpathSync(root)).digest('hex'))
test('npm installation and removal preserve explorer data', (t) => {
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
    execFileSync(cmd, args, { cwd, encoding: 'utf8', env, timeout: cmd === 'npm' && args[0] === 'pack' ? 240000 : 90000 })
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
  // Load each standalone command from the installed tarball without invoking it.
  const installed = join(project, 'node_modules/@yaocoreai/studio')
  const { bin } = JSON.parse(fs.readFileSync(join(installed, 'package.json')))
  for (const entry of new Set(Object.values(bin))) {
    if (entry !== bin.studio)
      run(installed, process.execPath, '--input-type=module', '-e', 'await import(' + JSON.stringify('./' + entry) + ')')
  }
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
  run(project, local, 'extension', 'create', 'sample', '--project')
  assert(fs.existsSync(join(project, 'sample/types/sdk/project.d.ts')))
  for (const name of ['uri.d.mts', 'mappings.d.mts'])
    assert(fs.existsSync(join(project, 'sample/types/contracts', name)), name)
  assert(fs.existsSync(join(project, 'node_modules/@yaocoreai/studio/dist/plugin-sdk/sdk.js')))
  const alias = join(temp, 'home-alias')
  fs.symlinkSync(temp, alias, 'dir')
  const throughAlias = (...args) =>
    execFileSync(local, args, { cwd: root, encoding: 'utf8', env: { ...env, HOME: alias } })
  assert(throughAlias('doctor', '--global').includes('Studio environment ' + join(temp, '.studio')))
  run(root, local, 'extension','list')
  assert.deepEqual(fs.readdirSync(root), [])
  assert(!fs.existsSync(join(temp, '.studio/plugins/layout/plugin.json')))
  run(project, local, 'extension','disable','canvas','-w',root,'--local')
  assert(!fs.existsSync(join(root,'.studio/plugins')))
  const localHome = projectHome(temp, root)
  assert(!fs.existsSync(join(root,'.studio')))
  assert(run(root, local, 'doctor').includes('Studio environment ' + localHome))
  assert(run(project, local, 'doctor', '-w', root).includes('Studio environment ' + localHome))
  assert.equal(
    environment({ home: localHome }).inspect().find(r=>r.id==='canvas').enabled,
    false,
  )
  assert.equal(
    environment({ home: join(temp, '.studio') }).inspect().find(r=>r.id==='canvas').enabled,
    true,
  )
  assert(
    run(root, local, 'doctor', '--global').includes('Studio environment ' + join(temp, '.studio')),
  )
  assert.throws(() => run(root, local, 'doctor', '--global', '--local'), /mutually exclusive/)
  const nested = join(root, 'nested')
  fs.mkdirSync(nested)
  assert(run(nested, local, 'doctor').includes('Studio environment ' + join(temp, '.studio')))
  fs.symlinkSync(localHome, projectHome(temp,nested), 'dir')
  assert.throws(() => run(nested, local, 'doctor'), /symbolic link/)
  assert(
    run(nested, local, 'doctor', '--home', localHome).includes('Studio environment ' + localHome),
  )
  assert(!fs.existsSync(join(root,'AGENTS.md')))
  assert.match(run(root, local, 'extension', 'skill', 'studio'), /studio open/)
  run(project, 'npm', 'uninstall', '@yaocoreai/studio', '--ignore-scripts')
  assert.equal(JSON.parse(fs.readFileSync(join(project, 'package.json'))).scripts.dev, 'example')
  run(temp, 'npm', 'install', '--prefix', prefix, '-g', pkg, '--ignore-scripts', '--prefer-offline')
  if (process.platform === 'darwin') {
    const cli = join(prefix, 'bin/studio')
    assert.equal(JSON.parse(run(root, cli, 'launcher', 'status', '--json')).installed, false)
    const bundle = JSON.parse(run(root, cli, 'launcher', 'install', '--window', '--json')).path
    assert(fs.existsSync(join(prefix,'lib/node_modules/@yaocoreai/studio/clients/launcher/mac-window.js')))
    assert(fs.existsSync(join(prefix,'lib/node_modules/@yaocoreai/studio/clients/launcher/mac-choose.js')))
    assert(fs.statSync(join(bundle, 'Contents/Resources/Studio.icns')).size > 0)
    assert(fs.readFileSync(join(bundle, 'Contents/Resources/Studio.sh'), 'utf8').includes(prefix))
    run(root, cli, 'launcher', 'uninstall')
    assert(!fs.existsSync(bundle))
  }
  run(root, join(prefix, 'bin/studio'), 'extension','disable','dashboard', '--home', join(temp, 'custom'))
  run(temp, 'npm', 'uninstall', '--prefix', prefix, '-g', '@yaocoreai/studio', '--ignore-scripts')
  assert(fs.existsSync(join(temp, 'custom/extensions.lock.json')))
  assert(!fs.existsSync(join(root, '.studio/plugins')))
})
// Use an actual CLI launch so implicit environment selection and startup order are covered.
async function launchWorkspace(root, env, ...flags) {
  const child = spawn(
    process.execPath,
    [resolve('packages/cli/index.mjs'), '-w', '.', '-p', '0', '--no-open', ...flags],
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
  const previousHome = process.env.HOME
  process.env.HOME = root
  t.after(() => { process.env.HOME = previousHome })
  const home = join(root, 'home'),
    manager = environment({ home })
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
  for (const label of ['plugin', 'guide']) {
    const type = 'plugin'
    const name = 'fixture-studio-' + label,
      id = 'demo-' + label,
      versions = {}
    for (const version of ['1.0.0', '1.1.0']) {
      const meta = {
        name,
        version,
        studio: { type, id, apiVersion: 1, title: 'Fixture',
          description: 'Release ' + version, skill: 'skill/SKILL.md' },
      }
      fs.writeFileSync(join(pkg, 'package.json'), JSON.stringify(meta))
      fs.mkdirSync(join(pkg, 'skill'), { recursive: true })
      fs.writeFileSync(join(pkg, 'skill/SKILL.md'), '# fixture ' + version)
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
  const explorer = join(root, 'explorer')
  fs.mkdirSync(explorer)
  for (const [scope, type] of [
    ['--local', 'plugin'],
    ['--global', 'guide'],
  ]) {
    execFileSync(
      process.execPath,
      [
        '--import', new URL('../fixtures/install-terminal.mjs',import.meta.url).href, resolve('packages/cli/index.mjs'),
        'extension',
        'install',
        join(root, 'fixture-studio-' + type + '-1.0.0.tgz'),
        scope,
      ],
      {
        cwd: explorer,
        env: { ...process.env, HOME: root, npm_config_fetch_retries: '0' },
        timeout: 20000,
      },
    )
  }
  for (const [base, type] of [
    [explorer, 'plugin'],
    [root, 'guide'],
  ]) {
    const installed = environment({ home: base === explorer ? projectHome(root, explorer) : join(root, '.studio') })
      .inspect()
      .filter((r) => r.active)
    assert(installed.some((r) => r.id === 'layout'))
    assert.deepEqual(
      installed.filter((r) => r.id.startsWith('demo-')).map((r) => r.type),
      ['plugin'],
    )
  }
  const local = environment({ home: projectHome(root, explorer) })
  const globalEnv = environment({ home: join(root, '.studio') })
  const doctor = (...flags) =>
    execFileSync(process.execPath, [resolve('packages/cli/index.mjs'), 'doctor', ...flags], {
      cwd: explorer,
      encoding: 'utf8',
      env: { ...process.env, HOME: root },
    })
  const detected = doctor()
  assert.match(detected, /demo-plugin/)
  assert.match(detected, /demo-guide/)
  assert.throws(() => doctor('--local'), /extension management/)
  assert.doesNotMatch(doctor('--global'), /demo-plugin/)
  const combined = directoryExtensions(local, globalEnv)
  const merged = combined.inspect()
  assert(merged.some((r) => r.id === 'demo-plugin' && r.active && !r.global))
  assert(merged.some((r) => r.id === 'demo-guide' && r.active && r.global))
  assert.equal(merged.filter((r) => r.id === 'canvas').length, 1)
  assert(merged.every(r => r.type === 'plugin'))
  local.toggle('plugin', 'canvas', false)
  assert(!combined.inspect().find((r) => r.id === 'canvas').active)
  assert(globalEnv.inspect().find((r) => r.id === 'canvas').active)
  const before = combined.load()
  globalEnv.toggle('plugin', 'demo-guide', false)
  assert.notDeepEqual(combined.load(), before)
  assert(!combined.inspect().find((r) => r.id === 'demo-guide').active)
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
    promisify(execFile)(process.execPath, ['--import', new URL('../fixtures/install-terminal.mjs',import.meta.url).href, resolve('packages/cli/index.mjs'), ...args], {
      cwd,
      env: isolated,
      timeout: 30000,
    })
  const secondGuide = join(second, 'AGENTS.md')
  const secondIndex = () => fs.readFileSync(secondGuide, 'utf8')
  const prefix = 'Custom rules  \r\n<!-- studio:begin -->\r\n'
  const suffix = '<!-- studio:end -->\r\nKeep this too.'
  await cli(explorer, 'extension', 'enable', 'demo-guide', '--global')
  for (const cwd of [explorer, second]) {
    fs.writeFileSync(join(cwd, 'AGENTS.md'), prefix + suffix)
    await launchWorkspace(cwd, isolated)
  }
  const initial = secondIndex()
  assert.match(initial, /studio extension resolve/)
  const selection = join(second, '.studio', 'skills.json')
  assert(!fs.existsSync(selection))
  await cli(explorer, 'extension', 'update', 'demo-guide', '--global')
  assert.equal(fs.readFileSync(join(explorer, 'AGENTS.md'), 'utf8'), initial)
  assert.equal(secondIndex(), initial)
  for (const mode of ['--readonly', '--dry-run']) {
    await launchWorkspace(second, isolated, mode)
    assert.equal(secondIndex(), initial)
  }
  await launchWorkspace(second, isolated)
  assert.equal(secondIndex(), initial)
  const updated = fs.statSync(secondGuide)
  await launchWorkspace(second, isolated)
  assert.equal(fs.statSync(secondGuide).ino, updated.ino)
  assert.equal(fs.statSync(secondGuide).mtimeMs, updated.mtimeMs)
  await cli(explorer, 'extension', 'disable', 'demo-guide', '--global')
  await launchWorkspace(second, isolated)
  assert.equal(secondIndex(), initial)
  await cli(explorer, 'extension', 'enable', 'demo-guide', '--global')
  await launchWorkspace(second, isolated)
  assert.equal(secondIndex(),initial)
  await cli(explorer, 'extension', 'uninstall', 'demo-guide', '--global')
  assert.equal(secondIndex(),initial)
  await launchWorkspace(second, isolated)
  assert.equal(secondIndex(), initial)
  assert(!fs.existsSync(selection))
  assert(!fs.existsSync(join(second, '.studio', 'extensions.lock.json')))
  await launchWorkspace(project, isolated)
  for (const type of ['plugin']) {
    const id = 'demo-' + type
    const run = async (...args) =>
      promisify(execFile)(
        process.execPath,
        ['--import', new URL('../fixtures/install-terminal.mjs',import.meta.url).href, resolve('packages/cli/index.mjs'), 'extension', ...args, '--home', home, '-w', project],
        {
          timeout: 30000,
          env: { ...process.env, HOME:root, npm_config_fetch_retries: '0' },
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
      assert.throws(()=>inherited.toggle(type,id,true),/local terminal/)
      execFileSync(process.execPath,['--import',new URL('../fixtures/install-terminal.mjs',import.meta.url).href,'--input-type=module','-e',`
        import {environment} from './packages/services/environment.mjs'
        await environment(${JSON.stringify({home,inherited:true,root:project,trustDir:join(root,'receipts')})}).manage('${type}','enable','${id}')
      `],{env:{...process.env,HOME:root},stdio:'pipe'})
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
    {
      assert.match((await cli(project,'extension','skill',id,'--home',home)).stdout, /1.0.0/)
      assert.match(index(), /studio extension resolve/)
      await run('update', id, '--dry-run')
      assert.match(index(), /studio extension resolve/)
      await run('update', id)
      assert.match(index(), /studio extension resolve/)
      assert.doesNotMatch(index(), /Release 1\.0\.0|# fixture|skill active/)
      await run('rollback', id)
      assert.match(index(), /studio extension resolve/)
    }
    await run('disable', id)
    await assert.rejects(cli(project,'extension','skill',id,'--home',home))
    await run('update', id)
    assert.equal(row().version, '1.1.0')
    assert(!row().active)
    await run('rollback', id)
    assert.equal(row().version, '1.0.0')
    await run('enable', id)
    assert.match(index(), /studio extension resolve/)
    assert(row().active)
    const file = join(row().path, 'skill/SKILL.md')
    const before = fs.readFileSync(file)
    fs.writeFileSync(file, 'user change')
    await assert.rejects(run('uninstall', id))
    assert.equal(fs.readFileSync(file, 'utf8'), 'user change')
    fs.writeFileSync(file, before)
    await run('uninstall', id)
    assert(fs.existsSync(file))
    assert(!row().active)
      assert.equal(
        index(),
        initial.replace('Custom rules  ', 'user prefix').replace('Keep this too.', 'user suffix'),
      )
  }
})

test('Development defaults to the selected explorer root', (t) => {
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
  assert.deepEqual(run(), ['Folder ' + cwd, 'Studio environment ' + projectHome(temp, cwd)])
  assert(!fs.existsSync(join(cwd, 'studio-debug')))
  const other = join(cwd, 'demo')
  fs.mkdirSync(other)
  for (const args of [['-w', 'demo'], ['--cwd=demo']])
    assert.deepEqual(run(...args), [
      'Folder ' + other,
      'Studio environment ' + projectHome(temp, other),
    ])
})

test('Project environment supplements global extensions only with a managed lock', t => {
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-optional-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const cwd = join(home, 'project')
  const local = join(cwd, '.studio')
  const globalHome = join(home, '.studio')
  fs.mkdirSync(cwd)
  const cli = (...args) => execFileSync(process.execPath, [resolve('packages/cli/index.mjs'), ...args], {
    cwd, env: { ...process.env, HOME: home, LANG: 'en_US.UTF-8' }, encoding: 'utf8', stdio: 'pipe',
  })
  const current = () => cli('doctor').split('\n')[1]
  assert.equal(current(), 'Studio environment ' + globalHome)
  assert(!fs.existsSync(local))
  fs.mkdirSync(local)
  assert.equal(current(), 'Studio environment ' + globalHome)
  fs.writeFileSync(join(local, 'keep'), 'unchanged')
  assert.equal(current(), 'Studio environment ' + globalHome)
  assert.throws(() => cli('.', '--local'), /extension management/)
  assert.deepEqual(fs.readdirSync(local), ['keep'])
  assert.equal(fs.readFileSync(join(local, 'keep'), 'utf8'), 'unchanged')
  const managed = projectHome(home,cwd)
  fs.mkdirSync(managed,{recursive:true})
  const lock = join(managed, 'extensions.lock.json')
  fs.symlinkSync(join(home, 'missing'), lock)
  assert.throws(current, /Linked configuration/)
  fs.unlinkSync(lock)
  fs.writeFileSync(lock, '{}')
  assert.throws(current, /Invalid environment manifest/)
  fs.writeFileSync(lock, JSON.stringify({ format: 1, entries: {} }))
  assert.equal(current(), 'Studio environment ' + managed)
  assert.deepEqual(fs.readdirSync(local), ['keep'])
})

test('Unified CLI loads defaults directly and limits project changes to explicit management', t => {
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-commands-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const cwd = join(home, 'project')
  fs.mkdirSync(cwd)
  const cli = (...args) => execFileSync(process.execPath, [resolve('packages/cli/index.mjs'), ...args], {
    cwd, env: { ...process.env, HOME: home, LANG: 'en_US.UTF-8' }, encoding: 'utf8', stdio: 'pipe',
  })
  const run = (...args) => cli('extension', ...args)
  assert.equal(JSON.parse(run('list','--json')).length, defaultPreset.length)
  assert.deepEqual(JSON.parse(run('list','--local','--json')), [])
  assert(!fs.existsSync(join(home,'.studio')))
  assert(!fs.existsSync(join(cwd,'.studio')))
  run('disable','dashboard','--local')
  run('disable','files')
  assert(!JSON.parse(run('info','dashboard','--json')).active)
  assert(JSON.parse(run('info','dashboard','--global','--json')).active)
  assert(!JSON.parse(run('info','files','--json')).active)
  assert.deepEqual(JSON.parse(run('list','--local','--json')).map(r => r.id), ['dashboard'])
  assert(!fs.existsSync(join(cwd,'.studio')))
  for (const dir of [projectHome(home,cwd),join(home,'.studio')]) {
    assert(!fs.existsSync(join(dir,'plugins')))
    assert.deepEqual(JSON.parse(fs.readFileSync(join(dir,'extensions.lock.json'))).entries,{})
  }
  assert.match(cli('docs','interfaces','layout'), /layout/)
  for (const command of ['sync','rollback','plugin','toolkit','init','dev','rotate'])
    assert.throws(() => cli(command))
  assert.throws(() => cli('update','--check'))
  assert.throws(() => cli('update','--global'))
  assert.throws(() => cli('open','--start','test.md'))
  assert.throws(() => run('run','unknown','rotate'))
  assert(!fs.existsSync(join(cwd,'AGENTS.md')))
})
