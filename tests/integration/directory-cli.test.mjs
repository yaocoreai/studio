import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import {packageSpec} from '../../packages/cli/packages.mjs'
test('Package source syntax',()=>{assert.equal(packageSpec('@author/tool@2'),'@author/tool@2');assert.equal(packageSpec('author/tool#v2'),'github:author/tool#v2');assert.equal(packageSpec('https://github.com/author/tool.git','github'),'github:author/tool');assert.throws(()=>packageSpec('author/tool','npm'))})
import { source, script } from '../../packages/cli/workspace.mjs'

test('Directory CLI installs pinned sources, restores, masks global commands and never runs untrusted code', (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'directory-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const cwd = join(root, 'project')
  const lib = join(root, 'package')
  for (const path of [cwd, lib]) fs.mkdirSync(path)
  const put = (path, json) => fs.writeFileSync(join(path, 'package.json'), JSON.stringify(json))
  const get = () => JSON.parse(fs.readFileSync(join(cwd, 'package.json')))
  put(cwd, { name: 'example', scripts: { dev: 'touch ran' } })
  put(lib, {
    name: 'sample',
    version: '1.0.0',
    studio: {
      type: 'plugin',
      id: 'sample',
      apiVersion: 1,
      cli: { executable: 'touch', commands: [{ id: 'go', args: ['ran'] }] },
    },
  })
  const run = (...args) =>
    spawnSync(process.execPath, [resolve('packages/cli/index.mjs'), ...args], {
      cwd,
      env: { ...process.env, HOME: root, PATH: root + ':' + process.env.PATH },
      encoding: 'utf8',
    })
  const ok = (...args) => {
    const r = run(...args)
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout)
  }
  ok('install', lib, '-g')
  assert(!ok('list', '--local').some((p) => p.id === 'sample'))
  assert.notEqual(run('--local', 'link', lib, '-g').status, 0)
  const child = join(cwd, 'child')
  fs.mkdirSync(child)
  const nested = (...args) =>
    spawnSync(process.execPath, [resolve('packages/cli/index.mjs'), ...args], {
      cwd: child,
      env: { ...process.env, HOME: root },
      encoding: 'utf8',
    })
  assert.match(nested('run', 'dev').stderr, /Unknown script/)
  assert.equal(nested('link', lib).status, 0)
  assert.equal(get().studio, undefined)
  assert.equal(
    JSON.parse(fs.readFileSync(join(child, 'package.json'))).studio.plugins[0],
    '../../package',
  )
  ok('link', lib)
  assert.equal(get().studio.plugins[0], '../package')
  assert.equal(ok('sample', '--help').plugin, 'sample')
  assert.match(run('sample', 'go').stderr, /trust/i)
  assert.match(run('run', 'dev').stderr, /trust/i)
  assert(!fs.existsSync(join(cwd, 'ran')))
  ok('disable', 'sample')
  assert.match(run('sample', '--help').stderr, /Disabled plugin sample/)
  ok('enable', 'sample')
  ok('uninstall', 'sample')
  ok('link',lib)
  const compact = JSON.stringify(get())
  fs.writeFileSync(join(cwd, 'package.json'), compact)
  ok('install')
  assert.equal(fs.readFileSync(join(cwd, 'package.json'), 'utf8'), compact)
  assert.notEqual(run('update', '--plugins', '--dry-run').status, 0)
  ok('update', '--plugins')
  assert.equal(ok('info', 'sample').version, '1.0.0')
  assert(!fs.existsSync(join(cwd, '.studio')))
  assert.deepEqual(get().scripts, { dev: 'touch ran' })
  put(cwd, { studio: { config: { proxy: { routes: { docs: 'http://127.0.0.1:4173' } } } } })
  fs.mkdirSync(join(cwd, 'reports'))
  fs.writeFileSync(join(cwd, 'reports/index.html'), 'ok')
  assert.deepEqual(source(cwd), [], 'Plugin settings alone do not create a project CLI')
  assert.deepEqual(script(getWithScript(), 'dev', ['--flag']).args, ['run', 'dev', '--', '--flag'])
  function getWithScript() {
    return { scripts: { dev: 'echo' } }
  }
})

