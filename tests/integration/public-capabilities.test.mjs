import {catalogModules} from '../../packages/services/providers.mjs'
import { vault } from '../../plugins/privacy/server/vault.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { publicAPI } from '../../packages/services/public-api.mjs'
import { filesystem, json } from '../../packages/services/files.mjs'
import { identifyProject } from '../../packages/services/project-types.mjs'

function fixture(t, readonly = false) {
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-contract-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const root = join(home, 'work'),
    project = 'Demo.ai',
    folder = join(root, project)
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(
    join(folder, 'studio.json'),
    JSON.stringify({ id: 'demo', title: 'Demo', version: 1, status: 'todo' }),
  )
  fs.writeFileSync(join(folder, 'canvas.json'), JSON.stringify({ version: 1, nodes: [] }))
  fs.writeFileSync(join(folder, 'index.mdx'), '# Entry')
  fs.writeFileSync(join(folder, 'note.md'), '# Demo')
  const plugins = Object.values(json('dist/catalog.json')).map((p) => ({
    ...p,
    active: true,
    official: true,
  }))
  const caller = { id: 'report', active: true, permissions: [], consumes: [] }
  for (const p of plugins)
    for (const r of p.provides) {
      caller.consumes.push(p.id + '.' + r.id)
      caller.permissions.push(...(r.permissions || []))
    }
  plugins.push(caller)
  const state = { active: project, tabs: [{ path: project, dir: true }] }
  const files = filesystem({ root, home: join(home, '.studio'), readonly })
  const config = { language: 'en' }
  const provider = vault({ root, keyBase: home, readonly })
  t.after(() => provider.lock())
  const modules = catalogModules(json('dist/catalog.json'))
  for(const mod of modules.values()) mod.active=true
  const api = publicAPI({
    modules,
    invoke(owner, plugin, row, payload) {
      assert.equal(owner.id, 'privacy')
      return provider.access.invoke(row.command, payload, {
        ...plugin,
        namespace: plugin.id,
        authorizations: [{ id: 'export', title: 'Export' }],
      })
    },
    files,
    projectAt: (path) =>
      identifyProject(
        plugins,
        files,
        files.list('').find((r) => r.path === path),
      ),
    snapshot: () => ({ plugins, state, config, name: 'work' }),
    readonly,
    verify() {},
    setting: () => 2,
    identify: (item) => identifyProject(plugins, files, item),
    isProject: (item) => identifyProject(plugins, files, item).project,
  })
  const call = (id, payload = {}, kind = 'service') => api.call(caller, { id, payload, kind })
  const doc = (id, fields = {}, kind) =>
    call('document.' + id, { project, ...fields }, kind)
  return { api, provider, doc, call, caller, plugins, project, root, home, folder, state, config }
}

test('Files exposes mind map projects separately from files and Markdown alternatives', async (t) => {
  const { call, root, caller, plugins } = fixture(t)
  const query = { name: 'Trip.MINDMAP', dir: true }
  const [view] = await call('files.detect-format', query)
  assert.equal(view.owner, 'files')
  assert.equal(view.id, 'mindmap')
  assert.equal(view.projectType, 'files:mindmap')
  assert.deepEqual(view.capabilities, ['preview', 'edit', 'export'])
  assert.deepEqual(await call('files.detect-format', { name: query.name }), [])
  assert.deepEqual(await call('files.detect-format', { name: 'Trip.xmind', dir: true }), [])
  assert((await call('files.list-formats', { dir: true })).includes('.mindmap'))
  assert(!(await call('files.list-formats')).includes('.mindmap'))
  assert(
    (await call('files.list-viewers', { dir: true })).some(
      (r) => r.projectType === view.projectType,
    ),
  )
  assert(
    (await call('files.detect-format', { name: 'Trip.md' })).some(
      (r) => r.owner === 'files' && r.id === 'mindmap.markdown' && r.role === 'alternative',
    ),
  )
  await assert.rejects(call('files.detect-format', { ...query, dir: 'true' }), /INVALID_INPUT/)
  await assert.rejects(
    call('files.get-capabilities', { owner: 'mindmap', id: 'mindmap' }),
    /NOT_FOUND/,
  )
  const folder = join(root, query.name)
  fs.mkdirSync(folder)
  const projects = async () =>
    (await call('explorer.list-projects')).projects.filter((r) => r.path === query.name)
  assert.deepEqual(await projects(), [])
  fs.writeFileSync(join(folder, 'map.json'), JSON.stringify({ title: 'Trip', children: [] }))
  assert.deepEqual(await projects(), [
    { path: query.name, dir: true, projectType: view.projectType },
  ])
  const stamp = () => call('files.viewers-changed', { dir: true }, 'event')
  const before = await stamp()
  const plugin = {
    active: true,
    id: 'sample',
    contributions: [
      { slot: 'resource.views', id: 'extra', match: { dir: true, extensions: ['.mindmap'] } },
    ],
  }
  plugins.push(plugin)
  assert.notEqual(await stamp(), before)
  plugin.active = false
  assert.equal(await stamp(), before)
  caller.consumes = []
  await assert.rejects(call('files.list-viewers', { dir: true }), /PERMISSION_DENIED/)
})

