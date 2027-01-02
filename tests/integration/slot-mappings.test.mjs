import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { validateDescriptors, descriptor } from '../../packages/contracts/descriptors.mjs'
const result = await build({
  entryPoints: ['packages/core/index.ts'],
  bundle: true,
  format: 'esm',
  write: false,
})
const { Registry, protectedOwner } = await import(
  'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
)
const policy = {
  id: 'sample.panel',
  mode: 'single',
  selectable: true,
  mapping: { key: 'data.kind' },
}
test('Only exclusive slots support per-type selection', () => {
  const manifest = (slot) => ({ exposes: { slots: [slot] } })
  validateDescriptors(manifest(policy))
  assert.deepEqual(descriptor(manifest(policy)).exposedSlots, [policy])
  for (const invalid of [
    { multiple: true },
    { mode: 'multiple' },
    { id: 'file.afterRead' },
    { mapping: { key: '__proto__.name' } },
  ])
    assert.throws(() => validateDescriptors(manifest({ ...policy, ...invalid })))
})
test('Explicit choice, defaults, deactivation, owner identity and fallback', () => {
  const reg = new Registry(),
    slot = policy.id
  reg.define(policy)
  const add = (id, role, extra = {}) =>
    reg.add({ id, slot, owner: id, role, view: () => id, ...extra })
  add('editor', 'editor')
  const removeThird = add('third', 'primary', { order: -100 })
  add('native', 'primary', { [protectedOwner]: 'native' })
  const remove = add('map', 'alternative', { condition: { 'data.kind': 'a' } })
  const saved = { owner: 'map', id: 'map' }
  const options = { [JSON.stringify([slot, 'a'])]: saved }
  const get = (prefs, request) =>
    reg.resolve(slot, { data: { kind: 'a' } }, prefs, request).current.id
  assert.equal(get(), 'third')
  assert.equal(get(options), 'map')
  const ctx = { data: { kind: 'a' } }
  assert.equal(reg.resolve(slot, ctx, options).reason, 'preference')
  assert.equal(
    reg.resolve(slot, ctx, options, { owner: 'editor', id: 'editor' }).reason,
    'explicit',
  )
  assert.ok(reg.resolve(slot, ctx).diagnostics.includes('multiplePrimary'))
  assert.equal(get(options, { owner: 'editor', id: 'editor' }), 'editor')
  assert.equal(get(options, { owner: 'wrong', id: 'editor' }), 'map')
  assert.equal(reg.resolve(slot, { data: { kind: 'b' } }, options).choices.length, 3)
  remove()
  assert.equal(get(options), 'third')
  const off = add('map', 'alternative', { owner: 'other' })
  assert.equal(get(options), 'third')
  off()
  add('map', 'alternative')
  assert.equal(get(options), 'map')
  assert.equal(reg.get(slot, { data: { kind: 'a' } }).length, 4)
  removeThird()
  assert.equal(get(), 'native')
})

test('Two independent plugins can share a viewer ID without sharing the selection', () => {
  const reg = new Registry()
  reg.define(policy)
  const row = { id: 'preview', title: 'Preview', slot: policy.id, view: () => null }
  reg.add({ ...row, owner: 'one' })
  reg.add({ ...row, owner: 'two' })
  assert.throws(() => reg.add({ ...row, owner: 'two' }))
  const pick = { owner: 'two', id: 'preview' }
  const result = reg.resolve(policy.id, { data: { kind: 'a' } }, {}, pick)
  assert.equal(result.current.owner, 'two')
  assert.equal(new Set(result.choices.map(result.label)).size, 2)
  assert.equal(
    reg.resolve(policy.id, { data: { kind: 'a' } }, { [result.token]: pick }).current.owner,
    'two',
  )
})
test('Malformed resource declarations fail before registration', async () => {
  const { validateContributions } = await import('../../packages/contracts/contributions.mjs')
  const validate = (match) =>
    validateContributions({
      id: 'sample',
      contributes: { slots: [{ slot: 'resource.views', id: 'demo', match }] },
    })
  assert.throws(() => validate({ dir: false, extensions: '.md' }))
  assert.doesNotThrow(() => validate({ dir: false, extensions: ['.md'] }))
})

