import test from 'node:test'
import assert from 'node:assert/strict'
import { parseBoard, packBoard, template } from '../../plugins/document/src/model.ts'
test('Stable column IDs take precedence over conflicting labels and completion flags', () => {
  const ids = ['todo', 'in-progress', 'done']
  const input = {
    version: 1,
    columns: ids.map((id) => ({ id, name: 'in-progress', color: '#333333', done: id !== 'done' })),
    cards: ids.map((id) => ({ id, title: id, notes: '', files: [], column: id })),
  }
  const result = JSON.parse(packBoard(input))
  assert.deepEqual(result.cards, input.cards)
  assert.deepEqual(result.columns, template['index.json'].board.columns)
})

test('Fixed board columns preserve attachments and custom metadata', () => {
  const board = {
    version: 1,
    workflow: 1,
    status: 'Review',
    columns: [{ id: 'review', name: 'Review', done: false, color: '#229988' }],
    cards: [
      {
        id: '1',
        column: 'review',
        title: 'Proofread',
        notes: 'Keep',
        files: ['draft.md'],
        extensions: { custom: { label: 'v1' } },
      },
    ],
  }
  const fixed = JSON.parse(packBoard(parseBoard(board)))
  for (const key of ['workflow', 'status']) {
    assert(!Object.hasOwn(fixed, key))
    assert(!Object.hasOwn(template['index.json'].board, key))
  }
  assert.deepEqual(
    fixed.columns.map((c) => c.name),
    ['todo', 'in-progress', 'done'],
  )
  assert.deepEqual(fixed.cards, [{ ...board.cards[0], column: 'todo' }])
  assert.equal(board.cards[0].column, 'review')
  board.columns[0].done = true
  assert.equal(parseBoard(board).cards[0].column, 'done')
  assert.throws(() => parseBoard({ ...board, columns: [] }))
  assert.throws(() => parseBoard([{ title: 'Tasks', stage: 2 }]), /invalid board/i)
  assert.equal(template['index.json'].canvas.nodes[0].component, 'Program')
})

import { documentEntries } from '../../plugins/document/src/document-entry.ts'
test('MDX resolves exact, primary and default without crossing directory or protection boundaries', async () => {
  const root = ['index.mdx', 'index-zh.mdx', 'index-zh-CN.mdx', 'index.jsx'].map((name) => ({
    name,
  }))
  const get = async (options = {}, items = root) =>
    (
      await documentEntries(items, './index.mdx', { language: 'zh_CN', ...options }, () =>
        assert.fail(),
      )
    ).resolved.entry
  assert.equal(await get(), 'index-zh-CN.mdx')
  assert.equal(await get({ language: 'zh-TW' }), 'index-zh.mdx')
  assert.equal(await get({ language: 'fr' }), 'index.mdx')
  assert.equal(await get({ followDocumentLanguage: false }), 'index.mdx')
  assert.equal(await get({ documentEntry: 'index.jsx' }), 'index-zh-CN.mdx')
  await assert.rejects(documentEntries(root, './index.jsx', {}, () => []))
  assert.equal(
    await get({ documentEntry: '../foo.mdx' }, [...root, { name: 'index-zh-cn.mdx' }]),
    'index-zh.mdx',
  )
  assert.equal(
    await get(
      {},
      root.map((f) => ({ ...f, guarded: f.name.includes('-') })),
    ),
    'index.mdx',
  )
})
