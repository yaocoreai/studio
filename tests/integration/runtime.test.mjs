import defaultPreset from '../../presets/default.json' with { type: 'json' }
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pool } from '../../packages/extension-host/index.mjs'
import { environment, base } from '../../packages/services/environment.mjs'
import { filesystem, hash } from '../../packages/services/files.mjs'
import { serve } from '../../packages/server/index.mjs'
function fixture(t) {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-check-'))
  t.after(() => fs.rmSync(root, { force: true, recursive: true }))
  return { root, home: join(root, '.studio'), base }
}
test('Directory listings keep folders first and sort numeric names naturally', t => {
  const opts = fixture(t)
  const files = filesystem({ ...opts, readonly: true })
  for (const name of ['z10', 'z2']) fs.mkdirSync(join(opts.root, name))
  for (const name of ['a10.txt', 'a2.txt']) fs.writeFileSync(join(opts.root, name), '')
  const entries = files.list()
  assert.deepEqual(entries.map(item => item.name), ['z2', 'z10', 'a2.txt', 'a10.txt'])
  assert.ok(entries.every(item => item.readOnly))
})

test('Concurrent directory scans yield between batches and preserve file guards', async t => {
  const opts = fixture(t)
  let yielded = false
  let visited = 0
  const files = filesystem({
    ...opts,
    filters: [{
      slot: 'file.guard',
      match: path => path.endsWith('.txt'),
      apply(path) {
        if (++visited === 1) setImmediate(() => { yielded = visited < 130 })
        if (path.endsWith('/denied.txt')) throw Error('Denied')
        if (path.endsWith('/guarded.txt')) return { exportable: false }
      },
    }],
  })
  for (let i = 0; i < 130; i++) fs.writeFileSync(join(opts.root, i + '.txt'), 'sample')
  fs.writeFileSync(join(opts.root, 'denied.txt'), '')
  fs.writeFileSync(join(opts.root, 'guarded.txt'), '')
  fs.symlinkSync('0.txt', join(opts.root, 'link'))
  fs.mkdirSync(join(opts.root, 'empty'))
  const [rows, empty] = await Promise.all([files.listAsync('', true), files.listAsync('empty')])
  assert.ok(yielded)
  assert.deepEqual(empty, [])
  assert.deepEqual(rows, files.list('', undefined, true))
  assert.ok(rows.find(row => row.name === 'denied.txt').blocked)
  assert.ok(rows.find(row => row.name === 'guarded.txt').guarded)
  await assert.rejects(files.listAsync('link'), /External links/)
  await assert.rejects(files.listAsync('missing'), /ENOENT/)
})

test('Retired guide records cannot block startup or mask invalid plugin records', t => {
  const opts = fixture(t)
  const env = environment(opts)
  fs.mkdirSync(opts.home, {recursive:true})
  const state = env.load()
  const current = structuredClone(state.entries)
  const retired = { type: 'skill', source: 'builtin', id: 'studio-document', enabled: true }
  state.entries['skill:studio-document'] = retired
  const original = JSON.stringify(state)
  fs.writeFileSync(env.lock, original)
  assert.deepEqual(environment({ ...opts, readonly: true }).load().entries, current)
  env.inspect()
  assert.equal(fs.readFileSync(env.lock, 'utf8'), original)
  state.entries['plugin:studio-document'] = retired
  fs.writeFileSync(env.lock, JSON.stringify(state))
  assert.throws(() => env.load(), /Invalid extension record/)
})

test('Atomic writes enforce revisions and path boundaries', (t) => {
  const opts = fixture(t),
    files = filesystem(opts)
  files.save({ path: 'a.txt', text: 'hi' })
  const old = files.read('a.txt')
  assert.equal(old.editableText, true)
  assert.equal(filesystem({ ...opts, readonly: true }).read('a.txt').editableText, false)
  fs.writeFileSync(join(opts.root, 'a.txt'), 'new')
  assert.throws(() => files.save({ path: 'a.txt', text: 'bad', revision: old.revision }))
  assert.equal(files.read('a.txt').text, 'new')
  assert.equal(files.read(join(opts.root,'a.txt')).text,'new')
  fs.symlinkSync(base, join(opts.root, 'alias'), 'dir')
  assert.throws(() => files.read('alias/package.json'))
  assert.throws(() => files.save({ path: '.studio', text: 'x' }))
  assert.throws(() =>
    filesystem({ ...opts, readonly: true }).rename({
      path: 'a.txt',
      name: 'b.txt',
    }),
  )
})
test('Default extensions support removal and preserve user edits', async (t) => {
  const opts = fixture(t),
    e = environment(opts)
  assert(e.inspect().every(row => row.path.startsWith(join(base, "dist/plugins"))))
  assert(!fs.existsSync(opts.home))
  assert.equal(e.inspect().filter((r) => r.type === 'plugin' && r.active).length, defaultPreset.length)
  for (const id of [
    'layout',
    'dashboard',
    'privacy',
    'files',
    'explorer',
    'canvas',
  ]) {
    e.toggle('plugin',id,false)
    assert(!e.inspect().find(r=>r.id===id)?.active)
    assert(!e.inspect().find(r=>r.id===id)?.active)
    e.toggle('plugin',id,true)
    for (const dry of [true,false]) {
      await e.manage('plugin','uninstall',id,{'dry-run':dry,'allow-headless':true})
      assert.equal(!!e.inspect().find(r=>r.id===id)?.active,dry)
    }
    assert(!e.inspect().find(r=>r.id===id)?.active)
    e.toggle('plugin',id,true)
    assert(e.inspect().find((r) => r.id === id).active)
  }
  assert(!e.productCatalog().search)
  const app = await serve(opts, e, 0, true)
  t.after(() => app.server.close())
  const page = await (await fetch(app.url)).text()
  assert(!page.includes('Space'))
  assert(page.includes('href="/product-logo.svg"'))
  const logo = await fetch(app.url + '/product-logo.svg')
  assert.equal(logo.headers.get('content-type'), 'image/svg+xml')
  assert.deepEqual(
    Buffer.from(await logo.arrayBuffer()),
    fs.readFileSync(join(base, 'presets/product-logo.svg')),
  )
  assert.equal((await fetch(app.url + '/api', { method: 'POST' })).status, 400)
  e.toggle('plugin', 'layout', true)
  assert(!fs.existsSync(join(opts.home,'plugins')))
  fs.mkdirSync(join(opts.home,'plugins/layout'),{recursive:true})
  fs.writeFileSync(join(opts.home, 'plugins/layout/local.txt'), 'personal')
  assert.equal(e.inspect().find(r=>r.id==='layout').path, join(base,'dist/plugins/layout'))
  assert.equal(fs.readFileSync(join(opts.home, 'plugins/layout/local.txt'), 'utf8'), 'personal')
  assert(e.inspect().find((r) => r.id === 'privacy').active)
})
test('Retired search stays unloaded without deleting files', (t) => {
  const opts = fixture(t)
  const env = environment(opts)
  const state = env.load()
  state.entries['plugin:search'] = {
    type:'plugin', source:'builtin',
    id: 'search',
  }
  fs.mkdirSync(opts.home,{recursive:true})
  fs.writeFileSync(env.lock, JSON.stringify(state))
  const path = join(opts.home, 'plugins/search')
  fs.mkdirSync(path,{recursive:true})
  fs.writeFileSync(join(path, 'local.txt'), 'personal')
  assert(!env.inspect().some((r) => r.id === 'search'))
  assert.equal(fs.readFileSync(join(path, 'local.txt'), 'utf8'), 'personal')
})
test('Host isolation, timeout cleanup and crash recovery', async (t) => {
  const host = pool()
  t.after(() => host.close())
  const source =
    'function execute({command}){if(command==="hang")while(true){};return [typeof process,typeof require,command]}'
  const call = (id, command) => host.run(id, source, { command })
  assert.deepEqual(await call('one', 'ok'), ['undefined', 'undefined', 'ok'])
  await call('two', 'ok')
  const pid = host.children.get('one').child.pid
  assert.notEqual(pid, process.pid)
  assert.notEqual(pid, host.children.get('two').child.pid)
  host.children.get('one').child.kill('SIGKILL')
  await new Promise((r) => host.children.get('one').child.once('exit', r))
  assert.equal((await call('one', 'restart'))[2], 'restart')
  assert.notEqual(pid, host.children.get('one').child.pid)
  await assert.rejects(call('one', 'hang'))
  assert.equal((await call('two', 'alive'))[2], 'alive')
})
test('Overview counts accessible explorer files only', async (t) => {
  const opts = fixture(t)
  const files = filesystem(opts)
  files.save({ path: 'demo.cx', directory: true, text: '' })
  files.save({ path: 'demo.cx/test.txt', text: 'abc' })
  fs.writeFileSync(join(opts.root, '.env'), 'fixture')
  fs.symlinkSync(opts.home, join(opts.root, 'outside'), 'dir')
  const result = await files.overview()
  assert.equal(result.count, 1)
  assert.equal(result.bytes, 3)
  assert.deepEqual(
    result.folders.map((f) => f.path),
    ['demo.cx'],
  )
})
test('Runtime uses current distribution manifests and enables Files', (t) => {
  const env = environment(fixture(t))
  assert.equal(env.inspect().find(row => row.id === 'files').enabled, true)
  env.toggle('plugin', 'files', false)
  assert.equal(env.inspect().find(r=>r.id==='files').active,false)
})

