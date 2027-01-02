import type { Bounds, Viewport } from '@studio/sdk/react'

export const origin = { x: 0, y: 0, z: 1 }

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

// Only open ordinary files can receive a window. Never restore file metadata from layout state.
export function restoreCanvas(value: unknown, paths: Set<string>) {
  const saved = record(value) ? value : {}
  const file = (path: unknown) => (typeof path === 'string' && paths.has(path) ? path : undefined)
  const boxes = new Map<string, Bounds>()
  if (Array.isArray(saved.windows))
    for (const row of saved.windows) {
      if (!record(row)) continue
      const path = file(row.path)
      const { x, y, width, height } = row
      if (
        path &&
        finite(x) &&
        finite(y) &&
        finite(width) &&
        finite(height) &&
        width >= 300 &&
        height >= 150 &&
        width <= 8192 &&
        height <= 8192
      )
        boxes.set(path, { x, y, width, height })
    }
  const active = file(saved.active)
  const v = saved.view
  const view: Viewport =
    active && record(v) && finite(v.x) && finite(v.y) && finite(v.z) && v.z >= 0.01 && v.z <= 3
      ? { x: v.x, y: v.y, z: v.z }
      : origin
  return {
    view,
    boxes,
    active,
    first: file(saved.first),
    front: file(saved.front),
    maximized: file(saved.maximized),
  }
}

export function centeredView(
  windows: Bounds[],
  size: { width: number; height: number },
  fit = false,
): Viewport {
  if (!windows.length) return origin
  const left = Math.min(...windows.map((b) => b.x))
  const top = Math.min(...windows.map((b) => b.y))
  const width = Math.max(...windows.map((b) => b.x + b.width)) - left
  const height = Math.max(...windows.map((b) => b.y + b.height)) - top
  const z = fit
    ? Math.max(0.01, Math.min(2, (size.width - 44) / width, (size.height - 44) / height))
    : 1
  return {
    x: size.width / 2 - (left + width / 2) * z,
    y: size.height / 2 - (top + height / 2) * z,
    z,
  }
}
