export type Point = { x: number; y: number }
export type Viewport = Point & { z: number }
export type Bounds = Point & { width: number; height: number }

export function canvasPoint(view: Viewport, screen: Point): Point {
  if (!Number.isFinite(view.z) || view.z <= 0) throw Error("Invalid zoom level")
  return { x: (screen.x - view.x) / view.z, y: (screen.y - view.y) / view.z }
}

// The document point under the cursor remains fixed. Each editor supplies its own zoom limits.
export function zoomAt(view: Viewport, screen: Point, z: number): Viewport {
  const anchor = canvasPoint(view, screen)
  if (!Number.isFinite(z) || z <= 0) throw Error("Invalid zoom level")
  return z === view.z ? view : { x: screen.x - anchor.x * z, y: screen.y - anchor.y * z, z }
}

export function boxSelection<T extends Bounds>(items: readonly T[], start: Point, end: Point): T[] {
  const left = Math.min(start.x, end.x),
    top = Math.min(start.y, end.y)
  const right = Math.max(start.x, end.x),
    bottom = Math.max(start.y, end.y)
  return items.filter(
    (item) =>
      item.x <= right &&
      item.x + item.width >= left &&
      item.y <= bottom &&
      item.y + item.height >= top,
  )
}

// Pass immutable snapshots. The editor owns this history and drops it when its view closes.
export function editHistory<T>(initial: T, limit = 100) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw Error("Invalid history length")
  const past: T[] = [],
    future: T[] = []
  let current = initial
  return {
    get current() {
      return current
    },
    get canUndo() {
      return !!past.length
    },
    get canRedo() {
      return !!future.length
    },
    commit(next: T) {
      if (Object.is(next, current)) return current
      past.push(current)
      if (past.length > limit) past.shift()
      future.length = 0
      return (current = next)
    },
    undo() {
      if (!past.length) return current
      future.push(current)
      return (current = past.pop()!)
    },
    redo() {
      if (!future.length) return current
      past.push(current)
      return (current = future.pop()!)
    },
  }
}

// Drag payloads are untrusted relative or absolute paths, never content or permissions.
const fileType = 'application/x-studio-file'
export function dragFile(transfer: DataTransfer, path: string) {
  transfer.setData(fileType, path)
}
export function droppedFile(transfer: DataTransfer): string {
  const path = transfer.getData(fileType)
  return /[\\\0]/.test(path) || path.replace(/^\//, '').split('/').some((p) => !p || p === '.' || p === '..')
    ? ''
    : path
}