test('Grid, navigation, format discovery, Markdown AST and stateless masking', async (t) => {
  const { call } = fixture(t)
  assert.equal(await call('layout.theme', {}, 'context'), 'light')
  assert((await call('layout.list-navigation')).length)
  assert((await call('dashboard.get-layout')).length)
  assert.equal((await call('explorer.list-projects')).projects[0].path, 'Demo.ai')
  assert((await call('files.detect-format', { name: 'demo.MD' })).some((v) => v.id === 'markdown'))
  assert.deepEqual(await call('files.get-capabilities', { owner: 'files', id: 'mindmap' }), [
    'preview',
    'edit',
    'export',
  ])
  assert(
    (await call('files.detect-format', { name: 'Trip.XMIND' })).some(
      (v) => v.owner === 'files' && v.id === 'mindmap.exchange',
    ),
  )
  assert(
    !(await call('files.detect-format', { name: 'Trip.mindmap' })).some((v) => v.id === 'mindmap'),
  )
  const text = '# **Demo**\n- [x] Ship\n[read](note.md)\n![icon](demo.png)\n```\n# Ignore\n```'
  for (const id of ['outline', 'links', 'tasks', 'images'])
    assert.equal((await call('files.markdown-' + id, { text })).length, 1)
  const masked = await call('privacy.redact-text', { text: 'password: fictional-secret-007' })
  assert(masked.redacted && !masked.text.includes('fictional-secret'))
  assert.deepEqual(Object.keys(masked).sort(), ['redacted', 'text'])
})
test('Project status is shared across metadata and board, independent of task completion', async (t) => {
  const { doc, caller, folder } = fixture(t)
  const file = join(folder, 'studio.json')
  fs.writeFileSync(file, JSON.stringify({ ...json(file), status: 'unknown', tags: ['kept'] }))
  const first = await doc('get-project-status')
  assert.equal(first.status, 'todo')
  await assert.rejects(
    doc('set-project-status', { expectedRevision: first.revision, status: 'custom' }),
    /INVALID_INPUT/,
  )
  await doc('set-project-status', { expectedRevision: first.revision, status: 'in-progress' })
  const board = await doc('get-board')
  assert.equal(board.status, 'in-progress')
  const created = await doc('create-task', {
    expectedRevision: board.revision,
    title: 'Review',
    columnId: 'todo',
  })
  await doc('complete-task', { expectedRevision: created.revision, id: created.id })
  assert.equal((await doc('get-board')).status, 'in-progress')
  assert.equal((await doc('get-project')).status, 'in-progress')
  assert.deepEqual(json(file).tags, ['kept'])
  const stored = json(join(folder, '.studio-board.json'))
  assert(!Object.hasOwn(stored, 'status') && !Object.hasOwn(stored, 'workflow'))
  caller.permissions = ['project.tasks.read']
  await assert.rejects(doc('get-board'), /PERMISSION_DENIED/)
  assert.equal((await doc('list-tasks')).tasks[0].columnId, 'done')
})

test('Task validation distinguishes invalid changes from malformed board data', async (t) => {
  const { doc, folder } = fixture(t)
  const request = { title: 'Probe', columnId: 'todo', expectedRevision: 'new' }
  for (const invalid of [{ title: '  ' }, { columnId: 'other' }])
    await assert.rejects(doc('create-task', { ...request, ...invalid }), /INVALID_INPUT/)
  const file = join(folder, '.studio-board.json')
  assert(!fs.existsSync(file))
  const { id, revision } = await doc('create-task', request)
  const current = { id, expectedRevision: revision }
  await assert.rejects(doc('update-task', current), /INVALID_INPUT/)
  await assert.rejects(doc('update-task', { ...current, title: ' ' }), /INVALID_INPUT/)
  await assert.rejects(doc('move-task', { ...current, columnId: '9' }), /INVALID_INPUT/)
  assert.equal((await doc('list-tasks')).revision, revision)
  fs.writeFileSync(file, '{')
  await assert.rejects(doc('list-tasks'), /INVALID_BOARD/)
  assert.equal(fs.readFileSync(file, 'utf8'), '{')
})

