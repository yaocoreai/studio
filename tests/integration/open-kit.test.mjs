import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { resolveResource, filePath, fileUri } from '../../packages/contracts/resources.mjs'
import { valid } from '../../packages/contracts/index.mjs'
import { publicAPI } from '../../packages/services/public-api.mjs'
import { extensionServices } from '../../packages/services/extensions.mjs'
import { filesystem } from '../../packages/services/files.mjs'
import { pool } from '../../packages/extension-host/index.mjs'

function setup(t) {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'kit-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const cli = resolve('packages/cli/index.mjs')
  const run = (...args) =>
    execFileSync(
      process.execPath,
      ['--import', new URL('../fixtures/install-terminal.mjs', import.meta.url).href, cli, ...args],
      {
        cwd: root,
        env: { ...process.env, HOME: root },
        encoding: 'utf8',
        stdio: 'pipe',
      },
    )
  return { run, root }
}
test('Public CLI builds static extensions without a UI or node_modules, validates links and rejects tampering', (t) => {
  const { run, root } = setup(t)
  run('extension', 'create', 'atlas', '--standalone')
  const dir = join(root, 'atlas')
  const meta = JSON.parse(fs.readFileSync(join(dir, 'plugin.json')))
  assert(!meta.permissions && !meta.host && !meta.viewBundle)
  fs.mkdirSync(join(dir, 'skill'))
  fs.writeFileSync(join(dir, 'skill/SKILL.md'), '[Theme](./theme.md)')
  meta.skill = 'skill/SKILL.md'
  const save = () => fs.writeFileSync(join(dir, 'plugin.json'), JSON.stringify(meta))
  save()
  assert.throws(() => run('extension', 'build', 'atlas'), /skill link/)
  meta.resources = ['skill/theme.md']
  fs.writeFileSync(join(dir, 'skill/theme.md'), 'Theme')
  save()
  run('extension', 'build', 'atlas')
  run('extension', 'verify', 'atlas')
  run('extension', 'pack', 'atlas')
  assert(fs.existsSync(join(root, 'atlas-1.0.0.tgz')))
  fs.mkdirSync(join(root, 'project'))
  const project = (...args) => run(...args, '-w', 'project')
  project('extension', 'install', './atlas-1.0.0.tgz', '--global', '--yes')
  assert(!fs.existsSync(join(root,'project/AGENTS.md')))
  assert.equal(project('extension', 'skill', 'atlas'), '[Theme](./theme.md)')
  assert(!fs.existsSync(join(root, 'project/.studio/skills.json')))
  assert.equal(project('extension', 'skill', 'atlas/theme.md'), 'Theme')
  assert.throws(() => project('extension', 'skill', 'atlas/../theme.md'))
  project('extension', 'disable', 'atlas', '--global')
  assert.throws(() => project('extension', 'skill', 'atlas/theme.md'))
  fs.writeFileSync(
    join(root, 'distribution.json'),
    JSON.stringify({
      extensions: ['atlas'],
      product: { id: 'org.atlas', name: 'Atlas', version: '1' },
    }),
  )
  const keys = generateKeyPairSync('ed25519')
  fs.writeFileSync(
    join(root, 'private.pem'),
    keys.privateKey.export({ type: 'pkcs8', format: 'pem' }),
  )
  fs.writeFileSync(join(root, 'public.pem'), keys.publicKey.export({ type: 'spki', format: 'pem' }))
  run('distribution', 'build', 'distribution.json', '--sign-key', 'private.pem')
  const verify = () => run('distribution', 'verify', 'release', '--public-key', 'public.pem', '--json')
  assert.equal(JSON.parse(verify()).signed, true)
  if (process.platform === 'darwin') {
    run('distribution', 'app', 'release', '--public-key', 'public.pem', '--output', 'Atlas.app')
    execFileSync('/usr/bin/codesign', ['--verify', '--strict', join(root, 'Atlas.app')])
    assert.deepEqual(
      fs.readFileSync(join(root, 'Atlas.app/Contents/Resources/publisher.pem')),
      fs.readFileSync(join(root, 'public.pem')),
    )
  }
  const install = (source) =>
    JSON.parse(
      run('distribution', 'install', source, '--output', 'app', '--public-key', 'public.pem', '--json'),
    )
  const rollback = () =>
    JSON.parse(run('distribution', 'rollback', 'app', '--public-key', 'public.pem', '--json'))
  const current = () =>
    JSON.parse(run('distribution', 'verify', 'app', '--public-key', 'public.pem', '--json')).product.version
  const first = install('release')
  assert.equal(install('release').id, first.id)
  assert.throws(rollback, /No installed revision/)
  fs.writeFileSync(
    join(root, 'distribution.json'),
    JSON.stringify({
      extensions: ['atlas'],
      product: { id: 'org.atlas', name: 'Atlas', version: '2' },
    }),
  )
  run('distribution', 'build', 'distribution.json', '--sign-key', 'private.pem', '--output', 'next')
  fs.mkdirSync(join(root, 'app', '.studio-install-interrupted'))
  const second = install('next')
  assert.equal(current(), '2')
  fs.appendFileSync(join(second.source, 'services.d.ts'), 'tamper')
  assert.throws(current, /Types changed/)
  assert.equal(rollback().id, first.id)
  assert.equal(current(), '1')
  assert.throws(rollback, /Types changed/)
  assert.equal(current(), '1')
  const extra = join(root, 'release/extensions/rogue')
  fs.mkdirSync(extra)
  assert.throws(verify, /Undeclared extension/)
  fs.rmdirSync(extra)
  fs.writeFileSync(join(root, 'release/extra.js'), '')
  assert.throws(verify, /Unexpected release entry/)
  fs.unlinkSync(join(root, 'release/extra.js'))
  fs.appendFileSync(join(root, 'release/extensions/atlas/skill/theme.md'), 'changed')
  assert.throws(verify, /Artifact changed/)
  fs.appendFileSync(join(root, 'release/release.json'), ' ')
  assert.throws(verify, /Invalid release signature/)
  assert.throws(() => install('release'), /Invalid release signature/)
  assert.equal(current(), '1')
})
test('Raw resource routing preserves address and never mixes provider operations', () => {
  assert.equal(filePath(fileUri('/folder/a %#?.txt')), '/folder/a %#?.txt')
  const uri = 'studio://site/a//%2F\u4e2d?a=1&a=2#x'
  const make = (id, resourceOperation) => ({
    id,
    active: true,
    provides: [{ protocol: 'site', resourceOperation }],
  })
  const plugins = [make('a', 'list'), make('b', 'read')]
  assert.throws(() => resolveResource(plugins, uri, 'list'), /AMBIGUOUS/)
  assert.equal(resolveResource(plugins, uri, 'list', { site: 'a' }).uri, uri)
  assert.throws(() => resolveResource(plugins, uri, 'read', { site: 'a' }), /UNSUPPORTED/)
  assert.throws(() => resolveResource(plugins, uri, 'read', { site: 'gone' }), /INACTIVE/)
  assert.equal(filePath('studio://file/abc/test%23.md#L25-L48'), '/abc/test#.md')
  for (const fragment of ['L0','L8-L1','L2#L3','L4-L0','L9007199254740992','bad'])
    assert.throws(()=>filePath('studio://file/report.md#'+fragment))
  assert.equal(filePath('studio://file/abc/%23%20%E5%AD%97'), '/abc/# \u5b57')
  for (const suffix of ['%2F', '%00', '..', '%2e%2e', 'a?b'])
    assert.throws(() => filePath('studio://file/' + suffix))
})
test('Contract calls retain original caller, version, permission and read-only checks', async () => {
  const id = { contract: 'sample.lookup', version: 1 }
  const caller = {
    id: 'client',
    active: true,
    consumes: [id],
    permissions: ['write'],
  }
  const provider = {
    id: 'vendor',
    active: true,
    provides: [
      {
        id: 'lookup',
        command: 'query',
        implements: id.contract,
        permissions: ['write'],
        effect: 'write',
      },
    ],
  }
  const plugins = [caller, provider]
  const make = (readonly) =>
    publicAPI({ snapshot: () => ({ plugins }), readonly, verify: () => {} })
  const host = extensionServices(
    () => plugins,
    async (p, r) => r.command,
  )
  assert.equal(await make(false).call(caller, { id }, host), 'query')
  assert.throws(() => make(true).resolve(caller, { id }), /READ_ONLY/)
  caller.consumes = []
  assert.throws(() => make(false).resolve(caller, { id }), /DENIED/)
  assert.throws(() =>
    valid(
      {
        id: 'test',
        version: '1.0.0',
        apiVersion: 1,
        type: 'plugin',
        consumes: [{ contract: 'foo' }],
      },
      'plugin',
    ),
  )
})
test('A single file sets the initial view without restricting explicit file operations', (t) => {
  const { root } = setup(t)
  fs.writeFileSync(join(root, 'a.txt'), 'one')
  fs.writeFileSync(join(root, 'b.txt'), 'two')
  const options = { root, home: join(root, 'env'), detached: true }
  const files = filesystem({ ...options, singleFile: 'a.txt' })
  assert.deepEqual(
    files.list().map((i) => i.name),
    ['a.txt'],
  )
  assert.equal(files.read(join(root,'b.txt')).text, 'two')
  assert.equal(files.list(root).some(x=>x.name==='b.txt'),true)
  files.save({
    path: 'a.txt',
    revision: files.read('a.txt').revision,
    text: 'new',
  })
  assert.equal(files.read('a.txt').text, 'new')
  assert.deepEqual(filesystem({ ...options, root: '' }).list(), [])
})
test('Isolated worker serializes resolved values, not Promise objects', async (t) => {
  const hosts = pool()
  t.after(() => hosts.close())
  assert.equal(
    await hosts.run('demo', 'async function execute(r){return await Promise.resolve(r.n)}', {
      n: 42,
    }),
    42,
  )
})