test('Search respects paths, types, suffixes and exact ranking', async (t) => {
  const files = filesystem(fixture(t))
  files.save({ path: 'docs', directory: true, text: '' })
  for (let i = 0; i < 102; i++) files.save({ path: 'a-report-' + i + '.txt', text: '' })
  files.save({ path: 'docs/report.txt', text: '' })
  assert.deepEqual(
    (await files.search('docs/Report.txt')).map((f) => f.path),
    ['docs/report.txt'],
  )
  const result = await files.search('report.txt', { details: true })
  assert.equal(result.items[0].name, 'report.txt')
  assert.equal((await files.search('report', { details: true })).total, 103)
  assert.equal(
    (
      await files.search('report', {
        scope: 'docs',
        suffix: '.TXT',
        kind: 'file',
      })
    ).length,
    1,
  )
  assert.equal((await files.search('report', { kind: 'directory' })).length, 0)
  await assert.rejects(files.search('report', { scope: 'bad\0path' }))
})

test('Project templates leave no partial output on failure', (t) => {
  const files = filesystem(fixture(t))
  const create = (template) =>
    files.save({ path: 'Project.cx', directory: true, text: '', template })
  assert.throws(() => create({ 'index.jsx': 'demo', '../bad': 'bad' }))
  assert.equal(files.list().length, 0)
  create({
    'index.jsx': 'demo',
    'index.json': { project: {title: '$title', id: '$id'} },
  })
  assert.throws(() => create({ 'index.jsx': 'oops' }))
  assert.equal(files.read('Project.cx/index.jsx').text, 'demo')
  assert.equal(JSON.parse(files.read('Project.cx/index.json').text).project.title, 'Project')
})
test('Permanent deletion protects roots and restricted paths', (t) => {
  const opts = fixture(t)
  const files = filesystem(opts)
  const project = { path: 'Example.cx', directory: true }
  fs.mkdirSync(join(opts.root, 'Example.cx/sub'), { recursive: true })
  fs.writeFileSync(join(opts.root, 'Example.cx/sub/a.txt'), 'example')
  assert.throws(() => files.remove({ path: '', directory: true }))
  assert.throws(() => files.remove({ path: '../', directory: true }))
  assert.throws(() => filesystem({ ...opts, readonly: true }).remove(project))
  assert.throws(() => files.remove({ ...project, directory: false }))
  files.remove(project)
  assert(!fs.existsSync(join(opts.root, project.path)))
  fs.mkdirSync(join(opts.root, 'outer/sub/.studio'), { recursive: true })
  fs.writeFileSync(join(opts.root, 'outer/sub/private.studio-key'), 'fixture')
  assert.throws(() => files.remove({ path: 'outer', directory: true }))
  assert(fs.existsSync(join(opts.root, 'outer/sub/.studio')))
})
test('Only parent deletion can remove a regular .explorer.secret', (t) => {
  const opts = fixture(t)
  const files = filesystem(opts)
  const item = { path: 'studio-debug', directory: true }
  const path = item.path + '/.explorer.secret'
  fs.mkdirSync(join(opts.root, item.path))
  fs.writeFileSync(join(opts.root, path), 'fixture')
  assert.throws(() => files.read(path), /protected/i)
  assert.throws(() => files.remove({ path, directory: false }), /protected/i)
  assert.throws(() => files.rename({ path: item.path, name: 'renamed' }), /protected/i)
  for (const move of [true, false])
    assert.throws(() => files.transfer({ path: item.path, target: 'copy', move }), /protected/i)
  const guarded = filesystem({ ...opts, fileRules: () => ({ files: '.explorer.secret' }) })
  assert.throws(() => guarded.remove(item), /protected/i)
  const other = join(opts.root, item.path, 'other.secret')
  fs.writeFileSync(other, 'fixture')
  for (const name of ['.env', 'example.pem', 'sample.key'])
    fs.writeFileSync(join(opts.root, item.path, name), 'fixture')
  assert.throws(() => filesystem({ ...opts, fileRules: () => ({ deletionFiles: 'OTHER.secret' }) }).remove(item), /protected/i)
  assert(fs.existsSync(join(opts.root, path)))
  files.remove(item)
  assert(!fs.existsSync(join(opts.root, item.path)))
})

