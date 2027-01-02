import type { Bounds, Point } from '@studio/sdk/react'

export type LineKind = 'line' | 'right' | 'left' | 'both'
const sides = ['left', 'right', 'top', 'bottom'] as const
type Side = (typeof sides)[number]
type Anchor = { id: string; side: Side; ratio: number }
export type LineEnd = Point & { anchor?: Anchor }
export type CanvasLine = {
  id: string
  kind: LineKind
  start: LineEnd
  end: LineEnd
}
type Windows = ReadonlyMap<string, Bounds>

export function readCanvasLines(input: unknown): CanvasLine[] | null {
  if (input === undefined) return []
  if (!Array.isArray(input)) return null
  const ids = new Set<string>()
  function readEnd(value: unknown): LineEnd | null {
    if (!value || typeof value !== 'object') return null
    const { x, y, anchor } = value as LineEnd
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    if (anchor === undefined) return { x, y }
    if (
      !anchor ||
      typeof anchor.id !== 'string' ||
      !anchor.id ||
      !sides.includes(anchor.side) ||
      !Number.isFinite(anchor.ratio) ||
      anchor.ratio < 0 ||
      anchor.ratio > 1
    )
      return null
    return {
      x,
      y,
      anchor: { id: anchor.id, side: anchor.side, ratio: anchor.ratio },
    }
  }
  const result: CanvasLine[] = []
  for (const line of input) {
    if (
      !line ||
      typeof line.id !== 'string' ||
      !line.id ||
      ids.has(line.id) ||
      !['line', 'right', 'left', 'both'].includes(line.kind)
    )
      return null
    const start = readEnd(line.start),
      end = readEnd(line.end)
    if (!start || !end) return null
    ids.add(line.id)
    result.push({ id: line.id, kind: line.kind, start, end })
  }
  return result
}

export function resolveEnd(point: LineEnd, windows: Windows): LineEnd {
  const { anchor } = point
  if (!anchor) return point
  const box = windows.get(anchor.id)
  if (!box) return { x: point.x, y: point.y }
  const { side, ratio } = anchor
  const x = box.x + box.width * (side === 'left' ? 0 : side === 'right' ? 1 : ratio)
  const y = box.y + box.height * (side === 'top' ? 0 : side === 'bottom' ? 1 : ratio)
  return { x, y, anchor }
}

export function resolveLines(lines: CanvasLine[], windows: Windows) {
  return lines.map((line) => ({
    ...line,
    start: resolveEnd(line.start, windows),
    end: resolveEnd(line.end, windows),
  }))
}

export function lineBounds(lines: CanvasLine[], windows?: Windows): Bounds[] {
  const paths = windows
    ? routeLines(lines, windows).map((route) => route.points)
    : lines.map((l) => [l.start, l.end])
  return paths.map((points) => {
    const xs = points.map((p) => p.x),
      ys = points.map((p) => p.y)
    const x = Math.min(...xs),
      y = Math.min(...ys)
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
  })
}

// Shift constrains the ray first. Intersect it with the edge so snapping keeps the angle.
export function snapEnd(raw: Point, windows: Windows, zoom: number, origin?: Point): LineEnd {
  let p = { ...raw }
  let dx = 0,
    dy = 0
  if (origin) {
    const angle =
      (Math.round(Math.atan2(raw.y - origin.y, raw.x - origin.x) / (Math.PI / 4)) * Math.PI) / 4
    dx = Math.round(Math.cos(angle) * Math.SQRT2)
    dy = Math.round(Math.sin(angle) * Math.SQRT2)
    const length = ((raw.x - origin.x) * dx + (raw.y - origin.y) * dy) / (dx * dx + dy * dy)
    p = { x: origin.x + dx * length, y: origin.y + dy * length }
  }
  let closest: LineEnd = p
  let distance = 10 / zoom
  for (const [id, b] of windows) {
    if (!(b.width > 0 && b.height > 0)) continue
    for (const side of sides) {
      const vertical = side === 'left' || side === 'right'
      const fixed = vertical
        ? b.x + (side === 'right' ? b.width : 0)
        : b.y + (side === 'bottom' ? b.height : 0)
      const delta = fixed - (vertical ? p.x : p.y)
      if (Math.abs(delta) > distance) continue
      const direction = vertical ? dx : dy
      if (origin && !direction && delta !== 0) continue
      const offset = origin && direction ? (delta * (vertical ? dy : dx)) / direction : 0
      const min = vertical ? b.y : b.x
      const size = vertical ? b.height : b.width
      const pos = (vertical ? p.y : p.x) + offset
      if (origin && direction && (pos < min || pos > min + size)) continue
      const value = Math.max(min, Math.min(min + size, pos))
      const x = vertical ? fixed : value,
        y = vertical ? value : fixed
      const d = Math.hypot(x - p.x, y - p.y)
      if (d <= distance) {
        closest = { x, y, anchor: { id, side, ratio: (value - min) / size } }
        distance = d
      }
    }
  }
  return closest
}

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)

