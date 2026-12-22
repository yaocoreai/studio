import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { centeredView, restoreCanvas, origin } from '../../plugins/workspace/src/canvas-state.ts'
import { pairFor, sameType } from '../../plugins/files/src/difference.ts'

test('Workspace mode slots do not pass file contents to their providers', () => {
  const { workspace, files } = JSON.parse(readFileSync('dist/official.json', 'utf8'))
  for (const id of ['workspace.canvas', 'workspace.difference']) {
    const slots = workspace.exposes.slots.filter((slot) => slot.id === id)
    assert.equal(slots.length, 1)
    assert.equal(slots[0].multiple, false)
    assert.equal(slots[0].context, undefined)
  }
  assert.deepEqual(
    files.contributions.filter((row) =>
      ['workspace.canvas', 'workspace.difference'].includes(row.slot),
    ),
    [{ slot: 'workspace.difference', id: 'files.difference', render: true }],
  )
  assert(
    !files.contributions.some((row) => row.slot === 'layout.overlay' && row.id === 'comparison'),
  )
})
test('Difference mode prefers like types and keeps the surviving open file when a tab closes', () => {
  const a = { path: 'a.md', ext: '.md' },
    b = { path: 'b.txt', ext: '.txt' },
    c = { path: 'c.MD', ext: '.MD' }
  assert.deepEqual(pairFor([], ''), [undefined, undefined])
  assert.deepEqual(pairFor([a], a.path), [a, undefined])
  assert.deepEqual(pairFor([b, a, c], a.path), [a, c])
  assert.deepEqual(pairFor([b, a, c], a.path, c.path, a.path), [c, a])
  assert.deepEqual(pairFor([b, c], c.path, a.path, c.path), [b, c])
  assert.deepEqual(pairFor([b], b.path, a.path, b.path), [b, undefined])
  assert.deepEqual(pairFor([b, c, a], b.path, 'closed.md', c.path), [a, c])
  assert.equal(sameType(a, c), true)
  assert.equal(sameType(a, b), false)
})

test('Canvas restores only valid geometry for open files', () => {
  const paths = new Set(['a.md', 'b.md'])
  const box = { x: -82, y: 27, width: 600, height: 390 }
  const view = { x: 109, y: -23, z: 0.75 }
  const saved = {
    active: 'a.md',
    front: 'closed.md',
    maximized: 'a.md',
    view,
    windows: [
      { path: 'a.md', ...box, text: 'ignored' },
      { path: 'closed.md', ...box },
      { path: 'b.md', ...box, width: -1 },
      null,
    ],
  }
  const result = restoreCanvas(saved, paths)
  assert.deepEqual([...result.boxes], [['a.md', box]])
  assert.deepEqual(result.view, view)
  assert.equal(result.front, undefined)
  assert.equal(result.maximized, 'a.md')
  assert.deepEqual(restoreCanvas(saved, new Set()).view, origin)
  assert.deepEqual(restoreCanvas({ ...saved, view: { ...view, z: 0 } }, paths).view, origin)
})

test('Entering the canvas centers the whole group at actual size, including negative positions', () => {
  const size = { width: 800, height: 600 }
  const boxes = [
    { x: -500, y: -100, width: 400, height: 250 },
    { x: 300, y: 200, width: 600, height: 500 },
  ]
  assert.deepEqual(centeredView(boxes, size), { x: 200, y: 0, z: 1 })
  assert.deepEqual(centeredView(boxes.slice(0, 1), size), { x: 700, y: 275, z: 1 })
  assert.deepEqual(centeredView([], size), origin)
  assert(centeredView(boxes, size, true).z < 1)
})