test('No implicit directory, file sessions and authenticated CLI/MCP access', async (t) => {
  const { root } = setup(t)
  const { spawn, execFile } = await import('node:child_process')
  const { once } = await import('node:events')
  const { createInterface } = await import('node:readline')
  const cli = resolve('packages/cli/index.mjs')
  const cwd = join(root, 'folder')
  fs.mkdirSync(cwd)
  fs.writeFileSync(join(cwd, 'note.txt'), 'draft')
  const options = { cwd, env: { ...process.env, HOME: root }, timeout: 20000 }
  let port
  async function start(...args) {
    const child = spawn(process.execPath, [cli, ...args, '-p', '0', '--no-open'], {
      ...options,
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const exited = once(child, 'exit')
    t.after(async () => {
      child.kill()
      await exited
    })
    for await (const line of createInterface({ input: child.stdout })) {
      if (!line.startsWith('http://')) continue
      port = new URL(line).port
      const token = (await (await fetch(line)).text()).match(/name="studio" content="([^"]+)"/)[1]
      const response = await fetch(line + '/api', {
        method: 'POST',
        headers: { origin: line, 'x-studio': token },
        body: JSON.stringify({ op: 'bootstrap', args: {} }),
      })
      return (await response.json()).value
    }
    assert.fail('No server')
  }
  const run = (args, input = '') =>
    new Promise((resolve, reject) => {
      const child = execFile(process.execPath, [cli, ...args], options, (error, stdout) =>
        error ? reject(error) : resolve(stdout),
      )
      child.stdin.end(input)
    })
  assert.equal((await start()).root, '')
  assert.equal((await start('note.txt')).initialResource.path, join(cwd,'note.txt'))
  const detachedPort = port
  const identity = async () =>
    (await (await fetch('http://127.0.0.1:' + port + '/instance')).json()).instance
  const noteSession = await identity()
  fs.writeFileSync(join(cwd, 'other.txt'), 'other')
  assert.equal((await start('other.txt')).initialResource.path, join(cwd,'other.txt'))
  assert.notEqual(await identity(), noteSession)
  assert.equal((await start('.')).root, cwd)
  assert.notEqual(await identity(), noteSession)
  const uri = 'studio://file' + cwd + '/note.txt'
  assert.equal(JSON.parse(await run(['file', 'read', uri, '-p', detachedPort, '--json'])).text, 'draft')
  assert.ok(await run(['file', 'list', 'studio://file' + cwd, '-p', detachedPort]))
  const read = JSON.parse(await run(['file', 'read', uri, '--json']))
  assert.equal(read.text, 'draft')
  await run(['file', 'write', uri, '--revision', read.revision], 'changed')
  assert.equal(fs.readFileSync(join(cwd, 'note.txt'), 'utf8'), 'changed')
  await assert.rejects(run(['file', 'write', uri, '--revision', read.revision], 'stale'))
  await assert.rejects(run(['file', 'read', 'studio://file' + root + '/outside']))
  const partial=uri+'#L1C2-L1C5'
  const selected=JSON.parse(await run(['file','read',partial,'--json']))
  assert.equal(selected.text,'han')
  const lines = [
    { method: 'initialize' },
    { method: 'tools/list' },
    {
      method: 'tools/call',
      params: { name: 'studio.call', arguments: { uri, operation: 'read' } },
    },
    {method:'tools/call',params:{name:'studio.call',arguments:{uri:partial,operation:'write',payload:{revision:selected.revision,text:'X'}}}},
    {method:'tools/call',params:{name:'studio.call',arguments:{uri:uri+'#L1C2-L1C3',operation:'read'}}},
  ]
  const results = (
    await run(
      ['mcp'],
      lines.map((message, id) => JSON.stringify({ jsonrpc: '2.0', id, ...message })).join('\n') +
        '\n',
    )
  )
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s).result)
  assert.equal(results[1].tools.length, 3)
  assert.equal(JSON.parse(results[2].content[0].text).text, 'changed')
  const saved=JSON.parse(results[3].content[0].text)
  assert.equal(saved.uri,uri+'#L1C2-L1C3')
  assert.equal(JSON.parse(results[4].content[0].text).text,'X')
  await run(['file','write',saved.uri,'--revision',saved.revision],'han')
  assert.equal(fs.readFileSync(join(cwd,'note.txt'),'utf8'),'changed')
})