test('Task versions, independent extension values, coalesced events, conflicts and canvas', async (t) => {
  const { doc, caller, state, project, folder } = fixture(t)
  const stamp = () => doc('board-changed', {}, 'event')
  const before = await stamp()
  const first = await doc('get-board')
  let revision = first.revision
  const write = async (id, input) => {
    const saved = await doc(id, { expectedRevision: revision, ...input })
    revision = saved.revision
    return saved.id
  }
  const id = await write('create-task', { title: 'Test', columnId: first.columns[0].id })
  assert.notEqual(await stamp(), before)
  await assert.rejects(
    doc('update-task', { expectedRevision: first.revision, id, title: 'Stale' }),
    /VERSION_CONFLICT/,
  )
  await write('set-task-extension', { id, value: 'demo' })
  caller.id = 'other'
  assert.equal((await doc('get-task-extension', { id })).present, false)
  await write('set-task-extension', { id, value: 'second' })
  caller.id = 'report'
  assert.equal((await doc('get-task-extension', { id })).value, 'demo')
  await write('complete-task', { id })
  await write('attach-resource', { id, file: 'note.md' })
  assert.equal((await doc('list-tasks', { completed: true })).tasks.length, 1)
  assert.equal((await doc('get-board-summary')).completed, 1)
  assert(!JSON.stringify(await doc('get-board')).includes('second'))
  state['dirty:' + project] = true
  await assert.rejects(write('update-task', { id, title: 'Clobber' }), /VERSION_CONFLICT/)
  state['dirty:' + project] = false
  assert.deepEqual(
    (await doc('list-columns')).columns.map((c) => c.id),
    ['todo', 'in-progress', 'done'],
  )
  await assert.rejects(write('create-column', { name: 'QA', color: '#123456', done: false }))
  await assert.rejects(write('move-task', { id, columnId: 'custom' }))
  await write('move-task', { id, columnId: 'in-progress' })
  assert.equal(json(join(folder, '.studio-board.json')).cards[0].extensions.other, 'second')
  revision = (await doc('list-nodes')).revision
  const node = await write('create-node', { x: 10, y: 20, text: 'Note' })
  await write('move-node', { id: node, x: 25, y: 20 })
  assert.equal((await doc('get-node', { id: node })).node.x, 25)
})
test('No implicit caller, undeclared access, wrong API version, invalid inputs or removed provider', async (t) => {
  const { doc, api, caller, plugins, project } = fixture(t)
  const args = { id: 'document.list-tasks', payload: { project } }
  assert.throws(() => api.resolve(null, args), /INACTIVE/)
  assert.throws(() => api.resolve(caller, { ...args, version: 2 }), /INCOMPATIBLE/)
  await assert.rejects(doc('list-tasks', { caller: 'trusted' }), /INVALID_INPUT/)
  await assert.rejects(doc('list-tasks', { project: '../outside.ai' }), /INVALID_PROJECT/)
  caller.permissions = ['read', 'write']
  await assert.rejects(doc('list-tasks'), /PERMISSION_DENIED/)
  caller.permissions = ['project.tasks.read']
  caller.consumes = []
  await assert.rejects(doc('list-tasks'), /PERMISSION_DENIED/)
  plugins.find((p) => p.id === 'document').active = false
  await assert.rejects(doc('list-tasks'), /PROVIDER_INACTIVE/)
})
test('Read-only, symlinks and unchanged board on denied writes', async (t) => {
  const { doc, folder } = fixture(t, true)
  await assert.rejects(
    doc('create-task', { columnId: 'todo', title: 'A', expectedRevision: 'new' }),
    /READ_ONLY/,
  )
  assert(!fs.existsSync(join(folder, '.studio-board.json')))
  fs.symlinkSync('studio.json', join(folder, '.studio-board.json'))
  await assert.rejects(doc('get-board'))
})
test('CLI generated TypeScript and machine-readable catalog use the same schema', (t) => {
  const { root, home } = fixture(t)
  const cli = (...args) =>
    execFileSync(process.execPath, [resolve('packages/cli/index.mjs'), 'docs', ...args], {
      cwd: root,
      env: { ...process.env, HOME: home },
      encoding: 'utf8',
      stdio: 'pipe',
    })
  const row = JSON.parse(cli('service', 'document.create-task', '--json'))
  assert(row.input.required.includes('expectedRevision'))
  assert(row.permissions.includes('project.tasks.write'))
  cli('types', '--output', 'demo.d.ts')
  const types = fs.readFileSync(join(root, 'demo.d.ts'), 'utf8')
  assert(types.includes(row.id))
  assert.throws(() => cli('types', '--output', 'demo.d.ts'))
  for (const kind of ['actions', 'contexts', 'events'])
    assert(JSON.parse(cli(kind, '--json')).every((r) => types.includes(r.id)))
})

test('A suffix, incomplete entry or conflicting project type never permits a board write', async (t) => {
  const { plugins, doc, folder } = fixture(t)
  const create = () =>
    doc('create-task', { expectedRevision: 'new', title: 'Blocked', columnId: 'todo' })
  fs.unlinkSync(join(folder, 'index.mdx'))
  await assert.rejects(create(), /INVALID_PROJECT/)
  fs.writeFileSync(join(folder, 'index.mdx'), '# Entry')
  plugins.push({
    id: 'different',
    active: true,
    contributions: [
      {
        slot: 'project.types',
        id: 'different',
        match: { dir: true, extensions: ['.ai'] },
        identify: { allFiles: ['index.mdx'] },
      },
    ],
  })
  await assert.rejects(create(), /INVALID_PROJECT/)
  assert(!fs.existsSync(join(folder, '.studio-board.json')))
})

test('All official view contracts have registered handlers and match the generated reference', () => {
  const plugins = json('dist/capabilities.json')
  assert.equal(plugins.length, 6)
  const types = fs.readFileSync('dist/plugin-types/services.d.ts', 'utf8')
  for (const p of plugins) {
    assert(p.services.length)
    const root = join('plugins', p.id, 'src')
    const code = fs
      .readdirSync(root, { recursive: true })
      .filter((n) => n.endsWith('.tsx'))
      .map((n) => fs.readFileSync(join(root, n), 'utf8'))
      .join('\n')
    for (const action of p.actions)
      assert(code.includes("'" + p.id + '.' + action.id + "'"), action.id)
    for (const row of [...p.actions, ...p.services, ...p.contexts, ...p.events]) {
      assert(row.input && row.output)
      assert(types.includes('"' + p.id + '.' + row.id + '"'))
    }
  }
})