test('Updating a mapping preserves other types and rejects mismatched viewers', async (t) => {
  const fs = await import('node:fs')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const { environment } = await import('../../packages/services/environment.mjs')
  const { serve } = await import('../../packages/server/index.mjs')
  const { hash } = await import('../../packages/services/files.mjs')
  const old = process.env.HOME
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'mapping-'))
  process.env.HOME = temp
  t.after(() => {
    if (old === undefined) delete process.env.HOME
    else process.env.HOME = old
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const root = join(temp, 'explorer')
  fs.mkdirSync(root)
  const opts = { root, home: join(root, '.studio') }
  const env = environment(opts)
  const app = await serve(opts, env, 0, true)
  t.after(() => {
    app.server.closeAllConnections()
    app.server.close()
  })
  const html = await (await fetch(app.url)).text()
  const auth = html.match(/name="studio" content="([^"]+)"/)[1]
  const key = (type, dir = false) => JSON.stringify(['resource.views', dir, type])
  async function change(type, id, dir = false, owner = 'files') {
    const response = await fetch(app.url + '/api', {
      method: 'POST',
      headers: { origin: app.url, 'x-studio': auth },
      body: JSON.stringify({
        op: 'config',
        args: {
          key: 'slotAssociations',
          value: { token: key(type, dir), choice: id ? { owner, id } : null },
        },
      }),
    })
    const result = await response.json()
    if (!response.ok) throw Error(result.error)
    return result.value
  }
  const api = async (op, args = {}) => {
    const response = await fetch(app.url + '/api', {
      method: 'POST',
      headers: { origin: app.url, 'x-studio': auth },
      body: JSON.stringify({ op, args }),
    })
    const result = await response.json()
    if (!response.ok) throw Error(result.error)
    return result.value
  }
  fs.mkdirSync(join(root, 'empty.cx'))
  fs.mkdirSync(join(root, 'valid.CX'))
  fs.writeFileSync(join(root, 'valid.CX','index.json'),JSON.stringify({version:1,project:{id:'demo',title:'Demo'},canvas:{nodes:[]},board:{cards:[]}}))
  fs.writeFileSync(join(root, 'valid.CX', 'index.mdx'), '# Demo')
  fs.writeFileSync(join(root, 'file.cx'), 'vector')
  const projects = async () =>
    (await api('search', { query: '.cx', kind: 'project' })).map((i) => i.path)
  const entries = await api('list')
  assert.equal(entries.find((i) => i.name === 'empty.cx').projectState, 'directory')
  assert.equal(entries.find((i) => i.name === 'file.cx').projectType, undefined)
  assert.equal(entries.find((i) => i.name === 'valid.CX').projectType, 'canvas:canvas')
  assert.deepEqual(await projects(), ['valid.CX'])
  const paths = async (query, options = {}) =>
    (await api('search', { query, ...options })).map((r) => r.path).sort()
  assert.equal(entries.find((i) => i.name === 'valid.CX').presentation, 'package')
  // CX delegates Markdown children, while assets and unlisted directories stay private to the project.
  fs.writeFileSync(join(root, 'valid.CX', 'internal.txt'), 'internal')
  fs.mkdirSync(join(root, 'valid.CX', 'assets'))
  fs.writeFileSync(join(root, 'valid.CX', 'assets', 'hidden.md'), 'hidden')
  assert.deepEqual(await paths('valid'), ['valid.CX', 'valid.CX/index.mdx'])
  assert.deepEqual(await paths('internal.txt'), [])
  assert.deepEqual(await paths('hidden.md'), [])
  assert.deepEqual(await paths('.cx', { kind: 'openable' }), ['file.cx', 'valid.CX', 'valid.CX/index.mdx'])
  assert.deepEqual(await paths('.cx', { kind: 'directory' }), ['empty.cx'])
  assert.deepEqual(await paths('index.mdx'), ['valid.CX/index.mdx'])
  assert.deepEqual(await paths('index.mdx', { mode: 'filesystem' }), ['valid.CX/index.mdx'])
  assert.deepEqual(await paths('index.mdx', { scope: 'valid.CX' }), ['valid.CX/index.mdx'])
  fs.mkdirSync(join(root, 'valid.CX', 'Manual.mx'))
  fs.writeFileSync(join(root, 'valid.CX', 'Manual.mx', 'de.md'), '# Handbuch')
  fs.writeFileSync(join(root, 'valid.CX', 'Manual.mx', 'private.txt'), 'private')
  assert.deepEqual(await paths('de.md'), ['valid.CX/Manual.mx/de.md'])
  assert.deepEqual(await paths('private.txt'), [])
  await assert.rejects(paths('valid', { mode: 'invalid' }))
  for (const [dir, id] of [[true, 'folder-browser'], [false, 'basic-file']]) {
    const mappings = await change('*', id, dir, 'explorer')
    assert.equal(mappings[key('*', dir)].id, id)
    await assert.rejects(change('*', id, !dir, 'explorer'))
    await change('*', null, dir)
  }
  await assert.rejects(change('*', 'text-editor'))
  const { folders } = await api('overview', { foldersOnly: true })
  assert.deepEqual(
    folders.filter((i) => i.project).map((i) => i.path),
    ['valid.CX'],
  )
  await assert.rejects(
    api('chooseProject', { path: 'file.cx', projectType: 'canvas:canvas' }),
  )
  await assert.rejects(
    api('chooseProject', { path: 'empty.cx', projectType: 'canvas:canvas' }),
  )
  fs.renameSync(join(root, 'valid.CX', 'index.mdx'), join(root, 'valid.CX', 'notes.txt'))
  // The project query matches the full path, including a separately recognized child.
  assert.deepEqual((await projects()).sort(), ['valid.CX', 'valid.CX/Manual.mx'])
  fs.renameSync(join(root, 'valid.CX','index.json'),join(root,'valid.CX','other.json'))
  assert.deepEqual(await projects(), ['valid.CX/Manual.mx'])
  await assert.rejects(change('.cx', 'canvas', false, 'canvas'))
  await assert.rejects(change('.cx', 'canvas', 'true', 'canvas'))
  await assert.rejects(change('.md', 'markdown', true))
  const project = await change('.cx', 'canvas', true, 'canvas')
  assert.equal(project[key('.cx', true)].id, 'canvas')
  await change('.cx', null, true)
  await change('.md', 'markdown')
  const both = await change('.svg', 'text-editor')
  assert.equal(both[key('.md')].id, 'markdown')
  assert.equal(both[key('.svg')].id, 'text-editor')
  await assert.rejects(change('.svg', 'markdown'))
  await assert.rejects(change('.md', 'unknown'))
  assert.deepEqual(await change('.md', null), {
    [key('.svg')]: { owner: 'files', id: 'text-editor' },
  })
})