test('Appearance packs accept bounded tokens, local fonts and path data only', () => {
  const manifest = {
    id: 'skin',
    version: '1.0.0',
    apiVersion: 1,
    type: 'plugin',
    resources: ['assets/test.woff2'],
  }
  const check = (row) =>
    valid({ ...manifest, contributes: { slots: [{ id: 'base', ...row }] } }, 'plugin')
  check({ slot: 'ui.themes', light: { primary: '201 90% 30%' } })
  check({ slot: 'ui.fonts', role: 'sans', file: 'assets/test.woff2' })
  check({ slot: 'ui.icons', paths: { folder: 'M1 1L10 2Z' } })
  assert.throws(() =>
    check({
      slot: 'ui.themes',
      dark: { primary: 'url(https://example.invalid)' },
    }),
  )
  assert.throws(() => check({ slot: 'ui.fonts', role: 'sans', file: '../test.woff2' }))
  assert.throws(() => check({ slot: 'ui.icons', paths: { folder: '<svg/>' } }))
})

test('Exposed resource operations keep the original URI and enforce channel boundaries', async () => {
  const { resourceBridge } = await import('../../packages/services/resource-bridge.mjs')
  const uri = 'studio://vendor/item//%20?x=1&x=2#end'
  const provider = {
    id: 'vendor',
    active: true,
    provides: [
      {
        id: 'info',
        command: 'info',
        resourceOperation: 'stat',
        expose: ['cli'],
        input: { type: 'object', properties: { uri: { type: 'string' } } },
        output: { type: 'string' },
      },
    ],
  }
  const snapshot = () => [provider]
  const services = extensionServices(snapshot, async (_, request) => request.payload.uri)
  const dispatch = resourceBridge({ snapshot, services })
  assert.equal(await dispatch({ channel: 'cli', operation: 'stat', uri }), uri)
  await assert.rejects(dispatch({ channel: 'mcp', operation: 'stat', uri }), /DENIED/)
  await assert.rejects(dispatch({ channel: 'cli', id: 'vendor.info', payload: { uri } }), /DENIED/)
  provider.active = false
  await assert.rejects(dispatch({ channel: 'cli', operation: 'stat', uri }), /INACTIVE/)
})