test('Deletion rules protect paths and ancestors without blocking edits or copies', (t) => {
  const opts = fixture(t)
  let rules = { deletionDirectories: 'other， BACKUPS', deletionFiles: 'Keep.txt' }
  const files = filesystem({ ...opts, fileRules: () => rules })
  const path = 'demo/backups/data'
  fs.mkdirSync(join(opts.root, 'demo/backups'), { recursive: true })
  files.save({ path, text: 'first' })
  files.save({ path, text: 'edited', revision: files.read(path).revision })
  assert.equal(files.read(path).text, 'edited')
  files.save({ path: 'keep.txt', text: 'sample' })
  for (const source of [path, 'demo/backups', 'demo', 'keep.txt']) {
    const directory = source === 'demo' || source === 'demo/backups'
    assert.throws(() => files.remove({ path: source, directory }), /Deletion protected/)
    assert.throws(() => files.rename({ path: source, name: 'new' }), /Deletion protected/)
    assert.throws(() => files.transfer({ path: source, target: 'new', move: true }), /Deletion protected/)
  }
  files.transfer({ path: 'demo', target: 'copy' })
  files.save({ path: 'backups', text: 'ordinary file' })
  files.remove({ path: 'backups', directory: false })
  rules = { deletionDirectories: '', deletionFiles: '', hiddenFiles: 'keep.txt', indexFiles: 'keep.txt', searchFiles: 'keep.txt' }
  files.remove({ path: 'demo', directory: true })
  files.remove({ path: 'keep.txt', directory: false })
})

test('Deleting ordinary folders respects hidden privacy boundaries', (t) => {
  const opts = fixture(t)
  const files = filesystem(opts)
  for (const name of ['.privacy', '.protected']) {
    const path = 'sample'
    const hidden = path + '/nested/' + name
    const dir = join(opts.root, hidden)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(join(dir, 'data'), 'fixture')
    const item = { path, directory: true }
    assert.throws(() => files.read(hidden + '/data'), /protected/i)
    assert.throws(() => files.remove({ path: hidden, directory: true }), /protected/i)
    assert.throws(() => filesystem({ ...opts, readonly: true }).remove(item))
    for (const move of [true, false])
      assert.throws(() => files.transfer({ path, target: 'copy', move }), /protected/i)
    fs.writeFileSync(join(dir, 'private.studio-key'), 'fixture')
    assert.throws(() => files.remove(item), /protected/i)
    assert(fs.existsSync(join(dir, 'data')))
    fs.unlinkSync(join(dir, 'private.studio-key'))
    fs.symlinkSync(opts.root, join(dir, 'link'))
    files.remove(item)
    assert(!fs.existsSync(join(opts.root, path)))
    fs.mkdirSync(join(opts.root, path))
    fs.writeFileSync(join(opts.root, path, 'private.studio-key'), 'fixture')
    assert.throws(() => files.remove(item), /protected/i)
    fs.rmSync(join(opts.root, path), { recursive: true })
  }
})

test('Deletion preflight checks hidden environments and vaults', (t) => {
  const opts = fixture(t)
  const home = join(opts.root, 'sample/.privacy/user')
  const vault = join(home, '.studio/privacy/vault')
  fs.mkdirSync(vault, { recursive: true })
  fs.writeFileSync(join(vault, 'data'), 'fixture')
  const item = { path: 'sample', directory: true }
  assert.throws(() => filesystem({ ...opts, home }).remove(item), /environment/i)
  const original = process.env.HOME
  try {
    process.env.HOME = home
    assert.throws(() => filesystem(opts).remove(item), /environment/i)
  } finally {
    if (original === undefined) delete process.env.HOME
    else process.env.HOME = original
  }
  assert.equal(fs.readFileSync(join(vault, 'data'), 'utf8'), 'fixture')
})

test('Directory deletion unlinks internal links without following targets', (t) => {
  const opts = fixture(t)
  const files = filesystem(opts)
  const outside = fixture(t).root
  const target = join(outside, 'keep.txt')
  fs.writeFileSync(target, 'keep')
  const dir = join(opts.root, 'bundle/nested')
  fs.mkdirSync(dir, { recursive: true })
  fs.symlinkSync(outside, join(dir, 'external'))
  fs.symlinkSync('missing', join(dir, 'broken'))
  fs.symlinkSync('..', join(dir, 'cycle'))
  fs.linkSync(target, join(dir, 'hard'))
  const item = { path: 'bundle', directory: true }
  assert.throws(() => files.remove({ path: 'bundle/nested/external', directory: true }))
  for (const move of [true, false])
    assert.throws(() => files.transfer({ path: 'bundle', target: 'copy', move }), /link/i)
  fs.writeFileSync(join(dir, 'private.studio-key'), 'protected')
  assert.throws(() => files.remove(item), /protected/i)
  assert(fs.lstatSync(join(dir, 'external')).isSymbolicLink())
  fs.unlinkSync(join(dir, 'private.studio-key'))
  files.remove(item)
  assert(!fs.existsSync(join(opts.root, 'bundle')))
  assert.equal(fs.readFileSync(target, 'utf8'), 'keep')
})