test('Execute every official service, event revision and context using its published input and output contract', async (t) => {
  const { api, provider, caller, plugins, project, root: workRoot } = fixture(t)
  const { extensionServices } = await import('../../packages/services/extensions.mjs')
  const { pool } = await import('../../packages/extension-host/index.mjs')
  const hosts = pool()
  t.after(() => hosts.close())
  const host = extensionServices(
    () => plugins,
    (p, request) =>
      hosts.run(
        p.id,
        fs.readFileSync(join('dist/plugins', p.id, 'activation.js'), 'utf8'),
        request,
      ),
  )
  const all = plugins
    .flatMap((p) => (p.provides || []).map((r) => ({ ...r, key: p.id + '.' + r.id })))
    .filter((r) => r.kind !== 'action')
  const pending = new Set(all.map((r) => r.key))
  async function run(key, payload = {}) {
    const row = all.find((r) => r.key === key)
    const result = await api.call(caller, { id: key, kind: row.kind, payload }, host)
    pending.delete(key)
    return result
  }
  const { token } = provider.run({ action: 'create', password: 'fictional-only', local: true })
  const privacy = (name, args) => run('privacy.' + name, args)
  async function approve(scope) {
    const ticket = await privacy('prepare-grant', { scope, mode: 'once', minutes: 0 })
    assert(provider.access.manage({ action: 'grantDecision', ticket, token, confirmed: true }))
  }
  const scope = 'export'
  await approve(scope)
  assert(await privacy('grant-status', { scope }))
  assert(await privacy('revoke-grant', { scope }))
  await approve(scope)
  assert(await privacy('consume-grant', { scope }))
  await approve('encrypt')
  const plain = Buffer.from('fictional').toString('base64')
  const sealed = await privacy('encrypt', { data: plain })
  await approve('decrypt')
  assert.equal(await privacy('decrypt', { data: sealed }), plain)
  await approve('secret-set')
  const key = 'credential'
  const version = await privacy('secret-set', { key, value: 'fictional', revision: '' })
  await approve('secret-has')
  assert.deepEqual(await privacy('secret-has', { key }), { exists: true, revision: version })
  await approve('secret-remove')
  assert(await privacy('secret-remove', { key, revision: version }))
  const w = (id, a) => run('explorer.' + id, a)
  const type = 'files:mindmap',
    creation = {
      type,
      path: 'Example.mindmap',
      values: JSON.stringify({ title: 'Demo' }),
    }
  assert((await w('list-resource-types')).some((r) => r.type === type))
  await w('list-creators')
  await w('get-resource-type', { type })
  await w('get-create-schema', { type })
  await w('preview-create', creation)
  await assert.rejects(
    w('create-resource', { ...creation, values: '{"extra":true}' }),
    /INVALID_INPUT/,
  )
  await w('create-resource', creation)
  await assert.rejects(w('create-resource', creation))
  assert.equal((await w('resolve-resource', { path: creation.path }))[0].type, type)
  const f = (id, a) => run('files.' + id, a),
    m = (id, a = {}) => f(id, { project: creation.path, ...a })
  const map = await m('get-mindmap')
  assert(map.stable)
  assert.equal(map.topics.length, 1)
  const [root] = map.topics
  for (const title of ['A', 'B']) {
    const { revision } = await m('get-mindmap')
    await m('create-topic', { expectedRevision: revision, parentId: root.id, title })
  }
  const populated = await m('get-mindmap')
  const [, first, second] = populated.topics
  await m('mindmap-changed')
  await m('list-topics')
  await m('get-topic', { id: first.id })
  await m('get-topic-path', { id: first.id })
  await m('search-topics', { query: 'Demo' })
  assert.equal(await f('validate-mindmap', { text: '{}' }), false)
  let rev = populated.revision
  const change = async (id, a) => {
    const result = await m(id, { expectedRevision: rev, ...a })
    rev = result.revision
    return result.ids[0]
  }
  const fresh = await change('create-topic', { parentId: first.id, title: 'New' })
  await assert.rejects(
    m('update-topic', { expectedRevision: map.revision, id: fresh, title: 'stale' }),
    /VERSION_CONFLICT/,
  )
  await assert.rejects(change('move-topic', { id: first.id, parentId: fresh }))
  await change('update-topic', { id: fresh, title: 'Updated' })
  await change('move-topic', { id: fresh, parentId: second.id })
  await change('reorder-topics', { id: root.id, order: [second.id, first.id] })
  const copy = await change('duplicate-topic', { id: fresh })
  await change('delete-topic', { id: copy })
  await assert.rejects(
    change('batch-topics', {
      operations: [
        { op: 'delete-topic', id: fresh },
        { op: 'delete-topic', id: root.id },
      ],
    }),
  )
  await change('batch-topics', { operations: [{ op: 'update-topic', id: fresh, title: 'Final' }] })
  await f('list-converters')
  await w('list-converters')
  await w('export-resource', { path: creation.path, target: 'Alias.mm' })
  await w('import-resource', { path: 'Alias.mm', target: 'Alias.mindmap' })
  await w('convert-resource', { path: 'Alias.mindmap', target: 'Alias.opml' })
  for (const format of ['xmind', 'opml', 'md', 'mm']) {
    const target = 'Demo.' + format
    await f('export-resource', { path: creation.path, target })
    await f(format === 'mm' ? 'convert-resource' : 'import-resource', {
      path: target,
      target: target + '.mindmap',
    })
    assert.equal((await f('get-mindmap', { project: target + '.mindmap' })).topics.length, 4)
  }
  const legacy = 'Legacy.mindmap'
  fs.mkdirSync(join(workRoot, legacy))
  fs.writeFileSync(join(workRoot, legacy, 'map.json'), '{"title":"Demo","children":[]}')
  const old = await f('get-mindmap', { project: legacy })
  assert(!old.stable)
  await f('upgrade-mindmap', { project: legacy, expectedRevision: old.revision, confirm: true })
  await w('create-resource', { type: 'files:text', path: 'demo.txt' })
  const task = (key, fields = {}) => run('document.' + key, { project, ...fields })
  const meta = await task('get-project')
  await task('set-project-status', { expectedRevision: meta.revision, status: 'in-progress' })
  const board = await task('get-board')
  let revision = board.revision
  async function write(key, fields) {
    const r = await task(key, { ...fields, expectedRevision: revision })
    revision = r.revision
    return r.id
  }
  const id = await write('create-task', { title: 'Draft', columnId: 'todo' })
  await write('update-task', { id, title: 'Published' })
  await write('set-task-extension', { id, value: 'owned' })
  await write('remove-task-extension', { id })
  await write('attach-resource', { id, file: 'note.md' })
  await write('detach-resource', { id, file: 'note.md' })
  await write('move-task', { id, columnId: 'in-progress' })
  await write('complete-task', { id })
  revision = (await task('list-nodes')).revision
  const node = await write('create-node', { x: 1, y: 2, text: 'Initial' })
  await write('move-node', { id: node, x: 3, y: 4 })
  await write('update-node', { id: node, text: 'Changed' })
  await task('get-node', { id: node })
  const [widget] = await run('dashboard.list-widgets')
  const sample = { path: project + '/note.md', name: 'note.md', text: '{"demo":true}', project, id }
  for (const r of all) {
    if (!pending.has(r.key)) continue
    const values = r.key.startsWith('dashboard.')
      ? widget
      : r.key === 'files.get-capabilities'
        ? { id: 'markdown', owner: 'files' }
        : sample
    const input =
      r.input.type === 'string'
        ? 'Demo'
        : Object.fromEntries((r.input.required || []).map((k) => [k, values[k]]))
    try {
      await run(r.key, input)
    } catch (error) {
      assert.fail(r.key + ' ' + error.message)
    }
  }
  assert.equal(pending.size, 0)
  t.diagnostic(
    all.length +
      ' validated provider calls including ' +
      all.filter((r) => !r.kind || r.kind === 'service').length +
      ' services',
  )
})

