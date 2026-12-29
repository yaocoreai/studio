import test from 'node:test'
import assert from 'node:assert/strict'
import ux from '../../plugins/ux/plugin.json' with { type: 'json' }
import ax from '../../plugins/document/plugin.json' with { type: 'json' }
import { template, parseBoard, indexFile } from '../../plugins/ux/src/model.ts'
import { template as original } from '../../plugins/document/src/model.ts'
import { documentEntries } from '../../plugins/ux/src/document-entry.ts'
import { execute } from '../../plugins/ux/server/capabilities.mjs'

test('UX has its own plugin registration, provider, slots, commands and project type', () => {
  assert.equal(ux.id, 'ux')
  assert.equal(ux.portable.extension, '.ux')
  assert.equal(ux.portable.plugin, 'ux')
  assert.notEqual(ux.server.endpoint, ax.server.endpoint)
  for (const slot of ux.exposes.slots)
    assert.ok(!ax.exposes.slots.some((other) => slot.id === other.id))
  for (const key of ux.contributes.keybindings) assert.ok(key.id.startsWith('ux.'))
  assert.deepEqual(
    ux.contributes.keybindings.map((k) => k.keys),
    ax.contributes.keybindings.map((k) => k.keys),
  )
  assert.throws(() =>
    execute(
      'get-project',
      { project: 'Other.ax' },
      { files: {}, state: {}, projectAt: () => ({ projectType: 'document:ai' }) },
    ),
  )
})

test('UX opens an image homepage and keeps a separate theme document', () => {
  assert.equal(template[indexFile].project.type, 'ux')
  assert.equal(template[indexFile].project.entry, './index.mdx')
  assert.deepEqual(template[indexFile].board, original[indexFile].board)
  assert.equal(indexFile, 'index.json')
  const board = structuredClone(template[indexFile].board)
  board.cards.push({ id: 'a', title: 'Review', notes: '', files: [], column: 'done' })
  assert.equal(parseBoard(board).cards[0].column, 'done')
  assert.deepEqual(template[indexFile].project.views, ['canvas', 'board', 'play'])
  assert.throws(() => parseBoard({ ...board, cards: [...board.cards, ...board.cards] }))
})

test('UX selects only the accessible homepage', async () => {
  const files = ['index.mdx', 'theme-zh.mdx', 'theme.mdx'].map((name) => ({ name }))
  assert.equal((await documentEntries(files)).resolved.entry, 'index.mdx')
  files[0].guarded = true
  await assert.rejects(documentEntries(files))
  await assert.rejects(documentEntries([]))
})

test('Both plugins preserve sibling data, reject malformed indexes and share a single revision', async () => {
  for (const model of [
    await import('../../plugins/ux/src/model.ts'),
    await import('../../plugins/document/src/model.ts'),
  ]) {
    assert.deepEqual(Object.keys(model.template).sort(), [
      'index.json',
      'index.mdx',
      ...(model.template === template ? ['theme.mdx'] : []),
    ])
    const index = model.newIndex('Test.ux')
    index.custom = { keep: true }
    const next = model.readIndex(
      model.packIndex(index, 'board', {
        ...index.board,
        cards: [{ id: 'a', title: 'Review', column: 'todo', notes: '', files: [] }],
      }),
    )
    assert.deepEqual(next.project, index.project)
    assert.deepEqual(next.canvas, index.canvas)
    assert.deepEqual(next.custom, index.custom)
    for (const invalid of [{ version: 2 }, { canvas: [] }, { project: null }, { board: null }])
      assert.throws(() => model.readIndex(JSON.stringify({ ...index, ...invalid })))
    const api = async (op, args) => {
      assert.equal(op, 'save')
      assert.equal(args.revision, 'original')
      assert.equal(args.returnRead, true)
      return { revision: 'new', protectedFields: true }
    }
    await assert.rejects(
      model.saveIndex({ api }, 'Test.ux/index.json', 'original', JSON.stringify(next)),
    )
  }
})