test('Root environment stays read-only without restricting nested markers', async (t) => {
  const opts = fixture(t),
    files = filesystem(opts)
  fs.mkdirSync(join(opts.root, 'sub/.studio'), { recursive: true })
  fs.writeFileSync(join(opts.root, 'sub/demo.txt'), 'child')
  const project = 'sub/deeper/Demo.cx'
  fs.mkdirSync(join(opts.root, project, '.studio'), { recursive: true })
  for (const name of [
    'studio.host.json',
    'studio.lock.json',
    'index.json',
  ]) {
    const file = project + '/' + name
    files.save({ path: file, text: '{}' })
    const original = files.read(file)
    assert.equal(original.editableText, true)
    files.save({
      path: file,
      revision: original.revision,
      text: '{"updated":true}',
    })
    assert.deepEqual(JSON.parse(files.read(file).text), { updated: true })
  }
  const path = 'sub/demo.txt'
  const { revision, editableText } = files.read(path)
  assert.equal(editableText, true)
  files.save({ path, revision, text: 'edited' })
  assert.equal(files.read(path).text, 'edited')
  assert.throws(() => files.save({ path, revision, text: 'stale' }))
  const locked = filesystem({ ...opts, readonly: true })
  assert(!locked.read(path).editableText)
  assert.throws(() => locked.save({ path, revision: files.read(path).revision, text: 'blocked' }))
  fs.writeFileSync(join(opts.root, 'sub/studio.lock.json'), '{}')
  files.save({
    path: 'sub/studio.lock.json',
    revision: hash('{}'),
    text: 'updated',
  })
  files.save({ path: 'sub/.studio/settings.json', text: '{}' })
  files.rename({ path, name: 'other.txt' })
  assert.equal(files.list().find((i) => i.name === 'sub').readOnly, false)
  assert.equal(files.list('sub').find((i) => i.name === '.studio').readOnly, false)
  assert(files.read('sub/.studio/settings.json').editableText)
  files.save({ path: 'sub/new.txt', text: 'new' })
  files.transfer({ path: 'sub', target: 'backup' })
  files.remove({ path: 'backup', directory: true })
  fs.mkdirSync(opts.home)
  fs.writeFileSync(join(opts.home, 'AGENTS.md'), 'fixture')
  const folders = (await files.overview(true)).folders.map((item) => item.path)
  assert(folders.includes('sub/.studio'))
  assert(folders.includes(project + '/.studio'))
  assert(!folders.includes('.studio'))
  assert.deepEqual(
    (await files.search('.studio/settings.json')).map((item) => item.path),
    ['sub/.studio/settings.json'],
  )
  assert.deepEqual(await files.search('.studio/AGENTS.md'), [])
  for (const f of [files, filesystem({ ...opts, home: join(opts.root, 'other-env') })]) {
    const file = f.read('.studio/AGENTS.md')
    assert.equal(file.editableText, false)
    assert.throws(() =>
      f.save({
        path: '.studio/AGENTS.md',
        revision: file.revision,
        text: 'bad',
      }),
    )
    assert.throws(() => f.remove({ path: '.studio', directory: true }))
    assert.throws(() => f.save({ path: '.studio/new.txt', text: 'bad' }))
  }
  fs.mkdirSync(join(opts.root, 'sub/Demo.cx'))
  const task = { path: 'sub/Demo.cx/tasks.json', text: '[]' }
  assert.throws(() => locked.save(task))
  files.save(task)
  assert.throws(() => files.save(task))
  assert.equal(files.read(task.path).text, '[]')
})
test('Directory archives apply export filters and retain empty folders', async (t) => {
  const { directoryArchive } = await import('../../packages/services/projects.mjs')
  const { unzipSync } = await import('fflate')
  const opts = fixture(t),
    files = filesystem(opts)
  fs.mkdirSync(join(opts.root, 'docs/empty'), { recursive: true })
  for (const file of ['note.txt', '.env', 'data.studio-ref', 'token.key'])
    fs.writeFileSync(join(opts.root, 'docs', file), 'sample')
  const archive = unzipSync(
    directoryArchive(
      {
        ...files,
        filter: (slot, path) => {
          assert.equal(slot, 'file.beforeExport')
          assert.equal(path, 'docs/note.txt')
          return Buffer.from('masked')
        },
      },
      'docs',
    ),
  )
  assert.deepEqual(Object.keys(archive).sort(), ['empty/', 'note.txt'])
  assert.equal(Buffer.from(archive['note.txt']).toString(), 'masked')
  assert(unzipSync(directoryArchive(files, ''))['docs/note.txt'])
  assert.throws(() => directoryArchive(files, 'bad\0path'))
  fs.symlinkSync('note.txt', join(opts.root, 'docs/link'))
  assert.throws(() => directoryArchive(files, 'docs'))
})
test('Project exchange preserves assets and rejects damaged packages and collisions', async (t) => {
  const { exchange } = await import('../../packages/services/projects.mjs')
  const opts = fixture(t),
    files = filesystem(opts)
  const { template } = await import('../../plugins/canvas/src/model.ts')
  const canvasFormat = JSON.parse(fs.readFileSync('plugins/canvas/package.json')).studio.portable
  // A third-party portable format can still require a separate document entry.
  const format = {...canvasFormat,entry:'index.mdx',entryExtensions:['.mdx'],metadata:{...canvasFormat.metadata,entryField:'entry'}}
  fs.mkdirSync(join(opts.root, 'Localized.cx/docs'), { recursive: true })
  const manifest = join(opts.root, 'Localized.cx/index.json')
  const declare = (entry) => fs.writeFileSync(manifest, JSON.stringify({version:1,project:{entry}}))
  declare('./docs/home.mdx')
  for (const name of ['home.mdx', 'home-en.mdx', 'home-zh.mdx'])
    fs.writeFileSync(join(opts.root, 'Localized.cx/docs', name), name)
  const archive = Buffer.from(exchange(files, 'Localized.cx', format))
  exchange(files, 'Languages.cx', format, archive, [
    { identify: { anyFiles: ['index.mdx'] } },
  ])
  assert.equal(files.read('Languages.cx/docs/home-zh.mdx').text, 'home-zh.mdx')
  assert.equal(JSON.parse(files.read('Languages.cx/index.json').text).project.entry, './docs/home.mdx')
  assert.throws(() =>
    exchange(files, 'Other.cx', format, archive, [{ identify: { anyFiles: ['other.txt'] } }]),
  )
  declare('../docs/home.mdx')
  assert.throws(() => exchange(files, 'Localized.cx', format))
  const jsx = {
    'index.json': { version: 1, project:{entry:'./index.jsx'} },
    'index.jsx': 'export default () => null',
  }
  files.save({ path: 'React.cx', directory: true, text: '', template: jsx })
  assert.throws(() => exchange(files, 'React.cx', format))
  fs.writeFileSync(join(opts.root, 'React.cx/index.json'), JSON.stringify({version:1,project:{entry:'./index.mdx'}}))
  fs.writeFileSync(join(opts.root, 'React.cx/index.mdx'), "import Example from './index.jsx'\n\n<Example />")
  const react = Buffer.from(exchange(files, 'React.cx', format))
  exchange(files, 'ReactCopy.cx', format, react)
  exchange(files, 'Upper.CX', format, react)
  assert(exchange(files, 'Upper.CX', format).length > 0)
  assert.equal(files.read('ReactCopy.cx/index.jsx').text, jsx['index.jsx'])
  files.save({ path: 'Demo.cx', directory: true, text: '', template })
  fs.mkdirSync(join(opts.root, 'Demo.cx/empty'))
  fs.writeFileSync(join(opts.root, 'Demo.cx/.env'), 'private')
  const bytes = Buffer.from(exchange(files, 'Demo.cx', canvasFormat))
  fs.mkdirSync(join(opts.root, 'target'))
  exchange(files, 'target/Copy.cx', canvasFormat, bytes)
  assert(fs.existsSync(join(opts.root, 'target/Copy.cx/index.json')))
  assert(!fs.existsSync(join(opts.root, 'Copy.cx')))
  exchange(files, 'Copy.cx', canvasFormat, bytes)
  assert(!fs.existsSync(join(opts.root, 'Copy.cx/.env')))
  assert(fs.existsSync(join(opts.root, 'Copy.cx/empty')))
  assert.notEqual(
    JSON.parse(files.read('Demo.cx/index.json').text).project.id,
    JSON.parse(files.read('Copy.cx/index.json').text).project.id,
  )
  assert.throws(() => exchange(files, 'Copy.cx', canvasFormat, bytes))
  bytes[70] ^= 1
  assert.throws(() => exchange(files, 'Broken.cx', canvasFormat, bytes))
  assert(!fs.existsSync(join(opts.root, 'Broken.cx')))
})
test('CLI enforces single explorer selection and checks tools', async (t) => {
  const { root } = fixture(t)
  const { main } = await import('../../packages/cli/main.mjs')
  const { toolsFor } = await import('../../packages/services/tools.mjs')
  const { valid } = await import('../../packages/contracts/index.mjs')
  const child = join(root, 'child')
  fs.mkdirSync(child)
  const env = environment({ root: child, home: join(child, '.studio') })
  await assert.rejects(main(['doctor', '--child', 'child', '-w', root]), {
    code: 'ERR_PARSE_ARGS_UNKNOWN_OPTION',
  })
  assert(!fs.existsSync(join(root, '.studio')))
  fs.writeFileSync(join(root, 'example'), 'never execute', { mode: 0o700 })
  assert.deepEqual(
    toolsFor({ tools: ['example', 'missing'] }, root).map((t) => t.available),
    [true, false],
  )
  assert.throws(() =>
    valid(
      {
        id: 'demo',
        type: 'plugin',
        apiVersion: 1,
        version: '1.0.0',
        tools: ['../test'],
      },
      'plugin',
    ),
  )
})
test('ZIP operations reject traversal, collisions and read-only writes', async (t) => {
  const { archiveOperation } = await import('../../packages/services/projects.mjs')
  const { zipSync } = await import('fflate')
  const opts = fixture(t),
    files = filesystem(opts)
  const run = (action, path, name) => archiveOperation(files, { action, path, name })
  fs.mkdirSync(join(opts.root, 'docs/assets/empty'), { recursive: true })
  files.save({ path: 'docs/assets/a.txt', text: 'hello'.repeat(100) })
  const zip = run('compress', 'docs/assets', 'test.zip')
  assert.equal(zip, 'docs/test.zip')
  assert.throws(() => run('compress', 'docs/assets', 'test.zip'))
  assert.throws(() => archiveOperation(files, { action: 'extract', path: zip }, true))
  run('extractFolder', zip)
  assert(fs.statSync(join(opts.root, 'docs/test/empty')).isDirectory())
  assert.equal(files.read('docs/test/a.txt').text, 'hello'.repeat(100))
  run('extract', zip)
  assert.equal(files.read('docs/a.txt').text, 'hello'.repeat(100))
  assert.throws(() => run('extract', zip))
  for (const key of ['../escape', '.studio/settings', 'a.txt']) {
    fs.writeFileSync(
      join(opts.root, zip),
      zipSync({ 'first.txt': Buffer.from('ok'), [key]: Buffer.from('bad') }),
    )
    assert.throws(() => run('extract', zip))
    assert(!fs.existsSync(join(opts.root, 'docs/first.txt')))
  }
  assert.equal(files.read('docs/a.txt').text, 'hello'.repeat(100))
})