// Clip a segment against the open interior. Travel along the clearance boundary is legal.
function crosses(a: Point, b: Point, box: Bounds) {
  let enter = 0,
    exit = 1
  for (const axis of ['x', 'y'] as const) {
    const lo = box[axis],
      hi = lo + (axis === 'x' ? box.width : box.height)
    const delta = b[axis] - a[axis]
    if (!delta) {
      if (a[axis] <= lo + 1e-8 || a[axis] >= hi - 1e-8) return false
    } else {
      const t = (lo - a[axis]) / delta,
        u = (hi - a[axis]) / delta
      enter = Math.max(enter, Math.min(t, u))
      exit = Math.min(exit, Math.max(t, u))
    }
  }
  return enter < exit
}

function orthogonal(a: Point, b: Point, boxes: Bounds[]) {
  const clear = (p: Point, q: Point) => !boxes.some((box) => crosses(p, q, box))
  if ((a.x === b.x || a.y === b.y) && clear(a, b)) return [a, b]
  for (const corner of [
    { x: a.x, y: b.y },
    { x: b.x, y: a.y },
  ]) {
    if (clear(a, corner) && clear(corner, b)) return [a, corner, b]
  }
  // Search only rows and columns touching obstacle edges. The incoming axis
  // matters because a turn costs more than continuing straight.
  const xs = [...new Set([a.x, b.x, ...boxes.flatMap((r) => [r.x, r.x + r.width])])].sort(
    (x, y) => x - y,
  )
  const ys = [...new Set([a.y, b.y, ...boxes.flatMap((r) => [r.y, r.y + r.height])])].sort(
    (x, y) => x - y,
  )
  type Step = {
    i: number
    j: number
    horizontal: boolean
    cost: number
    score: number
    prev?: Step
  }
  const queue: Step[] = []
  const best = new Map<number, number>()
  function push(i: number, j: number, horizontal: boolean, cost: number, prev?: Step) {
    const key = 2 * (j * xs.length + i) + Number(horizontal)
    if (cost >= (best.get(key) ?? Infinity)) return
    best.set(key, cost)
    const score = cost + Math.abs(xs[i] - b.x) + Math.abs(ys[j] - b.y)
    let l = 0,
      r = queue.length
    while (l < r) {
      const mid = (l + r) >>> 1
      if (queue[mid].score > score) l = mid + 1
      else r = mid
    }
    queue.splice(l, 0, { i, j, horizontal, cost, score, prev })
  }
  push(xs.indexOf(a.x), ys.indexOf(a.y), true, 0)
  while (queue.length) {
    const s = queue.pop()!
    if (s.cost !== best.get(2 * (s.j * xs.length + s.i) + Number(s.horizontal))) continue
    const p = { x: xs[s.i], y: ys[s.j] }
    if (p.x === b.x && p.y === b.y) {
      const path = [p]
      for (let t: Step | undefined = s; t?.prev; t = t.prev) {
        if (!t.prev.prev || t.horizontal !== t.prev.horizontal)
          path.push({ x: xs[t.prev.i], y: ys[t.prev.j] })
      }
      return path.reverse()
    }
    for (const [i, j] of [
      [s.i - 1, s.j],
      [s.i + 1, s.j],
      [s.i, s.j - 1],
      [s.i, s.j + 1],
    ]) {
      if (xs[i] === undefined || ys[j] === undefined) continue
      const q = { x: xs[i], y: ys[j] },
        h = j === s.j
      if (clear(p, q))
        push(i, j, h, s.cost + distance(p, q) + (s.prev && h !== s.horizontal ? 24 : 0), s)
    }
  }
}