test('Portable metadata can target a nested object without changing flat formats', async () => {
  const { installedFormat, projectMetadata } = await import('../../packages/contracts/project.mjs')
  const format = {
    extension: '.sample',
    entry: 'main.md',
    metadata: { file: 'data.json', entryField: 'entry', section: 'info' },
  }
  const verify = (portable) => installedFormat({ id: 'sample', viewBundle: 'view.js', portable })
  const schema = verify(format).metadata
  const root = { info: { entry: 'other.md' }, entry: 'main.md' }
  assert.equal(projectMetadata(root, schema).entry, 'other.md')
  assert.equal(projectMetadata(root, {}).entry, 'main.md')
  assert.equal(projectMetadata({}, schema), undefined)
  assert.equal(projectMetadata({ info: [] }, schema), undefined)
  assert.throws(() => verify({ ...format, metadata: { ...schema, section: '../other' } }))
})

test('Page versions preserve prose, validate image paths, reject invalid areas and keep distinct targets', async () => {
  const { parsePage, pageText, blankPage } = await import('../../plugins/ux/src/page.ts')
  const { readFileSync, existsSync } = await import('node:fs')
  const root = 'examples/forma.ux/'
  const read = (name) => readFileSync(root + name, 'utf8')
  const index = JSON.parse(read('index.json'))
  assert.equal(index.project.entry, './index.mdx')
  assert.equal(existsSync(root + 'home.mdx'), false)
  const pages = index.canvas.nodes.filter(
    (n) => n.component === 'File' && n.props.src !== './theme.mdx',
  )
  assert.equal(pages.length, 7)
  let spots = 0
  for (const n of pages) {
    assert.equal(n.height, undefined)
    for (const version of parsePage(read(n.props.src)).versions) {
      assert.ok(existsSync(root + version.image))
      for (const h of version.hotspots) {
        assert.ok(pages.some((other) => other.props.src === './' + h.target))
        spots++
      }
    }
  }
  assert.equal(spots, 41)
  const text = blankPage('Home').replaceAll('\n', '\r\n') + 'Notes'
  const page = parsePage(read('index.mdx'))
  const updated = pageText(text, page)
  assert.ok(updated.endsWith('\r\nNotes'))
  assert.deepEqual(parsePage(updated), page)
  assert.throws(() => parsePage(updated + text))
  assert.throws(() => parsePage(updated.replace('asset/', '../')))
  assert.throws(() => parsePage(updated.replace('asset/', 'asset/../')))
  page.versions[0].hotspots[0].width = 2
  assert.throws(() => parsePage(pageText(text, page)))
})

test('Each UX skill describes an image version and a matching page node', async () => {
  const { parsePage } = await import('../../plugins/ux/src/page.ts')
  const { readFileSync, existsSync } = await import('node:fs')
  for (const suffix of ['', '.zh', '.ja', '.ko', '.de']) {
    const guide = readFileSync('plugins/ux/skill/SKILL' + suffix + '.md', 'utf8')
    assert.match(guide, /theme\.mdx/)
    assert.match(guide, /index\.mdx/)
    const page = parsePage(guide)
    const node = JSON.parse(guide.match(/```json\n([\s\S]*?)\n```/)[1])
    assert.equal(node.props.src, './' + page.id + '.mdx')
    assert.equal(node.height, undefined)
    for (const [, link] of guide.matchAll(/\]\((\.\/[^)]+)\)/g))
      assert(existsSync('plugins/ux/skill/' + link))
  }
})

test('UX protects project roots, checks historical references and ignores touching edges', async () => {
  const { requiredFile, conflictingTarget, pageReferences } =
    await import('../../plugins/ux/src/page.ts')
  for (const name of ['theme.mdx', 'index.mdx', 'index.json']) {
    assert(requiredFile('Demo.ux', 'Demo.ux/' + name))
    assert(!requiredFile('Demo.ux', 'Demo.ux/asset/' + name))
  }
  const spot = { x: 0.1, y: 0, width: 0.2, height: 0.5, target: 'shop.mdx' }
  assert.equal(conflictingTarget([spot], { ...spot, x: 0.3 }), undefined)
  assert.equal(conflictingTarget([spot], spot, 0), undefined)
  assert.equal(conflictingTarget([spot], { ...spot, x: 0.29 }), 'shop.mdx')
  const page = {
    versions: [
      { id: 'v1', image: 'asset/old.png', hotspots: [spot] },
      { id: 'v2', image: 'asset/new.png', hotspots: [] },
    ],
  }
  for (const path of ['shop.mdx', 'asset/old.png'])
    assert.deepEqual(
      pageReferences(page, (f) => f === path),
      ['v1'],
    )
})