test('Authorized service activation and revocation preserve filters', async (t) => {
  const { serverProviders } = await import('../../packages/services/providers.mjs')
  const opts = fixture(t)
  const catalog = environment(opts).productCatalog()
  const providers = await serverProviders(catalog, opts)
  const route = providers.routes.get('/vault')
  assert(route && !route.active)
  const count = providers.filters.length
  assert(count && providers.filters.some((row) => row.slot === 'file.guard'))
  providers.refresh([{ id: route.id, active: true, official: false }])
  assert(!route.active)
  const active = [{ id: route.id, active: true }]
  providers.bind(active[0])
  providers.refresh(active)
  assert(route.active)
  let disposed = 0
  const dispose = route.dispose
  route.dispose = () => {
    disposed++
    dispose()
  }
  providers.refresh([])
  providers.refresh([])
  assert(!route.active)
  assert.equal(disposed, 1)
  providers.refresh(active)
  assert.equal(providers.filters.length, count)
  providers.refresh([])
  await assert.rejects(
    serverProviders({ missing: { id: 'missing', server: { endpoint: '/missing' } } }, opts),
  )
})

test('Project discovery requires valid root markers and preserve existing text', async (t) => {
  const opts = fixture(t)
  const env = environment(opts)
  const lock = env.load()
  const file = join(opts.root, 'AGENTS.md')
  const begin = '<!-- studio:begin -->',
    end = '<!-- studio:end -->'
  fs.mkdirSync(join(opts.root, 'child'))
  const child = join(opts.root, 'child/AGENTS.md')
  fs.writeFileSync(child, begin + end)
  const app = await serve(opts, env, 0, true)
  t.after(() => {
    app.server.closeAllConnections()
    app.server.close()
  })
  const token = (await (await fetch(app.url)).text()).match(/name="studio" content="([^"]+)"/)[1]
  async function call(op, args) {
    const response = await fetch(app.url + '/api', {
      method: 'POST',
      headers: { origin: app.url, 'x-studio': token },
      body: JSON.stringify({ op, args }),
    })
    return response.json()
  }
  const connected = async () => (await call('bootstrap')).value.discoveryConnected
  assert.equal(await connected(), false)
  assert.match((await call('skillText', { id: 'canvas' })).value, /index.json/)
  assert.equal((await call('bootstrap')).value.skills, undefined)
  assert(
    (
      await call('toggle', {
        type: 'skill',
        id: 'studio-document',
        enabled: false,
      })
    ).error,
  )
  assert((await call('connectDiscovery', {})).error)
  assert(!fs.existsSync(file))
  const discovery = args => call('connectDiscovery', args)
  assert.equal((await call('bootstrap')).value.askDiscovery, true)
  const catalog = (await discovery({ action: 'inspect' })).value
  assert(catalog.guides.every(g => !g.enabled))
  assert.deepEqual(catalog.guides.map(g => g.id).sort(), ['canvas', 'sitenera', 'studio'])
  assert((await discovery({action:'preview', id:'layout', enabled:true})).error)
  assert(catalog.guides.find(g => g.id === 'canvas').paths.includes('references/views.md'))
  const change = { id:'canvas', enabled:true }
  const preview = (await discovery({ action:'preview', ...change })).value
  assert(!preview.text.includes('studio extension resolve'))
  assert(!fs.existsSync(file))
  const apply = {action:'apply', ...change, confirmed:true, token:preview.token}
  assert((await discovery({...apply, id:'studio'})).error)
  fs.writeFileSync(file, 'concurrent edit')
  assert((await discovery(apply)).error)
  assert.equal(fs.readFileSync(file,'utf8'),'concurrent edit')
  fs.unlinkSync(file)
  const connect = async () => {
    const input = {id:'studio', enabled:true}
    const plan = await discovery({action:'preview', ...input})
    if (plan.error) return plan
    return discovery({action:'apply', ...input, confirmed:true, token:plan.value.token})
  }
  fs.symlinkSync(child, file)
  assert.equal(await connected(), false)
  assert((await connect()).error)
  fs.unlinkSync(file)
  for (const text of [begin, end, end + begin, begin + begin + end]) {
    fs.writeFileSync(file, text)
    assert.equal(await connected(), false)
    assert((await connect()).error)
    assert.equal(fs.readFileSync(file, 'utf8'), text)
  }
  fs.writeFileSync(file, 'Project rules\r\n')
  assert.equal(await connected(), false)
  assert((await connect()).value)
  assert.equal(await connected(), true)
  assert.match((await call('skillText', { id: 'canvas' })).value, /index.json/)
  const body = fs.readFileSync(file, 'utf8')
  assert(body.startsWith('Project rules\r\n'))
  await connect()
  assert.equal(fs.readFileSync(file, 'utf8'), body)
  assert.deepEqual(env.load(), lock)
})

