import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve, relative, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { contributions } from '../../packages/contracts/contributions.mjs'
import { filesystem } from '../../packages/services/files.mjs'
import { projectMatcher } from '../../packages/services/providers.mjs'

const read = (path) => fs.readFileSync(path, 'utf8')
const ids = JSON.parse(read('presets/default.json'))
const manifests = ids.map((id) => JSON.parse(read((JSON.parse(read('presets/sources.json'))[id] ?? 'plugins/' + id) + '/package.json')).studio)

test('Framework boundaries and public SDK access', () => {
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(manifests.map(m => m.id), ids)
  const branch = new RegExp(
    '\\b(?:id|pluginId|owner)\\s*[!=]==?\\s*["\'](' + ids.join('|') + ')["\']',
  )
  assert.match("site.id === 'privacy'", branch)
  for (const dir of ['packages', 'plugins', 'tools']) {
    for (const name of fs.globSync('**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}', {
      cwd: dir, exclude: ['**/node_modules/**', '**/dist/**', '**/build/**'],
    })) {
      const path = join(dir, name)
      const code = read(path)
      assert.doesNotMatch(code, /(?:from\s*|import\s*\(?|require\s*\()\s*['"][^'"]*archive\//, path)
      if (dir === 'plugins' && /^[^/]+\/tests\//.test(name)) continue
      assert.doesNotMatch(code, /(?:from\s*|import\s*\(|require\s*\()\s*['"][^'"]*\/tests\//, path)
      if (dir === 'plugins') {
        assert.doesNotMatch(
          code,
          /<(?:select|datalist)\b|['"](?:node:)?fs(?:\/promises)?['"]|['"][^'"]*packages\//,
          path,
        )
        if (name.includes('/src/')) {
          assert.doesNotMatch(
            code,
            /\bfetch\s*\(|meta\[name=(?:studio|frame)\]|<(?:textarea|button)\b|type="range"/,
            path,
          )
        }
        for (const [, ref] of code.matchAll(
          /(?:from\s*|import\s*\(?|require\s*\()\s*['"](\.[^'"]+)['"]/g,
        )) {
          assert(
            !relative(join(dir, name.split('/')[0]), resolve(dirname(path), ref)).startsWith('..'),
            path,
          )
        }
      } else {
        assert.doesNotMatch(code, branch, path)
        assert.doesNotMatch(
          code,
          /['"][^'"\n]*plugins\/(?:privacy|canvas|multilingual|mdx|files|explorer|dashboard|layout|git|ux|sitenera)\//,
          path,
        )
        assert.doesNotMatch(code, /\.ext\s*[!=]==?\s*['"]\.cx['"]/, path)
      }
    }
  }
  assert(!manifests.some((m) => m.previousId))
  assert.doesNotMatch(read('packages/services/environment.mjs'), /previousId/)
  assert.doesNotMatch(
    read('plugins/dashboard/src/index.tsx').split('export default')[0],
    /['"]greeting['"]/,
  )
})

test('Declarative views use default slots after explicit contributions', () => {
  const view = { id: 'sample', view: 'view.html' }
  assert.deepEqual(contributions(view), [])
  assert.deepEqual(
    contributions(view, manifests).map((r) => r.slot),
    ['layout.navigation', 'layout.content'],
  )
  assert.deepEqual(contributions({ ...view, ext: '.demo' }, manifests)[0].condition, {
    'item.dir': false,
    'item.ext': '.demo',
  })
  const row = { slot: 'sample.panel', id: 'custom', render: true }
  assert.deepEqual(contributions({ ...view, contributes: { slots: [row] } }, manifests), [row])
})

test('Project search and versioned replacement enforce scope', async (t) => {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-arch-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const files = filesystem({ root, home: join(root, '.studio') })
  for (const path of ['Test.cx', 'Test.demo']) files.save({ path, directory: true, text: '' })
  const plugin = {
    active: true,
    contributions: [{ slot: 'project.types', match: { dir: true, extensions: ['.demo'] } }],
  }
  const search = () => files.search('Test', { kind: 'project' }, projectMatcher([plugin]))
  assert.deepEqual(
    (await search()).map((r) => r.name),
    ['Test.demo'],
  )
  files.save({ path: 'Test.demo/child.txt', text: 'Synthetic' })
  const children = () => files.search('child', {}, projectMatcher([plugin], files))
  assert.deepEqual(await children(), [])
  plugin.contributions[0].presentation = 'folder'
  assert.equal((await children())[0].path, 'Test.demo/child.txt')
  plugin.contributions[0].presentation = 'package'
  plugin.active = false
  assert.deepEqual(await search(), [])
  assert.equal((await children())[0].path, 'Test.demo/child.txt')
  files.createExclusive('demo.txt', Buffer.from('one'))
  assert.throws(() => files.createExclusive('demo.txt', Buffer.from('two')))
  assert.throws(() => files.snapshot('../outside', 100))
  const source = files.snapshot('demo.txt', 100)
  assert.throws(() =>
    source.replace(Buffer.from('two'), () => {
      throw Error('Validation failed')
    }),
  )
  assert.equal(files.read('demo.txt').text, 'one')
  fs.writeFileSync(join(root, 'demo.txt'), 'three')
  assert.throws(() => source.replace(Buffer.from('four')))
  assert.equal(files.read('demo.txt').text, 'three')
})

test('Only authorized protection slots and replaceable ordinary views', async () => {
  const { build } = await import('esbuild')
  const result = await build({
    entryPoints: ['packages/core/index.ts'],
    bundle: true,
    format: 'esm',
    write: false,
  })
  const { Registry, protectedOwner } = await import(
    'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
  )
  const reg = new Registry()
  for (const slot of [
    'file.afterRead',
    'file.guard',
    'file.reference',
    'file.beforeWrite',
    'file.beforeImport',
    'file.beforeExport',
  ]) {
    const row = { slot, id: 'protected', view: () => 1 }
    reg.add({ ...row, id: 'another', order: -999 })
    assert.deepEqual(reg.get(slot), [])
    const off = reg.add({ ...row, owner: 'trusted', [protectedOwner]: 'trusted' })
    reg.add({ ...row, view: () => 2 })
    assert.deepEqual(
      reg.get(slot).map((r) => r.view()),
      [1],
    )
    off()
    assert.deepEqual(reg.get(slot), [])
  }
  const row = { slot: 'resource.views', id: 'sample', view: () => 1 }
  reg.add({ ...row, owner: 'trusted', [protectedOwner]: 'trusted' })
  const remove = reg.add({ ...row, owner: 'other', official: true, when: ctx => { assert(!ctx.item?.sourceBlob); return true }, view: () => 2 })
  assert.equal(reg.get(row.slot)[0].view(), 2)
  assert.equal(reg.get(row.slot, { item: { sourceBlob: true } })[0].view(), 1)
  remove()
  assert.equal(reg.get(row.slot)[0].view(), 1)
})

test('Notifications, protected references and project formats come from plugins', () => {
  assert.doesNotMatch(read('packages/runtime/index.tsx'), /NoticeHost|Settings saved/)
  assert.match(read('plugins/layout/src/layout.tsx'), /NoticeHost/)
  assert.doesNotMatch(
    read('packages/services/projects.mjs'),
    /studio\.json|studio-board|studio-ref/,
  )
  assert.doesNotMatch(read('packages/services/files.mjs'), /['"]\.studio-ref['"]|data\.preview/)
  assert.doesNotMatch(read('packages/services/streams.mjs'), /studio-ref/)
})

test('A retiring plugin exits once and releases processes on failure', async (t) => {
  const { pool } = await import('../../packages/extension-host/index.mjs')
  const { lifecycle } = await import('../../packages/extension-host/lifecycle.mjs')
  const hosts = pool()
  t.after(() => hosts.close())
  const life = lifecycle(hosts)
  const plugin = {
    id: 'sample',
    version: '1',
    lifecycle: { activate: 'start', deactivate: 'end' },
  }
  const code = "function execute({command}){if(command==='end')return 'retired';return 'first'}"
  await life.activate(plugin, code)
  const old = hosts.children.get(plugin.id)
  const messages = []
  old.child.on('message', (m) => messages.push(m.value))
  const first = life.deactivate(plugin)
  assert.equal(life.deactivate(plugin), first)
  const next = "function execute({command}){if(command==='end')throw Error();return 'second'}"
  await Promise.all([first, life.activate(plugin, next)])
  assert.deepEqual(messages, ['retired'])
  assert.notEqual(hosts.children.get(plugin.id), old)
  assert.equal(await hosts.run(plugin.id, next, {}), 'second')
  await assert.rejects(life.deactivate(plugin))
  assert(!hosts.children.has(plugin.id))
})

test('Project declarations cannot expose reserved paths', async (t) => {
  const { exchange } = await import('../../packages/services/projects.mjs')
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-format-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const files = filesystem({ root, home: join(root, '.studio') })
  const format = {
    extension: '.demo',
    plugin: 'sample',
    entry: 'start.md',
    metadata: {
      file: 'meta.json',
      entryField: 'start',
      idField: 'uid',
      required: { schema: 3 },
    },
    includeHidden: ['.board.json', '.env'],
  }
  fs.mkdirSync(join(root, 'A.demo'))
  for (const [name, body] of Object.entries({
    'start.md': 'hello',
    'meta.json': JSON.stringify({
      schema: 3,
      start: './start.md',
      uid: 'original',
    }),
    '.board.json': '{}',
    '.env': 'fixture',
  }))
    fs.writeFileSync(join(root, 'A.demo', name), body)
  const bytes = Buffer.from(exchange(files, 'A.demo', format))
  exchange(files, 'B.demo', format, bytes)
  assert.notEqual(JSON.parse(files.read('B.demo/meta.json').text).uid, 'original')
  assert(fs.existsSync(join(root, 'B.demo/.board.json')))
  assert(!fs.existsSync(join(root, 'B.demo/.env')))
  format.metadata.required.schema = 4
  assert.throws(() => exchange(files, 'C.demo', format, bytes))
  assert(!fs.existsSync(join(root, 'C.demo')))
})

test('View cache respects registration lifetime', async () => {
  const { build } = await import('esbuild')
  const result = await build({
    stdin: {
      contents:
        "export {register} from './packages/runtime/frames';export {Registry} from './packages/core'",
      resolveDir: process.cwd(),
    },
    define: {
      'location.port': '"0"',
      window: 'null',
      'window.top': 'null',
      'process.env.NODE_ENV': '"production"',
    },
    bundle: true,
    format: 'esm',
    write: false,
  })
  const { register, Registry } = await import(
    'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
  )
  const row = { slot: 'sample.panel', id: 'sample', render: true }
  function render(generation) {
    const registry = new Registry()
    const plugins = generation ? [{ id: 'sample', version: '1', generation }] : []
    register(registry, { plugins, bundled: generation ? { sample: [row] } : {} }, '', [])
    return registry.get('sample.panel')[0]?.view
  }
  const first = render('a')
  assert.equal(typeof first, 'function')
  assert.equal(render('a'), first)
  const updated = render('b')
  assert.notEqual(updated, first)
  assert.equal(render(), undefined)
  assert.notEqual(render('b'), updated)
})

test('The files plugin owns statistics workers', () => {
  const files = manifests.find((m) => m.id === 'files')
  assert.equal(files.assets['stats.js'].entry, 'src/text-stats.worker.ts')
  assert(fs.existsSync('dist/plugins/files/stats.js'))
  assert(!fs.existsSync('dist/monaco/stats.js'))
  assert.doesNotMatch(read('tools/monaco.mjs'), /text-stats/)
  assert.doesNotMatch(read('packages/server/index.mjs'), /args\.action\s*[!=]==?\s*['"]import['"]/)
})

test('SDK rejects remote paths, avoids temporary streams and cancels reads', async () => {
  const { build } = await import('esbuild')
  const result = await build({
    entryPoints: ['packages/sdk/files.ts'],
    bundle: true,
    write: false,
    format: 'cjs',
  })
  const mod = { exports: {} }
  const requests = []
  const send = async (url, options) => {
    requests.push({ url, options })
    return Response.json({ revision: 'test' })
  }
  new Function('module', 'fetch', 'document', 'navigator', result.outputFiles[0].text)(
    mod,
    send,
    { querySelector: () => ({ content: 'fixture' }) },
    {},
  )
  const sdk = mod.exports
  assert.throws(() => sdk.requestProvider('//external', {}), /invalid/i)
  await assert.rejects(sdk.previewAsset('../other.js'), /invalid/i)
  const controller = new AbortController()
  let cancelled = false
  const pending = sdk.writeStream(
    'test.txt',
    new ReadableStream({
      cancel() {
        cancelled = true
      },
    }),
    '',
    controller.signal,
  )
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert(cancelled)
  assert.equal(requests.length, 0)
  await sdk.writeStream('test.txt', new Blob(['Mock']).stream())
  assert.equal(new TextDecoder().decode(requests[0].options.body), 'Mock')
  await sdk.requestProvider('/example', {})
  assert.equal(requests[1].options.headers.get('X-Studio'), 'fixture')
  assert.equal(requests[1].options.redirect, 'error')
})

test('Ordered chunk filters reject unsupported operations and length changes', () => {
  const root = tmpdir()
  const make = (...filters) => filesystem({ root, home: join(root, '.studio'), filters })
  const filter = {
    slot: 'file.beforeExport',
    match: (path) => path.endsWith('.txt'),
    chunkSafe: true,
    apply: (_, bytes) => Buffer.from(bytes.toString().toUpperCase()),
  }
  const next = {
    ...filter,
    order: 1,
    apply: (_, bytes) => Buffer.from(bytes.toString().replace('A', '*')),
  }
  const bytes = Buffer.from('ab')
  assert.equal(make(next, filter).exportChunks('x.txt')(bytes).toString(), '*B')
  assert.equal(make(filter).exportChunks('x.bin')(bytes), bytes)
  assert.throws(() => make({ ...filter, chunkSafe: false }).exportChunks('x.txt'), /chunk/i)
  assert.throws(
    () => make({ ...filter, apply: () => Buffer.alloc(0) }).exportChunks('x.txt')(bytes),
    /length/i,
  )
})

test('Documents accept current project structures only', () => {
  const manifest = manifests.find((m) => m.id === 'canvas')
  assert(!manifest.host && !manifest.services.includes('execute'))
  assert(!fs.existsSync('dist/plugins/canvas/host.js'))
  for (const file of ['canvas.tsx', 'board.tsx', 'model.ts', 'tasks.tsx']) {
    assert.doesNotMatch(
      read('plugins/canvas/src/' + file),
      /studio-(?:tasks|notes)\.json|\blegacy\b|tasksFile/,
    )
  }
})

test('Only explicit root contributions select a shell and require elevated build review', async () => {
  const { valid } = await import('../../packages/contracts/index.mjs')
  const { ordinaryBuild } = await import('../../packages/services/development-trust.mjs')
  const meta = { type: 'plugin', id: 'aurora', version: '1.0.0', apiVersion: 1, view: 'shell.html' }
  assert.throws(() => valid({ ...meta, layout: true }, 'plugin'), /shell.root/)
  assert.throws(() => valid({ ...meta, manifest: 'obsolete.json' }, 'plugin'), /package.json/)
  assert.equal(ordinaryBuild(meta), true)
  const root = { slot: 'shell.root', id: 'workbench', render: true }
  const provider = valid({ ...meta, contributes: { slots: [root] } }, 'plugin')
  assert.deepEqual(contributions(provider), [root])
  assert.equal(ordinaryBuild(provider), false)
  assert.equal(ordinaryBuild({ id: meta.id, rootView: true }), false)
})
