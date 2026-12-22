export type Region = { x: number; y: number; w: number; h: number }
export function boxes(result: string): Region[] {
  const data = JSON.parse(result)
  if (
    !Array.isArray(data) ||
    data.length > 32 ||
    !data.every(
      (r) =>
        r &&
        [r.x, r.y, r.w, r.h].every(Number.isFinite) &&
        r.x >= 0 &&
        r.y >= 0 &&
        r.w > 0 &&
        r.h > 0 &&
        r.x + r.w <= 1 &&
        r.y + r.h <= 1,
    )
  )
    throw Error("Cannot parse region. Select it manually.")
  return data.map(({ x, y, w, h }) => ({ x, y, w, h }))
}
// Match the previous thumbnail in a small neighborhood. Abandon ambiguous tracks.
export function follow(
  prev: Uint8ClampedArray,
  next: Uint8ClampedArray,
  width: number,
  height: number,
  r: Region,
) {
  const x = Math.round(r.x * width),
    y = Math.round(r.y * height)
  const w = Math.min(width - x, Math.round(r.w * width)),
    h = Math.min(height - y, Math.round(r.h * height))
  if (w < 4 || h < 4) return
  let best = Infinity,
    bx = 0,
    by = 0
  const sx = Math.max(1, Math.floor(w / 16)),
    sy = Math.max(1, Math.floor(h / 16))
  for (let dy = -8; dy <= 8; dy++)
    for (let dx = -8; dx <= 8; dx++) {
      if (x + dx < 0 || y + dy < 0 || x + dx + w > width || y + dy + h > height) continue
      let sum = 0
      for (let j = 0; j < h; j += sy)
        for (let i = 0; i < w; i += sx) {
          const p = ((y + j) * width + x + i) * 4,
            q = p + (dy * width + dx) * 4
          for (let c = 0; c < 3; c++) sum += Math.abs(prev[p + c] - next[q + c])
        }
      const score = sum / (3 * Math.ceil(w / sx) * Math.ceil(h / sy)) + 0.15 * (dx * dx + dy * dy)
      if (score < best) {
        best = score
        bx = dx
        by = dy
      }
    }
  if (best > 36) return
  return { ...r, x: (x + bx) / width, y: (y + by) / height }
}
export function tracker(regions: Region[]) {
  const canvas = document.createElement('canvas')
  canvas.width = 192
  canvas.height = 108
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  let last: Uint8ClampedArray | undefined
  let lost = regions.length > 8
  return (frame: HTMLVideoElement) => {
    if (lost) return
    ctx.drawImage(frame, 0, 0, 192, 108)
    const next = ctx.getImageData(0, 0, 192, 108).data
    if (last)
      regions = regions.map((r) => {
        const move = follow(last!, next, 192, 108, r)
        if (!move) lost = true
        return move || r
      })
    last = next
    if (!lost)
      return regions.map((r) => ({ x: r.x - 0.025, y: r.y - 0.04, w: r.w + 0.05, h: r.h + 0.08 }))
  }
}