test('Discovery rejects filtered and read-only writes', async (t) => {
  const { connectDiscovery } = await import('../../packages/services/skill-guide.mjs')
  const opts = fixture(t)
  const path = join(opts.root, 'AGENTS.md')
  fs.writeFileSync(path, 'Project rules')
  const filters = [{ slot: 'file.beforeWrite', match: () => true, apply: () => 'Filtered' }]
  assert.throws(() => connectDiscovery(filesystem({ ...opts, filters }), opts.root), /cancel/i)
  assert.throws(() => connectDiscovery(filesystem({ ...opts, readonly: true }), opts.root))
  assert.equal(fs.readFileSync(path, 'utf8'), 'Project rules')
})

test('Discovery preserves CRLF and rejects concurrent edits', async t => {
  const {connectDiscovery,guideRevision} = await import('../../packages/services/skill-guide.mjs')
  const opts=fixture(t), files=filesystem(opts), file=join(opts.root,'AGENTS.md')
  fs.writeFileSync(file,'prefix\r\n<!-- studio:begin -->\r\nold\r\n<!-- studio:end -->\r\nsuffix')
  const revision=guideRevision(files)
  connectDiscovery(files,opts.root,{revision})
  const result=fs.readFileSync(file,'utf8')
  assert(!result.replaceAll('\r\n','').includes('\n'))
  assert(result.startsWith('prefix') && result.endsWith('suffix'))
  assert.throws(()=>connectDiscovery(files,opts.root,{revision}),/changed/)
})

test('Startup refreshes valid root indexes without following links', async (t) => {
  const opts = fixture(t)
  const env = environment(opts)
  const guide = join(opts.root, 'AGENTS.md')
  const child = join(opts.root, 'child')
  fs.mkdirSync(child)
  const nested = join(child, 'AGENTS.md')
  const stale = '<!-- studio:begin -->\nold\n<!-- studio:end -->'
  fs.writeFileSync(nested, stale)
  const start = async (flags = {}) => {
    const app = await serve({ ...opts, ...flags }, env, 0, true)
    try {
      assert((await fetch(app.url + '/instance')).ok)
    } finally {
      app.server.closeAllConnections()
      await new Promise((resolve) => app.server.close(resolve))
    }
    assert.equal(fs.readFileSync(nested, 'utf8'), stale)
  }
  await start()
  assert(!fs.existsSync(guide))
  fs.symlinkSync(nested, guide)
  await start()
  assert(fs.lstatSync(guide).isSymbolicLink())
  fs.unlinkSync(guide)
  for (const text of [
    'user rules',
    '<!-- studio:begin -->',
    stale + stale,
    '<!-- studio:end --><!-- studio:begin -->',
  ]) {
    fs.writeFileSync(guide, text)
    await start()
    assert.equal(fs.readFileSync(guide, 'utf8'), text)
  }
  fs.writeFileSync(guide, stale)
  await start({ preview: true })
  assert.equal(fs.readFileSync(guide, 'utf8'), stale)
  const selection = join(opts.home, 'skills.json')
  assert(!fs.existsSync(selection))
  fs.mkdirSync(opts.home,{recursive:true})
  fs.writeFileSync(selection, '{broken')
  await start()
  assert.match(fs.readFileSync(guide, 'utf8'), /studio extension list/)
  assert.equal(fs.readFileSync(selection, 'utf8'), '{broken')
})

