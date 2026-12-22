import assert from 'node:assert/strict'
import test from 'node:test'
import {
  readCanvasLines,
  resolveEnd,
  resolveLines,
  snapEnd,
  lineBounds,
} from '../../packages/ui/canvas-lines.ts'

test('Canvas endpoints follow each edge at its original fraction as windows move and resize', () => {
  const boxes = new Map([['note', { x: 10, y: 50, width: 200, height: 100 }]])
  const moved = new Map([['note', { x: -20, y: 40, width: 400, height: 200 }]])
  for (const [side, x, y, x2, y2] of [
    ['top', 60, 49, 80, 40],
    ['bottom', 60, 151, 80, 240],
    ['left', 14, 75, -20, 90],
    ['right', 211, 75, 380, 90],
  ]) {
    const end = snapEnd({ x, y }, boxes, 1)
    assert.deepEqual(end.anchor, { id: 'note', side, ratio: 0.25 })
    const result = resolveEnd(end, moved)
    assert.deepEqual(resolveEnd(result, new Map()), { x: x2, y: y2 })
  }
  assert.equal(snapEnd({ x: 4, y: 70 }, boxes, 2).anchor, undefined)
  assert.equal(snapEnd({ x: 4, y: 70 }, boxes, 0.5).anchor.side, 'left')
})
test('Shift locks angles, including when snapping to a window', () => {
  const start = { x: 0, y: 0 }
  const boxes = new Map([['file', { x: 100, y: 40, width: 80, height: 160 }]])
  const p = snapEnd({ x: 95, y: 101 }, boxes, 1, start)
  assert.equal(p.anchor.side, 'left')
  assert.equal(p.x, p.y)
  assert.deepEqual(snapEnd({ x: 35, y: 2 }, boxes, 1, start), { x: 35, y: 0 })
  assert.deepEqual(snapEnd({ x: 2, y: 35 }, boxes, 1, start), { x: 0, y: 35 })
})
test('Line data round trips as geometry and rejects unknown kinds, duplicate ids and bad anchors', () => {
  const start = { x: -5, y: 18 }
  const end = { x: 100, y: 60, anchor: { id: 'note', side: 'right', ratio: 0.4 } }
  const line = { id: 'a', kind: 'both', start, end }
  assert.deepEqual(readCanvasLines([{ ...line, text: 'ignored' }]), [line])
  assert.deepEqual(readCanvasLines(undefined), [])
  assert.equal(readCanvasLines([line, line]), null)
  assert.equal(readCanvasLines([{ ...line, kind: 'unknown' }]), null)
  assert.equal(readCanvasLines([{ ...line, start: { x: 1, y: Infinity } }]), null)
  assert.equal(
    readCanvasLines([{ ...line, end: { ...end, anchor: { ...end.anchor, ratio: 2 } } }]),
    null,
  )
  assert.deepEqual(lineBounds(resolveLines([line], new Map())), [
    { x: -5, y: 18, width: 105, height: 42 },
  ])
})
