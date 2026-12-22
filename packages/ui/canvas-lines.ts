import type { Bounds, Point } from '@studio/sdk'

export type LineKind = 'line' | 'right' | 'left' | 'both'
const sides = ['left', 'right', 'top', 'bottom'] as const
type Side = (typeof sides)[number]
type Anchor = { id: string; side: Side; ratio: number }
export type LineEnd = Point & { anchor?: Anchor }
export type CanvasLine = { id: string; kind: LineKind; start: LineEnd; end: LineEnd }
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
    return { x, y, anchor: { id: anchor.id, side: anchor.side, ratio: anchor.ratio } }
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

export function lineBounds(lines: CanvasLine[]): Bounds[] {
  return lines.map(({ start: a, end: b }) => ({
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  }))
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