test('View dispatch isolates retained editors, rejects ambiguity and preserves global actions', async () => {
  const { actionTarget } = await import('../../packages/runtime/action-target.ts')
  const id = '@action/provider.preview'
  const row = { origin: 'provider', commands: new Set([id]) }
  const first = { closed: false },
    second = { closed: false }
  const views = new Map([
    [first, { ...row, resourcePath: 'one.txt' }],
    [second, { ...row, resourcePath: 'two.txt' }],
    [{ closed: true }, row],
    [{ closed: false }, { ...row, origin: 'other' }],
    [{ closed: false }, { ...row, commands: new Set() }],
  ])
  const target = (path) => actionTarget(views, row.origin, id, path)
  assert.equal(target('two.txt'), second)
  assert.equal(target('one.txt'), first)
  assert.throws(() => target('missing.txt'), /VIEW_UNAVAILABLE/)
  assert.throws(() => target(), /VIEW_UNAVAILABLE/)
  views.set(first, { ...row, resourcePath: 'two.txt' })
  assert.throws(() => target('two.txt'), /VIEW_UNAVAILABLE/)
  views.delete(second)
  views.set(first, row)
  assert.equal(target('any.txt'), first)
})

test('Patch confirmation carries only changed spans and rejects invalid or empty edits', async () => {
  const { preparePatch } = await import('../../plugins/files/src/patch.ts')
  const source = 'unchanged ABC tail'
  const edit = { start: 10, end: 13, text: 'XYZ' }
  const result = preparePatch(source, [edit, { start: 18, end: 18, text: '!' }], 'Range')
  assert.equal(result.text, 'unchanged XYZ tail!')
  assert.deepEqual(result.preview[0], { label: 'Range 10–13', before: 'ABC', after: 'XYZ' })
  assert.doesNotMatch(JSON.stringify(result.preview), /unchanged|tail/)
  for (const edits of [
    [],
    [edit, edit],
    [{ ...edit, text: 'ABC' }],
    [{ ...edit, end: 19 }],
    [{ ...edit, start: -1 }],
  ])
    assert.equal(preparePatch(source, edits, 'Range'), undefined)
})