test('Viewer examples in all plugin development skills and runtime guides use valid contributions', async () => {
  const { readFileSync } = await import('node:fs')
  const { validateContributions } = await import('../../packages/contracts/contributions.mjs')
  const guides = ['', '.zh', '.ja', '.ko', '.de'].map(
    (lang) => 'packages/cli/guides/development' + lang + '.md',
  )
  for (const file of [...guides, 'docs/runtime.mx/en.mdx', 'docs/runtime.mx/zh-CN.mdx']) {
    const text = readFileSync(file, 'utf8')
    for (const symbol of [
      'registry.resolve',
      'useSlotMappings',
      'ViewerSwitcher',
      'requestViewer',
      'resolveViewer',
      'ResourceView',
      'mapping.keys',
      'resourceKind',
    ])
      assert(text.includes(symbol), file + ' ' + symbol)
    const block = [...text.matchAll(/```json\n([\s\S]*?)\n```/g)].find((m) =>
      m[1].includes('outline.markdown'),
    )
    assert(block, file)
    const row = JSON.parse(block[1])
    assert.equal(row.role, 'alternative')
    validateContributions({ id: 'outline', entry: 'index.tsx', contributes: { slots: [row] } })
  }
})

test('File and project extensions occupy separate choices even when IDs and suffixes match', () => {
  const reg = new Registry()
  const slot = 'resource.views',
    keys = ['item.dir', 'item.ext']
  reg.define({ ...policy, id: slot, mapping: { keys } })
  const saved = {}
  for (const dir of [true, false]) {
    const owner = dir ? 'project' : 'file'
    for (const id of ['main', 'optional'])
      reg.add({
        slot,
        owner,
        id,
        role: id === 'main' ? 'primary' : 'alternative',
        match: { dir, extensions: ['.cx'] },
        view: () => null,
      })
    saved[JSON.stringify([slot, dir, '.cx'])] = { owner, id: 'optional' }
  }
  const resolve = (dir) => reg.resolve(slot, { item: { dir, ext: '.cx' } }, saved)
  for (const dir of [true, false]) {
    const result = resolve(dir)
    assert.equal(result.current.id, 'optional')
    assert.equal(result.choices.length, 2)
    assert(result.choices.every((r) => r.owner === (dir ? 'project' : 'file')))
  }
  delete saved[resolve(false).token]
  assert.equal(resolve(false).current.id, 'main')
  assert.equal(resolve(true).current.id, 'optional')
  assert.equal(resolve('true').token, '')
})
test('Composite dimensions preserve native values and intersect conditions with menu restrictions', async () => {
  const { mappingTuples, mappingContext, mappingValues, mappingToken, acceptsMapping } =
    await import('../../packages/contracts/mappings.mjs')
  const keys = ['data.kind', 'data.flag', 'data.code']
  const row = { condition: { 'data.kind': ['a', 'b'], 'data.flag': false, 'data.code': [0, 1] } }
  const tuples = mappingTuples(row, keys)
  assert.equal(tuples.length, 4)
  for (const tuple of tuples)
    assert.deepEqual(mappingValues(keys, mappingContext(keys, tuple)), tuple)
  assert.notEqual(
    mappingToken('panel', keys, ['a', false, 0]),
    mappingToken('panel', keys, ['a', 'false', 0]),
  )
  const resource = { match: { dir: false, extensions: ['.md', '.html'] }, openWith: ['.md'] }
  assert.deepEqual(mappingTuples(resource, ['item.dir', 'item.ext']), [[false, '.md']])
  assert(!acceptsMapping(resource, ['item.dir', 'item.ext'], [true, '.md']))
  for (const mapping of [
    { keys: [] },
    { keys: ['data', 'data.kind'] },
    { keys: ['a', 'a'] },
    { keys: ['__proto__.x'] },
    { key: 'x', keys: ['x'] },
  ]) {
    assert.throws(() => validateDescriptors({ exposes: { slots: [{ ...policy, mapping }] } }))
  }
})

