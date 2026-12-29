import test from 'node:test'
import assert from 'node:assert/strict'
import { installedFormat, viewAssets } from '../../packages/contracts/project.mjs'
import { build } from 'esbuild'

test('Third-party formats bind identities and reject unsafe entries', () => {
  const meta = { id: 'demo', viewBundle: 'view.js', host: 'host.js' }
  const parse = (options) =>
    installedFormat({ ...meta, portable: { extension: '.demo', entry: 'index.md', ...options } })
  assert.equal(parse({}).plugin, 'demo')
  for (const options of [
    { plugin: 'other' },
    { includeHidden: ['.env'] },
    { extension: '' },
    { entry: '../index.md' },
    { alternateEntries: ['../data'] },
    { metadata: { file: '.env', entryField: 'entry' } },
  ])
    assert.throws(() => parse(options), /invalid/i)
  for (const name of ['../file.js', 'host.js', 'view.js', 'app.js', 'preview.html'])
    assert.throws(
      () => viewAssets({ ...meta, assets: { [name]: { entry: 'src/script.ts' } } }),
      /invalid/i,
    )
})

test('Project SDK enforces relative paths and versioned filtered saves', async () => {
  const result = await build({
    entryPoints: ['packages/sdk/project.ts'],
    bundle: true,
    write: false,
    format: 'esm',
  })
  const { projectFiles } = await import(
    'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
  )
  const calls = []
  const project = projectFiles({ api: async (op, args) => calls.push([op, args]) }, 'demo.outline')
  for (const path of ['', 'a/../b', '/b', 'a//b', 'a\\b'])
    assert.throws(() => project.read(path), /path/i)
  await project.list()
  await project.list('sub', undefined, {metadata:true})
  assert.deepEqual(calls.splice(0), [
    ['list',{path:'demo.outline'}],
    ['list',{path:'demo.outline/sub',metadata:true}],
  ])
  await project.create({ 'index.md': 'hello' })
  await project.read('a/b.md')
  await project.save('a/b.md', 'updated', 'revision')
  assert.deepEqual(calls, [
    [
      'save',
      { path: 'demo.outline', directory: true, text: '', template: { 'index.md': 'hello' } },
    ],
    ['read', { path: 'demo.outline/a/b.md' }],
    [
      'save',
      { path: 'demo.outline/a/b.md', text: 'updated', revision: 'revision', returnRead: true },
    ],
  ])
})

test('Editor coordinates, reverse selection, drag and bounded history', async () => {
  const { canvasPoint, zoomAt, boxSelection, dragFile, droppedFile, dragFiles, droppedFiles, editHistory } =
    await import('../../packages/sdk/editor.ts')
  const view = { x: 20, y: -20, z: 0.5 },
    anchor = { x: 80, y: 45 }
  assert.deepEqual(canvasPoint(zoomAt(view, anchor, 2), anchor), canvasPoint(view, anchor))
  assert.throws(() => zoomAt(view, anchor, 0))
  const item = { x: -5, y: 5, width: 10, height: 10 }
  assert.deepEqual(boxSelection([item, { ...item, x: 90 }], anchor, { x: 0, y: 0 }), [item])
  const history = editHistory(0, 2)
  for (const value of [1, 2, 3]) history.commit(value)
  assert.equal(history.undo(), 2)
  assert.equal(history.undo(), 1)
  assert(!history.canUndo)
  assert.equal(history.redo(), 2)
  history.commit(5)
  assert(!history.canRedo)
  const map = new Map()
  const transfer = { setData: map.set.bind(map), getData: map.get.bind(map) }
  dragFile(transfer, 'demo/index.md')
  assert.equal(droppedFile(transfer), 'demo/index.md')
  dragFile(transfer, '../other')
  assert.equal(droppedFile(transfer), '')
  dragFiles(transfer, ['a.md','d/b.md','a.md'], 'd')
  assert.deepEqual(droppedFiles(transfer), {paths:['a.md','d/b.md'],scope:'d'})
  dragFile(transfer, 'unrelated.md')
  transfer.setData('application/x-studio-files', '{')
  assert.deepEqual(droppedFiles(transfer).paths, [])
  for (const unsafe of ['../escape','a//b','a/./b','a\0b','a\\b',null]) {
    dragFiles(transfer,['a.md',unsafe],'')
    assert.deepEqual(droppedFiles(transfer).paths,[])
  }
})

test('Cross-view forms preserve the original draft revision', async () => {
  const result = await build({
    entryPoints: ['packages/sdk/catalog.ts'],
    bundle: true,
    write: false,
    format: 'cjs',
    plugins: [
      {
        name: 'settings-test',
        setup(builder) {
          builder.onResolve({ filter: /^(react|\.\/index)$/ }, ({ path }) => ({
            path,
            namespace: 'mock',
          }))
          builder.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
            contents:
              'export const useMemo = f => f(), useEffect = () => {}, useStudio = () => ({api: globalThis.settingsApi})',
          }))
        },
      },
    ],
  })
  const { runInNewContext } = await import('node:vm')
  const module = { exports: {} }
  const writes = []
  let revision = 'first'
  runInNewContext(result.outputFiles[0].text, {
    module,
    settingsApi(op, args) {
      assert.equal(op, 'pluginSetting')
      if (args.action === 'write') writes.push(args.revision)
      return { revision, value: 'value' }
    },
  })
  const caller = module.exports.usePluginSettings('demo')
  const overlay = module.exports.usePluginSettings('demo')
  const draft = await caller.snapshot('profile')
  assert.equal(draft.value, 'value')
  revision = 'new'
  await overlay.get('profile')
  await overlay.set('profile', 'edit', draft.revision)
  await overlay.set('profile', 'edit')
  assert.deepEqual(writes, ['first', 'new'])
})

test('Optional list metadata stays scoped to ordinary files, including read-only views', async t => {
  const fs = await import('node:fs')
  const { join } = await import('node:path')
  const { filesystem } = await import('../../packages/services/files.mjs')
  const root = fs.mkdtempSync(join(fs.realpathSync((await import('node:os')).tmpdir()), 'metadata-'))
  t.after(() => fs.rmSync(root,{recursive:true,force:true}))
  fs.mkdirSync(join(root,'folder'))
  for (const name of ['ok','guarded']) fs.writeFileSync(join(root,name),'abc')
  if (process.platform !== 'win32') fs.symlinkSync('ok',join(root,'link'))
  const files = filesystem({root,home:join(root,'.studio'),readonly:true,
    filters:[{slot:'file.guard',match:p=>p.endsWith('guarded'),run:()=>({exportable:false})}]})
  assert(files.list().every(row => !('modified' in row)))
  const rows = files.list('',undefined,true)
  const item = rows.find(row=>row.name==='ok')
  assert.equal(item.size,3)
  assert.equal(item.modified,fs.statSync(join(root,'ok')).mtimeMs)
  assert(rows.filter(row=>row!==item).every(row=>!('modified' in row || 'created' in row || 'size' in row)))
})