test('Global prompts require explicit consumption and permission and never trust a caller field', async (t) => {
  const { matches } = await import('../../packages/contracts/descriptors.mjs')
  const { api, caller, plugins } = fixture(t, true)
  const id = 'layout.show-prompt'
  const payload = {
    title: 'Choose',
    confirm: 'Proceed',
    input: { label: 'Title', placeholder: 'New title' },
    select: { label: 'Mode', items: [{ value: 'a', label: 'A' }] },
  }
  const resolve = (input = payload) => api.resolve(caller, { id, kind: 'action', payload: input })
  caller.permissions = ['layout.prompts.run']
  caller.consumes = []
  assert.throws(resolve, /PERMISSION_DENIED/)
  caller.consumes = [id]
  caller.permissions = ['read', 'write']
  assert.throws(resolve, /PERMISSION_DENIED/)
  caller.permissions = ['layout.prompts.run']
  const { row } = resolve()
  assert.equal(row.runtime, 'view')
  assert.throws(() => resolve({ ...payload, caller: 'layout' }), /INVALID_INPUT/)
  assert.throws(
    () => resolve({ ...payload, input: { ...payload.input, type: 'password' } }),
    /INVALID_INPUT/,
  )
  assert.throws(
    () => resolve({ ...payload, select: { ...payload.select, items: ['A'] } }),
    /INVALID_INPUT/,
  )
  assert(matches(row.output, { confirmed: true, value: 'Demo', choice: 'a' }))
  assert(!matches(row.output, { confirmed: 'true', value: '', choice: '' }))
  assert(!matches(row.output, { confirmed: true, value: '', choice: '', token: 'x' }))
  plugins.find((p) => p.id === 'layout').active = false
  assert.throws(resolve, /PROVIDER_INACTIVE/)
})

test('Creation scopes providers to kind and caller, drops inactive owners and rejects conflicting writes', async (t) => {
  const { call, plugins, root, caller, state } = fixture(t)
  const create = (a) => call('explorer.create-resource', a)
  const type = 'sample:notes'
  const sample = {
    id: 'sample',
    active: true,
    contributions: [
      {
        slot: 'resource.types',
        id: 'notes',
        match: { dir: false, extensions: ['.ai'] },
        create: {
          schema: {
            type: 'object',
            required: ['title'],
            properties: {
              title: { type: 'string', maxLength: 30 },
              mode: { type: 'boolean', default: false },
              note: { type: 'string' },
            },
          },
          uiSchema: { title: { defaultFrom: 'name' }, note: { visibleWhen: { mode: true } } },
          template: { $text: '{title}' },
        },
      },
    ],
  }
  plugins.push(sample)
  await create({ path: 'Note.ai', dir: false })
  assert.equal(fs.readFileSync(join(root, 'Note.ai'), 'utf8'), 'Note')
  const custom = { type, path: 'Report.v2.CuStOm', dir: false, useFileName: true }
  await assert.rejects(create({ ...custom, useFileName: false }))
  await assert.rejects(create({ ...custom, dir: true }))
  await assert.rejects(create({ ...custom, type: 'files:mindmap' }))
  assert.equal(fs.existsSync(join(root, custom.path)), false)
  await call('explorer.preview-create', custom)
  await create(custom)
  assert.equal(fs.readFileSync(join(root, custom.path), 'utf8'), 'Report.v2')
  for (const type of ['files:text', 'files:markdown', 'document:ai']) {
    const { schema } = JSON.parse(await call('explorer.get-create-schema', { type }))
    assert.deepEqual(schema.properties, {})
  }
  await create({ path: 'Board.ai', dir: true })
  assert.equal(JSON.parse(fs.readFileSync(join(root, 'Board.ai/studio.json'))).title, 'Board')
  await assert.rejects(
    create({ type, path: 'Bad.ai', values: '{"note":"hidden"}' }),
    /INVALID_INPUT/,
  )
  await assert.rejects(
    create({ type, path: 'Bad.ai', values: '{"__proto__":{}}' }),
    /INVALID_INPUT/,
  )
  await assert.rejects(create({ type, path: '../Bad.ai' }), /INVALID_INPUT/)
  sample.active = false
  await assert.rejects(create({ type, path: 'Bad.ai' }), /NOT_FOUND/)
  assert(!fs.existsSync(join(root, 'Bad.ai')))
  const project = 'Draft.mindmap'
  await create({ path: project, dir: true })
  const map = await call('files.get-mindmap', { project })
  state['dirty:' + project] = true
  await assert.rejects(
    call('files.update-topic', {
      project,
      id: map.topics[0].id,
      title: 'Wrong',
      expectedRevision: map.revision,
    }),
    /VERSION_CONFLICT/,
  )
  state['dirty:' + project] = false
  caller.consumes = caller.consumes.filter((id) => id !== 'files.export-resource')
  await assert.rejects(
    call('explorer.export-resource', { path: project, target: 'bad.md' }),
    /PERMISSION_DENIED/,
  )
  caller.permissions = caller.permissions.filter((p) => p !== 'write')
  await assert.rejects(create({ path: 'Unauthorised.md', dir: false }), /PERMISSION_DENIED/)
  assert(!fs.existsSync(join(root, 'bad.md')))
  assert(!fs.existsSync(join(root, 'Unauthorised.md')))
})