test('Hosted projects use an authenticated resource binding and preserve escaped directories', async (t) => {
  const { root } = setup(t)
  const { resourceBridge, treePage } = await import('../../packages/services/resource-bridge.mjs')
  const { identifyProject } = await import('../../packages/services/project-types.mjs')
  const files = filesystem({ root, home: join(root, '.studio') })
  const name = 'Store #1.sitenera'
  fs.mkdirSync(join(root, name))
  const caller = {
    id: 'navigation',
    active: true,
    permissions: ['read'],
    services: ['resource'],
  }
  const provider = {
    id: 'sitenera',
    active: true,
    contributions: [
      {
        slot: 'project.types',
        id: 'site',
        match: { dir: true, extensions: ['.sitenera'] },
        tree: true,
      },
    ],
    provides: [
      {
        id: 'children',
        command: 'children',
        resourceOperation: 'list',
        input: { type: 'object' },
        output: { type: 'object' },
      },
    ],
  }
  const snapshot = () => [caller, provider]
  const item = identifyProject(
    snapshot(),
    files,
    files.list().find((i) => i.name === name),
  )
  assert.equal(item.hostedTree, true)
  const projectAt = (path) => (path === name ? item : {})
  const services = {
    call: async (_, id, payload) => {
      assert.equal(id, 'sitenera.children')
      assert.equal(payload.uri, 'studio://sitenera'+root+'/Store%20%231.sitenera')
      return {
        items: [
          {
            id: 'entry',
            label: 'Pages',
            uri: 'studio://catalog/pages',
            expandable: true,
            privateField: 1,
          },
        ],
      }
    },
  }
  const bridge = resourceBridge({ snapshot, services, files, root, projectAt })
  const request = { operation: 'list', project: name, channel: 'view' }
  const page = await bridge(request, caller)
  assert.equal(page.items[0].uri, 'studio://catalog/pages')
  assert.equal(page.items[0].privateField, undefined)
  await assert.rejects(bridge(request, { ...caller }), /DENIED/)
  await assert.rejects(bridge({ ...request, project: 'other' }, caller), /NOT_FOUND/)
  await assert.rejects(bridge({ ...request, channel: 'cli' }), /DENIED/)
  assert.throws(() => treePage({ items: [page.items[0], page.items[0]] }), /INVALID_OUTPUT/)
  provider.active = false
  await assert.rejects(bridge(request, caller), /INACTIVE/)
})

