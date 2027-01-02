export type Arrangement = 'grid' | 'row' | 'column'
type WindowBox = { x: number; y: number; width?: number; height?: number }

const gap = 16

// Keep node order and dimensions. Each grid column and row fits its largest member.
export function arrangeWindows<T extends WindowBox>(
  nodes: T[],
  mode: Arrangement,
  viewport: { width: number; height: number },
) {
  if (!nodes.length) return nodes
  const widths = nodes.map((n) => Math.max(1, n.width ?? 225))
  const heights = nodes.map((n) => Math.max(1, n.height ?? 150))
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
  const aspect = (viewport.width / Math.max(1, viewport.height)) * (sum(heights) / sum(widths))
  const columns =
    mode === 'column'
      ? 1
      : mode === 'row'
        ? nodes.length
        : Math.max(1, Math.min(nodes.length, Math.round(Math.sqrt(nodes.length * aspect))))
  const colWidths = Array<number>(columns).fill(0)
  const rowHeights = Array<number>(Math.ceil(nodes.length / columns)).fill(0)
  nodes.forEach((_, i) => {
    const col = i % columns
    const row = Math.floor(i / columns)
    colWidths[col] = Math.max(colWidths[col], widths[i])
    rowHeights[row] = Math.max(rowHeights[row], heights[i])
  })
  function offsets(sizes: number[]) {
    let next = gap
    return sizes.map((size) => {
      const offset = next
      next += size + gap
      return offset
    })
  }
  const xs = offsets(colWidths)
  const ys = offsets(rowHeights)
  return nodes.map((node, i) => {
    const x = xs[i % columns]
    const y = ys[Math.floor(i / columns)]
    return node.x === x && node.y === y ? node : { ...node, x, y }
  })
}