test('Private form actions are owner-only, omitted from public interfaces and cannot alias public commands', async (t) => {
  const { valid } = await import('../../packages/contracts/index.mjs')
  const { descriptor } = await import('../../packages/contracts/descriptors.mjs')
  const { extensionServices } = await import('../../packages/services/extensions.mjs')
  const { api, caller, plugins } = fixture(t, true)
  const schema = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] }
  const action = {
    id: 'edit',
    command: 'edit',
    visibility: 'private',
    kind: 'action',
    runtime: 'view',
    input: schema,
    output: schema,
  }
  const owner = {
    id: 'profile',
    apiVersion: 1,
    type: 'plugin',
    version: '1.0.0',
    active: true,
    provides: [action],
  }
  valid(owner, 'plugin')
  plugins.push(owner)
  const args = { id: 'profile.edit', kind: 'action', payload: { name: 'Draft' } }
  caller.consumes.push(args.id)
  assert.throws(() => api.resolve(caller, args), /PERMISSION_DENIED/)
  assert.equal(api.resolve(owner, args).owner, owner)
  assert.throws(() => api.resolve(owner, { ...args, payload: { name: 1 } }), /INVALID_INPUT/)
  assert.deepEqual(descriptor(owner).actions, [])
  const services = extensionServices(
    () => plugins,
    () => assert.fail('unexpected host dispatch'),
  )
  await assert.rejects(services.call(caller, args.id, args.payload), /Unauthorized service call/)
  const alias = { ...action, visibility: 'public', id: 'alias' }
  assert.throws(() => valid({ ...owner, provides: [action, alias] }, 'plugin'), /cannot share/)
  assert.throws(
    () => valid({ ...owner, provides: [{ ...action, visibility: 'internal' }] }, 'plugin'),
    /visibility/,
  )
  owner.active = false
  assert.throws(() => api.resolve(owner, args), /INACTIVE/)
})

test('Folder browsing stays local to the tab and resource discovery respects project identity', async (t) => {
  const { call, plugins, root, state, config } = fixture(t)
  assert.equal(await call('explorer.get-current-folder'), '')
  state.tabs[0].browseFolder = true
  assert.equal(await call('explorer.get-current-folder'), 'Demo.ai')
  assert.deepEqual(await call('explorer.list-tabs'), [{ path: 'Demo.ai', dir: true }])
  delete state.tabs[0].browseFolder
  config.slotAssociations = {
    '["resource.views",true,".ai"]': { owner: 'explorer', id: 'folder-browser' },
  }
  assert.equal(await call('explorer.get-current-folder'), 'Demo.ai')
  const match = { dir: true, extensions: ['.ai'] }
  const plugin = {
    active: true,
    id: 'extra',
    contributions: [
      { slot: 'project.types', id: 'doc', match, identify: { allFiles: ['extra.txt'] } },
      { slot: 'resource.views', id: 'doc', match },
      { slot: 'resource.views', id: 'reader', projectType: 'document:ai' },
      {
        slot: 'resource.views',
        id: 'other',
        condition: { 'item.dir': true, 'item.name': 'Other.ai' },
      },
    ],
  }
  plugins.push(plugin)
  const candidates = async (path) =>
    (await call('explorer.resolve-resource', { path }))
      .map((r) => r.type)
      .filter((id) => id.startsWith('extra:'))
  assert.deepEqual(await candidates('Demo.ai'), ['extra:reader'])
  fs.mkdirSync(join(root, 'Empty.ai'))
  assert.deepEqual(await candidates('Empty.ai'), [])
  plugin.active = false
  assert.deepEqual(await candidates('Demo.ai'), [])
})

test('Resource discovery distinguishes creation extensions and examples grant only the selected conversion route', async (t) => {
  const { call, caller, plugins, root } = fixture(t)
  fs.writeFileSync(join(root, 'Entry.mdx'), '# Entry')
  fs.writeFileSync(join(root, 'Note.unknown'), 'Example')
  const fallback = await call('explorer.resolve-resource', { path: 'Note.unknown' })
  assert.deepEqual(
    fallback.map((r) => r.type),
    ['explorer:basic-file'],
  )
  const bundle = await call('explorer.resolve-resource', { path: 'Demo.ai' })
  assert(bundle.some((r) => r.type === 'explorer:folder-browser'))
  assert(bundle.some((r) => r.type === 'document:ai'))
  const md = await call('explorer.get-resource-type', { type: 'files:markdown' })
  assert.deepEqual(md.createExtensions, ['.md'])
  assert(md.extensions.includes('.mdx'))
  const match = (await call('explorer.resolve-resource', { path: 'Entry.mdx' })).find(
    (r) => r.type === md.type,
  )
  assert(!match.operations.includes('create'))
  const samples = json('dist/capabilities.json').find((p) => p.id === 'explorer').services
  for (const id of ['preview-create', 'create-resource', 'export-resource']) {
    const sample = samples.find((s) => s.id === id)
    caller.consumes = ['explorer.' + id, ...(sample.exampleConsumes ?? [])]
    caller.permissions = sample.permissions
    const result = await call('explorer.' + id, JSON.parse(sample.example))
    if (id === 'export-resource') assert.equal(result, 'Plan.opml')
  }
  assert.equal(fs.readFileSync(join(root, 'Plan.opml'), 'utf8').includes('Plan'), true)
})