test('Worker service replies and holds belong to the correct execution', async (t) => {
  const hosts = pool()
  t.after(() => hosts.close())
  const code = `
    let release
    async function execute(req,ctx){
      if(req.hold){release=ctx.keepAlive("preview");return 'held'}
      if(req.done){release();release();return 'released'}
      return await Promise.all([ctx.services.call('vendor.query',{key:req.key}),ctx.services.call('vendor.query',{key:req.key+1})])
    }
  `
  const invoke = async ({ payload }) => payload.key
  const run = (req) => hosts.run('owner', code, req, true, invoke)
  assert.deepEqual(await Promise.all([run({ key: 1 }), run({ key: 5 })]), [
    [1, 2],
    [5, 6],
  ])
  assert.equal(await run({ hold: true }), 'held')
  assert.equal(hosts.children.get('owner').held, true)
  await run({ done: true })
  assert.equal(hosts.children.get('owner').held, false)
  await assert.rejects(hosts.run('other', code, { key: 1 }), /failed/)
})

test('Dev rebuild replaces a live backend, rejects malformed code and revokes the old generation', async (t) => {
  const { root, run } = setup(t)
  const { spawn } = await import('node:child_process')
  const { once } = await import('node:events')
  const { createInterface } = await import('node:readline')
  const { setTimeout: wait } = await import('node:timers/promises')
  run('extension', 'create', 'sample', '--standalone')
  const file = join(root, 'sample/plugin.json')
  const meta = JSON.parse(fs.readFileSync(file))
  meta.host = 'backend.js'
  meta.provides = [
    {
      id: 'status',
      command: 'status',
      expose: ['cli'],
      input: { type: 'object' },
      output: { type: 'string' },
    },
  ]
  fs.writeFileSync(file, JSON.stringify(meta))
  const change = (value) =>
    fs.writeFileSync(
      join(root, 'sample/backend.js'),
      value ? `function execute(){return '${value}'}` : 'function (',
    )
  change('one')
  const cli = resolve('packages/cli/index.mjs')
  const child = spawn(process.execPath, [cli, 'extension', 'dev', 'sample', '--standalone', '--no-open'], {
    cwd: root,
    env: { ...process.env, HOME: root },
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 15000,
  })
  const exit = once(child, 'exit')
  let error = ''
  child.stderr.on('data', (chunk) => (error += chunk))
  const until = async (predicate) => {
    for (let i = 0; i < 30; i++) {
      if (predicate()) return
      await wait(100)
    }
    assert.fail('Preview did not update: ' + error)
  }
  try {
    let port, reloads = 0
    const lines = createInterface({ input: child.stdout })
    lines.on('line', (line) => {
      if (line === 'Reloaded sample') reloads++
      if (line.startsWith('http://')) port = new URL(line).port
    })
    await until(() => port)
    const read = () => JSON.parse(run('extension', 'call', 'sample', 'status', '-p', port, '--json'))
    assert.equal(read(), 'one')
    change('two')
    // A call spanning a generation change is deliberately revoked by the host.
    await until(() => reloads === 1)
    assert.equal(read(), 'two')
    change(null)
    await until(() => error.includes('Preview unchanged'))
    assert.equal(read(), 'two')
    change('three')
    await until(() => reloads === 2)
    assert.equal(read(), 'three')
    fs.writeFileSync(file, JSON.stringify({ ...meta, permissions: ['write'] }))
    await until(() => error.includes('Restart dev'))
    assert.equal(read(), 'three')
  } finally {
    child.kill()
    await exit
  }
})