type Route = { points: Point[]; radius: number }
export function routeLines(lines: CanvasLine[], windows: Windows): Route[] {
  const lanes = new Map<string, number>()
  const boxes = [...windows.values()]
  return lines.map(({ start, end }) => {
    if (!start.anchor && !end.anchor && !boxes.some((box) => crosses(start, end, box)))
      return { points: [start, end], radius: 0 }
    const source = start.anchor && windows.get(start.anchor.id)
    const target = end.anchor && windows.get(end.anchor.id)
    const key = JSON.stringify([start.anchor?.id, end.anchor?.id].sort())
    const count = lanes.get(key) ?? 0
    lanes.set(key, count + 1)
    const offset = Math.ceil(count / 2) * (count % 2 ? 1 : -1) * 10
    const pairs: [Side, Side][] = []
    if (source && target && source !== target) {
      const dx = Math.max(target.x - source.x - source.width, source.x - target.x - target.width)
      const dy = Math.max(target.y - source.y - source.height, source.y - target.y - target.height)
      if (dx > 0) pairs.push(source.x < target.x ? ['right', 'left'] : ['left', 'right'])
      if (dy > 0) pairs.push(source.y < target.y ? ['bottom', 'top'] : ['top', 'bottom'])
      if (dy > dx) pairs.reverse()
    }
    pairs.push([start.anchor?.side ?? 'left', end.anchor?.side ?? 'right'])
    function port(p: LineEnd, side: Side, pad: number) {
      const box = p.anchor && windows.get(p.anchor.id)
      if (!box || !p.anchor) return [p, p]
      const size = side === 'left' || side === 'right' ? box.height : box.width
      const ratio = Math.min(1, Math.max(0, p.anchor.ratio + offset / Math.max(1, size)))
      const edge = resolveEnd({ ...p, anchor: { ...p.anchor, side, ratio } }, windows)
      return [
        edge,
        {
          x: edge.x + (side === 'left' ? -pad : side === 'right' ? pad : 0),
          y: edge.y + (side === 'top' ? -pad : side === 'bottom' ? pad : 0),
        },
      ]
    }
    for (const [from, to] of pairs) {
      for (const pad of [16 + Math.min(count, 5) * 6, 6, 1]) {
        const obstacles = boxes.map((r) => ({
          x: r.x - pad,
          y: r.y - pad,
          width: r.width + 2 * pad,
          height: r.height + 2 * pad,
        }))
        const [a, p] = port(start, from, pad),
          [b, q] = port(end, to, pad)
        if (boxes.some((r) => crosses(a, p, r) || crosses(b, q, r))) continue
        if (obstacles.some((r) => crosses(p, p, r) || crosses(q, q, r))) continue
        const middle = orthogonal(p, q, obstacles)
        if (!middle) continue
        const points: Point[] = []
        for (const point of [a, ...middle, b]) {
          const last = points.at(-1),
            prev = points.at(-2)
          if (last && !distance(last, point)) continue
          if (
            prev &&
            last &&
            ((prev.x === last.x && last.x === point.x) || (prev.y === last.y && last.y === point.y))
          )
            points.pop()
          points.push(point)
        }
        if (points.length > 1) return { points, radius: Math.min(14, pad * 2) }
      }
    }
    return { points: [start, end], radius: 0 }
  })
}

export function roundedPath(points: Point[], radius: number) {
  const xy = (p: Point) => p.x + ' ' + p.y
  let d = 'M' + xy(points[0])
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1]
    const r = Math.min(radius, distance(a, b) / 2, distance(b, c) / 2)
    const toward = (p: Point) =>
      xy({
        x: b.x + ((p.x - b.x) * r) / distance(b, p),
        y: b.y + ((p.y - b.y) * r) / distance(b, p),
      })
    d += ' L' + toward(a) + ' Q' + xy(b) + ' ' + toward(c)
  }
  return d + ' L' + xy(points[points.length - 1])
}