test('Document language services expose relative paths with both permissions', async (t) => {
  const { folder, doc, caller } = fixture(t)
  fs.writeFileSync(join(folder, 'index-en.mdx'), '# Synthetic')
  assert.deepEqual(await doc('list-document-languages'), [
    { language: 'en', entry: 'index-en.mdx' },
  ])
  assert.equal((await doc('resolve-document-entry')).entry, 'index-en.mdx')
  for (const permissions of [['read'], ['project.info.read']]) {
    caller.permissions = permissions
    await assert.rejects(doc('resolve-document-entry'), /PERMISSION_DENIED/)
  }
})

test('Entry resolution tracks active language packs, preferences and nested variants', async (t) => {
  const { folder, doc, config, plugins } = fixture(t)
  const resolve = () => doc('resolve-document-entry')
  const pack = {
    id: 'french',
    active: true,
    contributions: [{ slot: 'ui.languages', id: 'fr-CA' }],
  }
  plugins.push(pack)
  config.language = 'fr-CA'
  config.documentEntry = './docs/guide.mdx'
  fs.mkdirSync(join(folder, 'docs'))
  for (const suffix of ['', '-fr', '-fr-CA', '-en'])
    fs.writeFileSync(join(folder, 'docs/guide' + suffix + '.mdx'), '# Synthetic')
  assert.deepEqual(await resolve(), {
    language: 'fr-CA',
    base: 'docs/guide.mdx',
    entry: 'docs/guide-fr-CA.mdx',
    following: true,
    matchedLanguage: 'fr-CA',
  })
  fs.unlinkSync(join(folder, 'docs/guide-fr-CA.mdx'))
  assert.equal((await resolve()).matchedLanguage, 'fr')
  config.followDocumentLanguage = false
  assert.deepEqual(await resolve(), {
    language: 'fr-CA',
    base: 'docs/guide.mdx',
    entry: 'docs/guide.mdx',
    following: false,
    matchedLanguage: '',
  })
  assert.equal((await doc('list-document-languages')).length, 2)
  config.followDocumentLanguage = true
  pack.active = false
  assert.equal((await resolve()).entry, 'docs/guide-en.mdx')
  pack.active = true
  assert.equal((await resolve()).entry, 'docs/guide-fr.mdx')
  config.documentEntry = '../outside.mdx'
  assert.equal((await resolve()).entry, 'index.mdx')
})

test('JSON formatting preserves literals and source references use normalized UTF-16 positions', async () => {
  const { prettyJSON, reference } = await import('../../plugins/files/src/text-tools.ts')
  const json = '{"n":9007199254740993,"n":1e-8,"x":"[,]:","list":[{},[]]}\r\n'
  const formatted = prettyJSON(json)
  assert.equal(formatted.replace(/\s/g, ''), json.trim())
  assert.equal(prettyJSON(formatted), formatted)
  assert.throws(() => prettyJSON('{"a":}'))
  assert.equal(reference('test.md', 'one\r\n😀two', 4, 6), 'test.md:2:1-2:3')
  assert.equal(reference('test.md', 'one', 1, 1), 'test.md:1:2')
})

test('Private services reject untrusted scope, caller, version, permissions and lifecycle', async (t) => {
  const { api, caller, plugins, call } = fixture(t)
  const payload = { scope: 'encrypt', mode: 'once', minutes: 0 }
  const id = 'privacy.prepare-grant'
  await assert.rejects(call(id, { ...payload, namespace: 'other' }), /INVALID_INPUT/)
  await assert.rejects(call(id, { ...payload, scope: 'arbitrary' }), /PERMISSION_DENIED/)
  await assert.rejects(api.call(caller, { id, payload, version: 2 }), /INCOMPATIBLE_VERSION/)
  await assert.rejects(call('privacy.encrypt', { data: 'AA==' }), /PERMISSION_DENIED/)
  caller.permissions = caller.permissions.filter((p) => p !== 'privacy.authorize.run')
  await assert.rejects(call(id, payload), /PERMISSION_DENIED/)
  caller.permissions.push('privacy.authorize.run')
  caller.consumes = caller.consumes.filter((k) => k !== id)
  await assert.rejects(call(id, payload), /PERMISSION_DENIED/)
  caller.consumes.push(id)
  plugins.find((p) => p.id === 'privacy').active = false
  await assert.rejects(call(id, payload), /PROVIDER_INACTIVE/)
  caller.active = false
  await assert.rejects(call(id, payload), /PROVIDER_INACTIVE/)
  const ro = fixture(t, true)
  await assert.rejects(
    ro.call('privacy.secret-set', { key: 'key', value: 'fake', revision: '' }),
    /READ_ONLY/,
  )
})