test('Release checks compare structured grants by contract identity and require caller permissions', async (t) => {
  const { matchesGrants } = await import('../../packages/services/plugin-security.mjs')
  const dependency = { contract: 'vendor.query', version: 1 }
  assert(
    matchesGrants(
      { consumes: [dependency] },
      { consumes: [{ version: 1, contract: 'vendor.query' }] },
    ),
  )
  assert(!matchesGrants({ consumes: [dependency] }, { consumes: [{ ...dependency, version: 2 }] }))
  const { root, run } = setup(t)
  for (const name of ['consumer', 'provider']) run('extension', 'create', name, '--standalone')
  const change = (id, data) => {
    const path = join(root, id, 'plugin.json')
    fs.writeFileSync(path, JSON.stringify({ ...JSON.parse(fs.readFileSync(path)), ...data }))
  }
  change('consumer', { consumes: [dependency] })
  change('provider', {
    host: 'host.js',
    provides: [
      {
        id: 'query',
        command: 'query',
        implements: dependency.contract,
        permissions: ['read'],
      },
    ],
  })
  fs.writeFileSync(join(root, 'provider/host.js'), 'function execute(){return true}')
  fs.writeFileSync(
    join(root, 'config.json'),
    JSON.stringify({ extensions: ['provider', 'consumer'] }),
  )
  assert.throws(() => run('distribution', 'verify', 'config.json', '--json'), /Missing caller permission/)
  change('consumer', { consumes: ['provider.query'] })
  assert.throws(() => run('distribution', 'verify', 'config.json', '--json'), /Missing caller permission/)
  change('consumer', { permissions: ['read'] })
  assert.equal(JSON.parse(run('distribution', 'verify', 'config.json', '--json')).extensions.length, 2)
})

test('Installation validates declared resources before accepting third-party archives', async (t) => {
  const { create } = await import('tar')
  const { root, run } = setup(t)
  run('extension', 'create', 'incomplete', '--standalone')
  const dir = join(root, 'incomplete')
  const meta = join(dir, 'plugin.json')
  fs.writeFileSync(
    meta,
    JSON.stringify({
      ...JSON.parse(fs.readFileSync(meta)),
      skill: 'skill/SKILL.md',
    }),
  )
  await create(
    {
      cwd: dir,
      prefix: 'package',
      file: join(root, 'incomplete.tgz'),
      gzip: true,
    },
    ['package.json', 'plugin.json'],
  )
  assert.throws(
    () => run('extension', 'install', './incomplete.tgz', '--global', '--yes'),
    /SKILL.md/,
  )
  assert(!JSON.parse(run('extension', 'list', '--json')).some((row) => row.id === 'incomplete'))
})

test('Third party defaults are limited to exposed, ordinary slots', async () => {
  const { validateContributions, contributions } =
    await import('../../packages/contracts/contributions.mjs')
  const provider = {
    id: 'vendor',
    exposes: { slots: [{ id: 'vendor.main' }, { id: 'file.guard' }] },
    viewDefaults: { page: [{ slot: 'vendor.main', render: true }] },
  }
  validateContributions(provider)
  const page = { id: 'note', view: 'page.html' }
  const rows = contributions(page, [provider, provider])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].slot, 'vendor.main')
  for (const row of [
    { slot: 'not.exposed' },
    { slot: 'file.guard' },
    { slot: 'vendor.main', command: 'send' },
  ]) {
    assert.throws(
      () => validateContributions({ ...provider, viewDefaults: { page: [row] } }),
      /Invalid default slot/,
    )
  }
})

