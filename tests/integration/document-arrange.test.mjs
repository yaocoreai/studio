import test from 'node:test'
import assert from 'node:assert/strict'
import { arrangeWindows } from '../../plugins/interactive-document/src/arrange.ts'

const nodes = [
  { id: 'a', component: 'File', width: 480, height: 300, props: { src: './a.txt' } },
  { id: 'b', component: 'Note', width: 225, height: 160, props: { text: 'Example' } },
  { id: 'c', component: 'Program', width: 320, height: 520, extensions: { keep: true } },
  { id: 'd', component: 'Other', width: 370, height: 200 },
].map((node) => Object.freeze({ ...node, x: -20, y: 35 }))

for (const mode of ['grid', 'row', 'column']) {
  test(
    'Document ' + mode + ' layout keeps mixed window sizes, data and order without overlap',
    () => {
      const size = { width: 960, height: 720 }
      const result = arrangeWindows(nodes, mode, size)
      for (const [i, node] of result.entries()) {
        assert.deepEqual(node, { ...nodes[i], x: node.x, y: node.y })
        for (const other of result.slice(i + 1)) {
          assert(other.x >= node.x + node.width + 16 || other.y >= node.y + node.height + 16)
        }
      }
      assert.equal(
        new Set(result.map((n) => n.x)).size,
        mode === 'grid' ? 2 : mode === 'row' ? 4 : 1,
      )
      const again = arrangeWindows(result, mode, size)
      assert(again.every((n, i) => n === result[i]))
    },
  )
}
test('Grid uses a single column for narrow viewports and accepts an empty canvas', () => {
  const size = { width: 240, height: 900 }
  assert.deepEqual(arrangeWindows([], 'grid', size), [])
  assert(arrangeWindows(nodes, 'grid', size).every((n) => n.x === 16))
})