test('Real npm restores a pinned plugin from an isolated registry without running scripts', async (t) => {
  const { createServer } = await import('node:http')
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const { createHash } = await import('node:crypto')
  const { once } = await import('node:events')
  const { c } = await import('tar')
  const home = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'registry-')))
  const cwd = join(home, 'work')
  const lib = join(home, 'package')
  const archive = join(home, 'fixture.tgz')
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  for (const path of [cwd, lib]) fs.mkdirSync(path)
  const pkg = {
    name: 'studio-fixture',
    version: '1.0.1',
    studio: { id: 'fixture', type: 'plugin', apiVersion: 1 },
    scripts: { prepack: 'exit 19', install: 'exit 19' },
  }
  fs.writeFileSync(join(lib, 'package.json'), JSON.stringify(pkg))
  await c({ cwd: home, file: archive, gzip: true }, ['package'])
  const bytes = fs.readFileSync(archive)
  let registry
  const server = createServer((req, res) => {
    if(req.url.startsWith('/-/v1/search?')){
      const text=new URL(req.url,registry).searchParams.get('text')
      const objects=text.includes('fixture')&&text.includes('studio-plugin')?[{package:{name:pkg.name,version:pkg.version,maintainers:[],keywords:["studio-plugin"]}}]:[]
      res.setHeader('content-type','application/json')
      return res.end(JSON.stringify({objects,total:objects.length,time:'2026-01-01T00:00:00.000Z'}))
    }
    if (req.url === '/fixture.tgz') return res.end(bytes)
    if (req.url !== '/studio-fixture') return res.writeHead(404).end()
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({
        name: pkg.name,
        'dist-tags': { latest: pkg.version },
        versions: {
          [pkg.version]: {
            ...pkg,
            dist: {
              tarball: registry + '/fixture.tgz',
              integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64'),
            },
          },
        },
      }),
    )
  }).listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  registry = 'http://127.0.0.1:' + server.address().port
  const run = (...args) =>
    promisify(execFile)(process.execPath, [resolve('packages/cli/index.mjs'), ...args], {
      cwd,
      env: {
        HOME: home,
        PATH: process.env.PATH,
        TMPDIR: home,
        npm_config_registry: registry,
        npm_config_fetch_retries: '0',
        npm_config_update_notifier: 'false',
      },
      timeout: 20000,
    })
  const search=await run('plugin','search','fixture','--registry',registry)
  assert.equal(JSON.parse(search.stdout)[0].name,pkg.name)
  await run('install', pkg.name,'--source','npm','--registry',registry)
  assert.equal(
    JSON.parse(fs.readFileSync(join(cwd, 'package.json'))).studio.plugins[0],
    'studio-fixture',
  )
  assert.equal(JSON.parse((await run('info', 'fixture')).stdout).version, pkg.version)
  const bad=join(home,'invalid')
  fs.mkdirSync(bad)
  fs.writeFileSync(join(bad,'package.json'),JSON.stringify({name:'invalid-studio-test',version:'1.0.0'}))
  const manifests=()=>['package.json','package-lock.json'].map(name=>fs.readFileSync(join(cwd,name),'utf8'))
  const before=manifests()
  await assert.rejects(run('i','file:'+bad),/Invalid, duplicate or reserved plugin/)
  assert.deepEqual(manifests(),before)
  server.close()
  await run('install')
  assert(fs.existsSync(join(cwd,'node_modules/studio-fixture/package.json')))
  assert.equal(JSON.parse(fs.readFileSync(join(cwd,'package-lock.json'))).packages['node_modules/studio-fixture'].version,pkg.version)
  await run('rm',pkg.name)
  assert(!fs.existsSync(join(cwd,'node_modules/studio-fixture')))
})

test('Opening a running folder reuses compiled packages and frees them on shutdown', async (t) => {
  const { main } = await import('../../packages/cli/main.mjs')
  const { once } = await import('node:events')
  const home = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'reuse-')))
  const previous = process.env.HOME
  process.env.HOME = home
  const root = join(home, 'work')
  const plugin = join(root, 'specs')
  fs.mkdirSync(plugin, { recursive: true })
  fs.writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({ private: true, studio: { plugins: ['./specs'] } }),
  )
  fs.writeFileSync(
    join(plugin, 'package.json'),
    JSON.stringify({
      name: 'specs',
      version: '1.0.0',
      studio: { id: 'specs', type: 'plugin', apiVersion: 1 },
    }),
  )
  let app
  t.after(() => {
    if (app?.server.listening) {
      app.server.close()
      app.server.closeAllConnections()
    }
    process.env.HOME = previous
    fs.rmSync(home, { recursive: true, force: true })
  })
  app = await main([root, '-p', '0', '--no-open'])
  const compiled = join(home, '.studio/cache/compiled')
  const builds = fs.readdirSync(compiled)
  assert.equal(builds.length, 1)
  const second = await main([root, '-p', String(app.server.address().port), '--no-open'])
  assert(second.live)
  assert.deepEqual(fs.readdirSync(compiled), builds)
  const closed = once(app.server, 'close')
  app.server.close()
  app.server.closeAllConnections()
  await closed
  assert.deepEqual(fs.readdirSync(compiled), [])
})