test('Idle permission probes retire without interrupting stateful plugin generations', async (t) => {
  const host = pool()
  t.after(() => host.close())
  const code = 'let count=0; function execute(){return ++count}'
  const probe = (id) => host.run(id, code, { kind: 'service' }, true)
  await probe('temporary')
  const old = host.children.get('temporary').child
  await probe('stateful')
  assert.equal(await host.run('stateful', code, { kind: 'command' }), 2)
  assert.equal(await probe('stateful'), 3)
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Idle host was not released')), 9000)
    old.once('exit', () => {
      clearTimeout(timer)
      resolve()
    })
  })
  assert(!host.children.has('temporary'))
  assert.equal(await probe('temporary'), 1)
  assert.equal(await probe('stateful'), 4)
})

test('Git browsing, custom read-only names and explicit removal of protection', async (t) => {
  const opts = fixture(t)
  let rules
  const files = filesystem({ ...opts, fileRules: () => rules })
  const dir = join(opts.root, 'repo/.git/refs')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(join(dir, 'branch'), 'example')
  fs.writeFileSync(join(opts.root, 'notes'), 'text')
  const path = 'repo/.git/refs/branch'
  assert.equal(files.list('repo')[0].readOnly, false)
  assert.equal(files.read(path).editableText, true)
  files.save({ path: 'repo/.git/new', text: 'sample' })
  assert.throws(() => files.remove({ path, directory: false }), /Deletion protected: repo\/\.git$/)
  assert.throws(() => files.remove({ path: 'repo', directory: true }), /Deletion protected: repo\/\.git$/)
  rules = { directories: '.git', deletionDirectories: '' }
  const [git] = files.list('repo')
  assert.equal(git.blocked, false)
  assert.equal(git.readOnly, true)
  assert.equal(files.list('repo/.git/refs')[0].readOnly, true)
  const original = files.read(path)
  assert.equal(original.text, 'example')
  assert.equal(original.editableText, false)
  assert.throws(() => files.save({ path, text: 'new', revision: original.revision }))
  assert.throws(() => files.save({ path: 'repo/.git/new', text: '' }))
  assert.throws(() => files.remove({ path: 'repo', directory: true }))
  assert.throws(() => files.rename({ path: 'repo', name: 'other' }))
  assert.throws(() => files.remove({ path: 'repo/.git', directory: true }))
  assert.deepEqual(await files.search('branch'), [])
  assert.equal((await files.overview()).count, 1)
  rules = { directories: 'docs， Refs', files: 'NOTES', deletionDirectories: '' }
  assert.throws(() => files.remove({ path: 'notes', directory: false }))
  assert.throws(() => files.remove({ path: 'repo/.git', directory: true }))
  rules = { directories: '', files: '', deletionDirectories: '' }
  assert.equal(files.read(path).editableText, true)
  assert.deepEqual(await files.search('branch'), [])
  await assert.rejects(files.search('branch', { scope: 'repo/.git/refs' }))
  assert.throws(() => files.locate('.env'))
  files.remove({ path: 'repo/.git', directory: true })
  assert.equal(fs.existsSync(dir), false)
})

test('Search and indexing exclusions have independent defaults, scopes and file types', async t => {
  const opts = fixture(t)
  let rules = { directories: '.git' }
  const files = filesystem({ ...opts, fileRules: () => rules })
  for (const name of ['.git', 'node_modules', '.studio-trash', 'out', 'temp']) {
    fs.mkdirSync(join(opts.root, name))
    fs.writeFileSync(join(opts.root, name, 'sample'), 'test')
  }
  for (const name of ['.DS_Store', 'Thumbs.db', 'one', 'two'])
    fs.writeFileSync(join(opts.root, name), 'test')
  const paths = async q => (await files.search(q)).map(item => item.path).sort()
  assert.deepEqual(await paths('sample'), ['out/sample', 'temp/sample'])
  assert.deepEqual(await paths('Thumbs'), [])
  assert.equal((await files.overview()).count, 4)
  rules = {
    searchDirectories: 'OUT，temp', searchFiles: 'one',
    indexDirectories: 'temp', indexFiles: 'two, sample',
  }
  assert.deepEqual(await paths('sample'), ['.git/sample', '.studio-trash/sample', 'node_modules/sample'])
  await assert.rejects(files.search('sample', { scope: 'out' }))
  assert.deepEqual(await paths('one'), [])
  assert.deepEqual(await paths('two'), ['two'])
  assert.equal((await files.overview()).count, 3)
  assert.equal(files.read('.git/sample').editableText, true)
  assert.equal(files.read('one').text, 'test')
  rules = { searchDirectories: '', searchFiles: '', indexDirectories: '', indexFiles: '' }
  assert.equal((await files.overview()).count, 9)
  assert.equal((await paths('sample')).length, 5)
  assert.equal((await files.search('sample', { scope: '.git' })).length, 1)
  assert.throws(() => files.locate('.env'))
})

test('New files and folders use only the matching kind of read-only rule', t => {
  const opts = fixture(t)
  const files = filesystem({ ...opts, fileRules: () => ({ directories: 'out', files: 'log' }) })
  assert.throws(() => files.save({ path: 'out', directory: true, text: '' }))
  assert.throws(() => files.save({ path: 'log', text: '' }))
  files.save({ path: 'out', text: 'allowed' })
  files.save({ path: 'log', directory: true, text: '' })
  assert.equal(files.read('out').editableText, true)
  assert.throws(() => files.save({ path: 'log/log', text: '' }))
  files.transfer({ path: 'out', target: 'log/out' })
  assert.equal(files.read('log/out').text, 'allowed')
  assert.throws(() => files.rename({ path: 'log/out', name: 'log' }))
  assert.throws(() => files.writeTarget('new/out/file'))
  assert.doesNotThrow(() => files.writeTarget('new/log/file'))
})

test('Search and overview skip excluded entries before reading file headers', async t => {
  const opts = fixture(t)
  const checked = []
  const files = filesystem({
    ...opts,
    fileRules: () => ({ searchFiles: 'one', indexFiles: 'two' }),
    filters: [{ slot: 'file.guard', match: () => true, apply(path) { checked.push(path) } }],
  })
  for (const name of ['one', 'two']) fs.writeFileSync(join(opts.root, name), 'text')
  await files.search('two')
  assert.deepEqual(checked, [join(opts.root,'two')])
  checked.length = 0
  await files.overview()
  assert(!checked.includes(join(opts.root,'two')))
  assert(checked.includes(join(opts.root,'one')))
})