test('Concrete project viewers follow the resolved owner, including removal and reactivation', () => {
  const reg = new Registry(),
    slot = 'resource.views'
  reg.define({ ...policy, id: slot, mapping: { keys: ['item.dir', 'item.ext'] } })
  const match = { dir: true, extensions: ['.cx'] }
  const type = (owner) => reg.add({ slot: 'project.types', id: 'project', owner, match })
  const off = type('one')
  type('two')
  for (const owner of ['one', 'two'])
    reg.add({ slot, owner, id: 'viewer', match, view: () => null })
  reg.add({
    slot,
    owner: 'vector',
    id: 'viewer',
    match: { ...match, dir: false },
    view: () => null,
  })
  reg.add({
    slot,
    owner: 'extra',
    id: 'alt',
    match,
    role: 'alternative',
    projectType: 'one:project',
    view: () => null,
  })
  const item = {
    dir: true,
    ext: '.cx',
    path: 'Sketch.cx',
    projectState: 'resolved',
    projectType: 'one:project',
  }
  const removeReader = reg.add({
    slot, owner: 'reader', id: 'read', projectType: 'one:project', view: () => null,
  })
  assert(reg.resolve(slot, { item }).choices.some((row) => row.owner === 'reader'))
  assert(!reg.resolve(slot, { item: { dir: true, ext: '*' } }).choices.some((row) => row.owner === 'reader'))
  removeReader()
  const get = (overrides = {}) =>
    reg.resolve(
      slot,
      { item: { ...item, ...overrides } },
      {
        '["resource.views",true,".cx"]': { owner: 'two', id: 'viewer' },
      },
    )
  assert.deepEqual(
    get().choices.map((c) => c.owner),
    ['one', 'extra'],
  )
  assert.equal(get().current.owner, 'one')
  assert.equal(get({ projectType: 'two:project' }).current.owner, 'two')
  assert.equal(get({ dir: false }).current.owner, 'vector')
  for (const projectState of [
    'conflict',
    'incomplete',
    'denied',
    'unsupported',
    'unavailable',
    'directory',
  ])
    assert.equal(get({ projectState, projectType: undefined }).choices.length, 0)
  off()
  assert.equal(get().current, undefined)
  type('one')
  assert.equal(get().current.owner, 'one')
})