test(
  'Native execution is session-bound and managed children are retired with their owner',
  { skip: process.platform === 'win32' },
  async (t) => {
    const { root } = setup(t)
    const { nativeApproval } = await import('../../packages/cli/native-approval.mjs')
    const entries = [{ meta: { id: 'site', runtime: 'native' } }]
    await assert.rejects(nativeApproval(entries, root, root, true), /read-only/)
    if (!process.stdin.isTTY)
      await assert.rejects(nativeApproval(entries, root, root, false), /local terminal/)
    const code = `async function execute(req,ctx){
    if(req.start){
      await ctx.tasks.start('preview',process.execPath,['-e','setInterval(()=>{},1000)'])
      return {root:ctx.root, tasks:ctx.tasks.list(),pid:process.pid}
    }
    if(req.call)return ctx.services.call("index.test",{})
    return typeof process
  }`
    const hosts = pool({ root, native: (id, source) => id === 'site' && source === code })
    t.after(() => hosts.close())
    const result = await hosts.run('site', code, { start: true }, true)
    assert.equal(result.root, root)
    assert.deepEqual(result.tasks, ['preview'])
    assert.notEqual(result.pid, process.pid)
    assert.equal(await hosts.run('site', code, { call: true }, true, async () => 42), 42)
    assert.equal(await hosts.run('other', code, {}, true), 'undefined')
    const child = hosts.children.get('site').child
    const exited = new Promise((resolve) => child.once('exit', resolve))
    assert.equal(await hosts.run('site', code + ' ', {}, true), 'undefined')
    await exited
    assert.throws(() => process.kill(result.pid, 0))
  },
)

test('Product verifier runs only from the signed product CLI and the server bundle is sealed', (t) => {
  const { root, run } = setup(t)
  run('extension', 'create', 'gate', '--standalone')
  run('extension', 'create', 'addon', '--standalone')
  run('extension', 'build', 'addon')
  run('extension', 'pack', 'addon')
  const keys = generateKeyPairSync('ed25519')
  fs.writeFileSync(
    join(root, 'private.pem'),
    keys.privateKey.export({ type: 'pkcs8', format: 'pem' }),
  )
  fs.writeFileSync(join(root, 'public.pem'), keys.publicKey.export({ type: 'spki', format: 'pem' }))
  fs.writeFileSync(
    join(root, 'gate/server.mjs'),
    `
    export function execute(){return 'ready'}
    export async function verifyInstall({prompt,digest,challenge}){
      if(await prompt('Test password')!=='Fictional Vault 2026')throw Error('Denied')
      return {digest,challenge}
    }`,
  )
  fs.writeFileSync(
    join(root, 'distribution.json'),
    JSON.stringify({ extensions: ['gate'], servers: ['gate'], verifier: 'gate' }),
  )
  run('distribution', 'build', 'distribution.json', '--sign-key', 'private.pem')
  const verify = () => run('distribution', 'verify', 'release', '--public-key', 'public.pem', '--json')
  verify()
  assert.throws(
    () => run('distribution', 'run', 'release', '--public-key', 'public.pem', '--no-open'),
    /verified product runtime/,
  )
  const runtime = join(root, 'release/runtime')
  const install = (interactive) =>
    execFileSync(
      join(runtime, 'node'),
      [
        ...(interactive
          ? ['--import', new URL('../fixtures/install-terminal.mjs', import.meta.url).href]
          : []),
        join(runtime, 'packages/cli/index.mjs'),
        'extension',
        'install',
        './addon-1.0.0.tgz',
        '--global',
        '--yes',
      ],
      {
        cwd: root,
        env: { HOME: root, PATH: process.env.PATH, TMPDIR: tmpdir() },
        encoding: 'utf8',
        stdio: 'pipe',
      },
    )
  assert.throws(() => install(false), /local terminal/)
  assert.match(install(true), /addon/)
  fs.appendFileSync(join(runtime, 'dist/providers/gate.mjs'), '\n// modified')
  assert.throws(verify, /Runtime changed/)
})

test('Core local files work without extensions and cannot be intercepted by an opener', async (t) => {
  const { root } = setup(t)
  const { resourceBridge } = await import('../../packages/services/resource-bridge.mjs')
  const { fileOpener } = await import('../../packages/contracts/resources.mjs')
  const dir = join(root, 'work')
  fs.mkdirSync(dir)
  fs.writeFileSync(join(dir, 'note.txt'), 'Before')
  const uri = fileUri(join(dir, 'note.txt'))
  const plugins = []
  const dispatch = resourceBridge({
    snapshot: () => plugins,
    root: dir,
    files: filesystem({ root: dir, home: join(root, 'state') }),
  })
  assert.equal(
    (await dispatch({ operation: 'list', channel: 'cli', uri: fileUri(dir) }))[0].name,
    'note.txt',
  )
  const read = await dispatch({ operation: 'read', channel: 'mcp', uri })
  assert.equal(read.text, 'Before')
  await dispatch({
    operation: 'write',
    channel: 'cli',
    uri,
    payload: { text: 'After', revision: read.revision },
  })
  assert.equal(fs.readFileSync(join(dir, 'note.txt'), 'utf8'), 'After')
  assert.throws(() => fileOpener(plugins), /VIEW_REQUIRED/)
  const opener = {
    active: true,
    id: 'viewer',
    permissions: ['read'],
    externalOpen: { page: 'start', command: 'viewer.open' },
  }
  plugins.push(opener, { ...opener, id: 'second' })
  assert.throws(() => fileOpener(plugins), /AMBIGUOUS/)
  assert.equal(fileOpener(plugins, 'viewer'), opener)
  assert.equal(resolveResource(plugins, uri, 'read', { file: 'viewer' }).owner, null)
  await assert.rejects(
    dispatch({ operation: 'read', channel: 'view', uri }, opener),
    /PERMISSION_DENIED/,
  )
  fs.writeFileSync(join(root,'other'),'outside')
  assert.equal((await dispatch({ operation:'read',channel:'mcp',uri:fileUri(join(root,'other')) })).text,'outside')
})

