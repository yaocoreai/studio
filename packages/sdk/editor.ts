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

const filesType = 'application/x-studio-files'
/** Drag only paths. Receivers must resolve and authorize them before use. */
export function dragFiles(transfer: DataTransfer, paths: string[], scope: string) {
  transfer.effectAllowed = 'copyMove'
  transfer.setData(filesType, JSON.stringify({ paths, scope }))
}
export function hasFileDrag(transfer: DataTransfer) {
  return transfer.types.includes(filesType)
}
export function droppedFiles(transfer: DataTransfer) {
  const payload = transfer.getData(filesType)
  if (!payload) {
    const path = droppedFile(transfer)
    return { paths: path ? [path] : [], scope: '' }
  }
  try {
    const { paths, scope } = JSON.parse(payload)
    if (
      typeof scope === 'string' &&
      Array.isArray(paths) &&
      paths.length &&
      paths.every(
        (p) =>
          typeof p === 'string' &&
          !/[\\\x00-\x1f]/.test(p) &&
          p
            .replace(/^\//, '')
            .split('/')
            .every((part) => part && part !== '.' && part !== '..'),
      )
    )
      return { paths: [...new Set<string>(paths)], scope }
  } catch {
    // A malformed group must not turn into a different single-file operation.
  }
  return { paths: [] as string[], scope: '' }
}