test('A generic viewer cannot displace a suffix match, including after preference changes', () => {
  const reg = new Registry()
  const slot = 'resource.views'
  reg.define({ ...policy, id: slot, mapping: { keys: ['item.dir', 'item.ext'] } })
  const add = (id, role, extra = {}) => reg.add({
    slot, id, owner: id, view: () => null, role, condition: { 'item.dir': false }, ...extra,
  })
  add('base', 'fallback')
  const remove = add('all', 'primary', { order: -999 })
  const disable = add('custom', 'alternative')
  const off = add('specific', 'editor', { match: { dir: false, extensions: ['.abc'] } })
  const choice = (id) => ({ owner: id, id })
  const prefs = { '["resource.views",false,"*"]': choice('custom') }
  const get = (ext, request) => reg.resolve(slot, { item: { dir: false, ext } }, prefs, request).current.id
  assert.equal(get('.abc'), 'specific')
  assert.equal(get('.abc', choice('base')), 'base')
  assert.equal(get('.other'), 'custom')
  assert.equal(get(''), 'custom')
  prefs['["resource.views",false,".abc"]'] = choice('base')
  assert.equal(get('.abc'), 'base')
  delete prefs['["resource.views",false,".abc"]']
  off()
  assert.equal(get('.abc'), 'custom')
  disable()
  assert.equal(get('.abc'), 'all')
  remove()
  assert.equal(get('.abc'), 'base')
})

test('Independent providers can replace another vendor before or after it registers',()=>{
  for(const reversed of [false,true]){
    const reg=new Registry()
    reg.define(policy)
    const base={id:'main',owner:'vendor',slot:policy.id,view:()=>1}
    const replacement={...base,owner:'studio',replaces:'vendor',view:()=>2}
    const rows=reversed?[replacement,base]:[base,replacement]
    const remove=rows.map(row=>reg.add(row))
    assert.equal(reg.get(policy.id)[0].view(),2)
    remove[rows.indexOf(replacement)]()
    assert.equal(reg.get(policy.id)[0].view(),1)
    remove[rows.indexOf(base)]()
    assert.deepEqual(reg.get(policy.id),[])
  }
})