import { granted, validateViewGrants } from '../../packages/contracts/view-grants.mjs'
test('View grants bind exclusive roles to live product views independently of source labels', () => {
  const views = new Set(['a', 'b'])
  for (const grants of [{c: []}, {a: ['unknown']}, {a:['state.read','state.read']},
    {a:['protection.viewer'],b:['protection.viewer']}, {a:['protection.filter'],b:['protection.filter']}])
    assert.throws(() => validateViewGrants(grants, views))
  const rights = validateViewGrants({a:['protection.viewer']},views)
  assert.equal(granted({active:true,official:true},'protection.viewer'),false)
  for(const active of [true,false])
    assert.equal(granted({active,viewGrants:rights.a},'protection.viewer'),active)
})

test('Server owners retain private nested versions and reject missing dependencies', async t => {
  const {stageProvider}=await import('../../packages/cli/product-build.mjs')
  const root=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'studio-owner-')))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const output=join(root,'output')
  function pkg(dir,version,dependencies={}){
    fs.mkdirSync(dir,{recursive:true})
    fs.writeFileSync(join(dir,'package.json'),JSON.stringify({version,dependencies,optionalDependencies:{absent:'1'}}))
  }
  for(const id of ['one','two']){
    const source=join(root,id)
    pkg(source,'1',{a:'1',b:'1'})
    fs.writeFileSync(join(source,'server.mjs'),'export {}')
    pkg(join(source,'node_modules/a'),'1',{b:'2'})
    pkg(join(source,'node_modules/a/node_modules/b'),'2')
    await assert.rejects(stageProvider({source,root,output:join(root,'fail',id),id}),/Missing runtime dependency: b/)
    pkg(join(source,'node_modules/b'),id)
    await stageProvider({source,root,output,id})
    for(const [path,version] of [['b',id],['a/node_modules/b','2']])
      assert.equal(JSON.parse(fs.readFileSync(join(output,id,'node_modules',path,'package.json'))).version,version)
  }
})

test('Signed profile state and installed records share discovery without inheriting product authority',async t=>{
  const {environment,productRegistry}=await import('../../packages/services/environment.mjs')
  const {root}=setup(t)
  const home=join(root,'state')
  const profile=environment({home})
  const rows=[{type:'plugin',id:'vendor',meta:{id:'vendor'},active:true,path:'signed'}]
  const extras=[{type:'plugin',id:'vendor',meta:{id:'vendor'},distribution:true},{type:'skill',id:'guide'},{type:'plugin',id:'addon',distribution:true,meta:{id:'addon'}}]
  const installed={inspect:f=>extras.filter(f),load:()=>({entries:{}})}
  const open=()=>productRegistry(profile,installed,()=>({rows,generation:1}))
  const runtime=open()
  assert.deepEqual(runtime.inspect().map(r=>r.id),['vendor','addon'])
  assert(runtime.isProduct(runtime.inspect()[0]))
  assert(!runtime.isProduct(extras[0]))
  assert(!runtime.isProduct(extras[2]))
  runtime.toggle('plugin','vendor',false)
  assert.equal(open().inspect()[0].active,false)
  runtime.toggle('plugin','vendor',true)
  assert.equal(open().inspect()[0].active,true)
  runtime.manage('plugin','uninstall','vendor',{'dry-run':true})
  assert(!open().inspect()[0].removed)
  runtime.manage('plugin','uninstall','vendor')
  assert(open().inspect()[0].removed)
  assert.throws(()=>productRegistry(environment({home,readonly:true}),installed,()=>({rows})).toggle('plugin','vendor',true),/Read-only/)
})
