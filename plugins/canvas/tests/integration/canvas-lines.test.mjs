import assert from 'node:assert/strict'
import test from 'node:test'
import {
  readCanvasLines,
  resolveEnd,
  resolveLines,
  routeLines,
  roundedPath,
  snapEnd,
  lineBounds,
} from '../../../../packages/ui/canvas-lines.ts'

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

test('Project routes avoid intervening windows, separate repeated edges and fit all turns', () => {
  const boxes = new Map([
    ['a', { x: 0, y: 0, width: 100, height: 100 }],
    ['b', { x: 400, y: 0, width: 100, height: 100 }],
    ['block', { x: 180, y: -15, width: 120, height: 140 }],
  ])
  const end = (id) => ({ x: 0, y: 0, anchor: { id, side: 'right', ratio: 0.5 } })
  const line = { id: '1', kind: 'both', start: end('a'), end: end('b') }
  const saved = structuredClone(line)
  const lines = [line, { ...line, id: '2' }]
  const routes = routeLines(lines, boxes)
  assert.notDeepEqual(routes[0].points[0], routes[1].points[0])
  const bounds = lineBounds(lines, boxes)
  for (const [i, { points, radius }] of routes.entries()) {
    assert.equal(points[0].x, 100)
    assert.equal(points.at(-1).x, 400)
    assert.match(roundedPath(points, radius), / Q/)
    assert(points.some((p) => p.y < -15 || p.y > 125))
    for (const [j, p] of points.entries()) {
      assert(p.y >= bounds[i].y && p.y <= bounds[i].y + bounds[i].height)
      if (!j) continue
      const q = points[j - 1]
      assert(p.x === q.x || p.y === q.y)
      assert(
        Math.max(p.x, q.x) <= 180 ||
          Math.min(p.x, q.x) >= 300 ||
          Math.max(p.y, q.y) <= -15 ||
          Math.min(p.y, q.y) >= 125,
      )
    }
  }
  boxes.set('b', { x: 0, y: 116, width: 100, height: 80 })
  assert.deepEqual(
    routeLines([line], boxes)[0].points.map(({ x, y }) => [x, y]),
    [
      [50, 100],
      [50, 116],
    ],
  )
  assert.deepEqual(line, saved)
})

test('Free segments stay straight in open space and overlapping boxes have finite fallback paths', () => {
  const line = { id: '1', kind: 'line', start: { x: 10, y: 10 }, end: { x: 60, y: 60 } }
  const boxes = new Map()
  assert.equal(roundedPath(routeLines([line], boxes)[0].points, 10), 'M10 10 L60 60')
  boxes.set('overlap', { x: 0, y: 0, width: 100, height: 100 })
  assert.equal(roundedPath(routeLines([line], boxes)[0].points, 10), 'M10 10 L60 60')
})