test('Absolute and relative paths share versions across directories and empty windows', (t) => {
  const opts = fixture(t)
  const cwd = join(opts.root,'A')
  const peer = join(opts.root,'B')
  fs.mkdirSync(cwd)
  fs.mkdirSync(peer)
  const path = join(peer,'report #1.txt')
  const files = filesystem({...opts, root:cwd})
  const empty = filesystem({...opts, root:'', detached:true})
  const relative = '../B/report #1.txt'
  files.save({path:relative,text:'first'})
  const filtered = filesystem({...opts, root:cwd,filters:[{
    slot:'file.afterRead',match:name=>name===path,apply:(_,value)=>({...value,text:'masked'})
  }]})
  assert.equal(filtered.read(relative).text,'masked')
  assert.equal(filtered.read(path).text,'masked')
  const first = empty.read(path)
  assert.deepEqual(files.read(relative),first)
  assert.equal(files.list('../B')[0].path,path)
  assert.equal(empty.list(peer)[0].path,path)
  assert.throws(()=>empty.read(relative),/DIRECTORY_REQUIRED/)
  empty.save({path,revision:first.revision,text:'second'})
  assert.throws(()=>files.save({path:relative,revision:first.revision,text:'old'}),/modified/)
  assert.throws(()=>filesystem({...opts,root:cwd,readonly:true}).save({path,text:'no'}),/Read-only/)
  fs.symlinkSync(peer,join(cwd,'alias'))
  assert.throws(()=>files.read(join(cwd,'alias','report #1.txt')),/links/)
  assert.throws(()=>empty.read(join(opts.home,'config.json')),/Protected/)
  assert.throws(()=>files.save({path:join(peer,'.env'),text:'no'}),/Protected/)
  files.transfer({path,target:'copy.txt'})
  assert.equal(files.read('copy.txt').text,'second')
  const renamed = empty.rename({path,name:'renamed.txt'})
  assert.equal(renamed,join(peer,'renamed.txt'))
  empty.remove({path:renamed,directory:false})
  assert(!fs.existsSync(renamed))
})

test('Development reads compiled defaults without replacing user links', t => {
  const opts = fixture(t)
  const env = environment({...opts, dev:true})
  fs.mkdirSync(join(opts.home,'plugins'), {recursive:true})
  const alias = join(opts.home,'plugins/layout')
  fs.symlinkSync(opts.root, alias)
  assert.equal(env.inspect().find(r => r.id === 'layout').path, join(base,'dist/plugins/layout'))
  assert(fs.lstatSync(alias).isSymbolicLink())
  assert(!fs.existsSync(env.lock))
})

test('Third party guide summaries are opt-in, versioned, independent and pruned on disable', async t => {
  const {guideCatalog, proactiveCatalog} = await import('../../packages/cli/extension-query.mjs')
  const {connectDiscovery, discoveryState} = await import('../../packages/services/skill-guide.mjs')
  const opts = fixture(t)
  const files = filesystem(opts)
  const path = join(opts.root, 'AGENTS.md')
  const vendor = join(opts.root,'vendor')
  fs.mkdirSync(join(vendor,'skill/docs/deep'), {recursive:true})
  const row = {id:'vendor',type:'plugin',active:true,path:vendor,
    meta:{skill:'skill/SKILL.md',resources:['skill/docs/deep/topic.md','skill/docs/deep/topic.zh.md']}}
  const catalog = () => proactiveCatalog([row],'en')
  const entry = description => fs.writeFileSync(join(vendor,row.meta.skill),
    '---\ndescription: ' + description + '\n---\n\n# Do not inject the guide body')
  entry('Edit store themes')
  assert.equal(guideCatalog([row], 'en')[1].id, 'vendor')
  assert.equal(catalog().length, 1)
  const { resources } = await import('../../packages/services/extension-resources.mjs')
  assert.throws(() => resources({ proactiveSkill:true }), /Invalid proactive skill/)
  assert.throws(() => resources({ ...row.meta, proactiveSkill:'true' }), /Invalid proactive skill/)
  row.meta.proactiveSkill = true
  fs.writeFileSync(path,'Existing instructions\r\n')
  const change = {id:'vendor',enabled:true}
  const preview = connectDiscovery(files,opts.root,{...change,catalog:catalog(),preview:true})
  assert(!fs.readFileSync(path,'utf8').includes('studio'))
  const apply = () => connectDiscovery(files,opts.root,{...change,catalog:catalog(),token:preview.token})
  entry('Changed summary')
  assert.throws(apply,/changed/)
  entry('Bad <!-- tag -->')
  assert.throws(apply,/unavailable/)
  entry('Edit store themes')
  apply()
  const state = discoveryState(filesystem({...opts, readonly:true}), opts.root, catalog())
  assert.deepEqual(state.guides.map(g=>g.enabled),[false,true])
  assert.deepEqual(state.guides[1].paths,['docs/deep/topic.md'])
  assert.match(state.actual,/Edit store themes/)
  assert.doesNotMatch(state.actual,/Do not inject|studio extension resolve/)
  row.active = false
  assert.equal(catalog().length, 1)
  row.active = true
  row.meta.proactiveSkill = false
  assert.equal(catalog().length, 1)
  connectDiscovery(files,opts.root,{connect:false,catalog:catalog()})
  assert.equal(fs.readFileSync(path,'utf8'),'Existing instructions\r\n')
})

test('A failed catalog refresh cannot cache an empty workbench', async t => {
  const opts = fixture(t)
  const env = environment(opts)
  let generation = 0
  let failure = ''
  const service = {
    ...env,
    load: () => ({ ...env.load(), generation }),
    productCatalog() {
      const catalog = env.productCatalog()
      if (failure === 'missing') return {}
      if (failure === 'view') catalog.layout.view = 'missing-refresh-fixture.html'
      return catalog
    },
  }
  const app = await serve(opts, service, 0, true)
  t.after(() => { app.server.closeAllConnections(); app.server.close() })
  const html = await (await fetch(app.url)).text()
  const token = html.match(/name="studio" content="([^"]+)"/)[1]
  async function bootstrap() {
    const response = await fetch(app.url + '/api', {
      method: 'POST', headers: { origin: app.url, 'x-studio': token },
      body: JSON.stringify({ op: 'bootstrap' }),
    })
    return response.json()
  }
  const first = (await bootstrap()).value
  assert(first.plugins.some(p => p.id === 'layout' && p.active))
  for (const fault of ['view', 'missing']) {
    generation++
    failure = fault
    const broken = await bootstrap()
    failure = ''
    const recovered = (await bootstrap()).value
    assert.deepEqual(recovered.plugins.map(p => p.id), first.plugins.map(p => p.id))
    assert(broken.error)
    assert(recovered.plugins.some(p => p.id === 'layout' && p.active))
  }
})
