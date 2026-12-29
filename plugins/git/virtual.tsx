import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'

export type PageInfo = { index: number; size?: number; more: boolean; total?: number }

function scrollRoot(node: HTMLElement) {
  let root = node.parentElement
  while (root && !/auto|scroll/.test(getComputedStyle(root).overflowY)) root = root.parentElement
  return root ?? document.documentElement
}

function observe(node: HTMLElement, update: (visible: boolean) => void) {
  const root = scrollRoot(node)
  const observer = new IntersectionObserver(
    (entries) => update(entries[entries.length - 1].isIntersecting),
    { root, rootMargin: '240px 0px' },
  )
  observer.observe(node)
  return () => observer.disconnect()
}

export function Tail({ load }: { load: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const latest = useRef(load)
  useLayoutEffect(() => {
    latest.current = load
  })
  useLayoutEffect(
    () =>
      observe(ref.current!, (visible) => {
        if (visible) latest.current()
      }),
    [],
  )
  return <div ref={ref} aria-hidden style={{ height: 1 }} />
}

const batch = 12
const margin = 300

// Find the block containing an offset, even after wrapping changed the row heights.
function locate(offsets: number[], y: number) {
  let lo = 0,
    hi = offsets.length - 1
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (offsets[mid + 1] <= y) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function VirtualRows<T>({
  rows,
  children,
  estimate = 40,
  pin = -1,
}: {
  rows: T[]
  children: (row: T, index: number) => ReactNode
  estimate?: number
  pin?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const measured = useRef(new Map<number, number>())
  const [revision, update] = useState(0)
  const [range, move] = useState([0, 1])
  const [focus, retain] = useState(-1)
  const count = Math.ceil(rows.length / batch)
  const offsets = useMemo(() => {
    const result = [0]
    for (let i = 0; i < count; i++) {
      const size = Math.min(batch, rows.length - i * batch)
      result.push(result[i] + (measured.current.get(i) ?? size * estimate))
    }
    return result
  }, [rows.length, estimate, revision])
  useLayoutEffect(() => {
    const node = ref.current!
    const root = scrollRoot(node)
    const position = () => {
      const top = root.getBoundingClientRect().top - node.getBoundingClientRect().top
      const start = locate(offsets, top - margin)
      const end = Math.min(count, locate(offsets, top + root.clientHeight + margin) + 1)
      move((last) => (last[0] === start && last[1] === end ? last : [start, end]))
    }
    position()
    const resize = new ResizeObserver(position)
    resize.observe(root)
    // Changes to preceding groups can move this list without a scroll event.
    for (const sibling of root.children) resize.observe(sibling)
    root.addEventListener('scroll', position, { passive: true })
    const reset = () => {
      measured.current.clear()
      update((n) => n + 1)
    }
    window.addEventListener('resize', reset)
    return () => {
      resize.disconnect()
      root.removeEventListener('scroll', position)
      window.removeEventListener('resize', reset)
    }
  }, [offsets])
  useLayoutEffect(() => {
    const resize = new ResizeObserver((entries) => {
      let changed = false
      for (const entry of entries) {
        const index = Number((entry.target as HTMLElement).dataset.block)
        const height = entry.contentRect.height
        if (height && measured.current.get(index) !== height) {
          measured.current.set(index, height)
          changed = true
        }
      }
      if (changed) update((n) => n + 1)
    })
    for (const block of ref.current!.querySelectorAll(':scope > [data-block]'))
      resize.observe(block)
    return () => resize.disconnect()
  }, [range, focus, pin, count])
  const blocks = new Set([focus, Math.floor(pin / batch)])
  for (let i = range[0]; i < range[1]; i++) blocks.add(i)
  const content: ReactNode[] = []
  let cursor = 0
  function spacer(end: number) {
    if (end > cursor)
      content.push(
        <div key={'gap' + cursor} aria-hidden style={{ height: offsets[end] - offsets[cursor] }} />,
      )
  }
  for (const i of [...blocks].sort((a, b) => a - b)) {
    if (i < 0 || i >= count) continue
    spacer(i)
    const start = i * batch
    content.push(
      <div key={i} data-block={i} onFocusCapture={() => retain(i)} onBlurCapture={() => retain(-1)}>
        {rows.slice(start, start + batch).map((row, j) => children(row, start + j))}
      </div>,
    )
    cursor = i + 1
  }
  spacer(count)
  return (
    <div ref={ref} data-count={rows.length}>
      {content}
    </div>
  )
}
