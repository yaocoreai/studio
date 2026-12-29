import React, { useLayoutEffect, useRef, useState } from 'react'

export const windowThreshold = 160
const gaps = new WeakMap<Element, (backward: boolean, tree: boolean) => void>()

export function focusTreeTarget(target: HTMLElement | undefined, backward: boolean) {
  if (!target) return
  const jump = gaps.get(target)
  if (jump) jump(backward, true)
  else target.focus()
}

/** Render equal-height rows or grid cells in a scrolling ancestor. Each index must
 * return one keyed element. Keep variable-height content outside the window.
 * @example
 * <WindowedItems count={items.length}>{index => <div key={items[index].id}>{items[index].name}</div>}</WindowedItems>
 */
export function WindowedItems({
  count,
  children,
  className,
}: {
  count: number
  children: (index: number) => React.ReactElement
  className?: string
}) {
  if (count <= windowThreshold)
    return <div className={className}>{Array.from({ length: count }, (_, i) => children(i))}</div>
  return (
    <Viewport count={count} className={className}>
      {children}
    </Viewport>
  )
}

function Viewport({ count, children, className }: React.ComponentProps<typeof WindowedItems>) {
  const host = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState({ columns: 1, step: 30, gap: 0, first: 0, last: 36 })
  const bottom = useRef<{ scroller: Element; top: number } | null>(null)
  const [focus, setFocus] = useState<number>()
  const pending = useRef<{ index: number; backward: boolean; tree: boolean } | null>(null)
  const { columns, step, gap, first, last } = layout
  const total = Math.ceil(count / columns)
  const start = Math.max(0, Math.min(first, total - 1))
  const stop = Math.min(total, Math.max(start + 1, last))
  const pinned = focus === undefined || focus >= count ? -1 : Math.floor(focus / columns)
  useLayoutEffect(() => {
    const box = host.current!
    let parent = box.parentElement
    while (parent && !/auto|scroll/.test(getComputedStyle(parent).overflowY))
      parent = parent.parentElement
    const scroller = parent ?? document.documentElement
    let frame = 0
    function measure() {
      frame = 0
      const cell = box.querySelector(':scope > :not([data-window-gap])')
      const height = cell?.getBoundingClientRect().height
      if (!height) return
      const css = getComputedStyle(box)
      const columns = css.display === 'grid' ? css.gridTemplateColumns.split(' ').length : 1
      const gap = parseFloat(css.rowGap) || 0
      const step = height + gap
      // A resize can change the column count before React updates the spacer heights.
      // Preserve an explicit scroll to the end across that second layout.
      if (scroller.scrollTop > 0 &&
          scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 1)
        bottom.current = { scroller, top: scroller.scrollTop }
      else bottom.current = null
      const top = (parent?.getBoundingClientRect().top ?? 0) - box.getBoundingClientRect().top
      const first = Math.max(0, Math.floor(top / step) - 6)
      const last = Math.max(first + 1, Math.ceil((top + scroller.clientHeight) / step) + 6)
      setLayout((old) =>
        old.columns === columns &&
        old.step === step &&
        old.gap === gap &&
        old.first === first &&
        old.last === last
          ? old
          : { columns, step, gap, first, last },
      )
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(scroller)
    observer.observe(box)
    // An expanded sibling can move the list without changing the viewport size.
    for (let el = box.parentElement; el && el !== parent; el = el.parentElement)
      observer.observe(el)
    const cell = box.querySelector(':scope > :not([data-window-gap])')
    if (cell) observer.observe(cell)
    window.addEventListener('scroll', schedule, true)
    window.addEventListener('resize', schedule)
    measure()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
    }
  }, [count, className])
  useLayoutEffect(() => {
    const end = bottom.current
    bottom.current = null
    if (end && Math.abs(end.scroller.scrollTop - end.top) <= 1)
      end.scroller.scrollTop = end.scroller.scrollHeight
  }, [columns, step, gap])
  const output: React.ReactNode[] = []
  const indices: number[] = []
  function space(from: number, to: number) {
    if (to <= from) return
    indices.push(-1)
    output.push(
      <div
        key={'gap:' + from}
        aria-hidden="true"
        data-window-gap=""
        style={{ height: (to - from) * step - gap, gridColumn: '1 / -1', pointerEvents: 'none' }}
        ref={(node) => {
          if (node)
            gaps.set(node, (backward, tree) => {
              const index = backward ? Math.min(count, to * columns) - 1 : from * columns
              pending.current = { index, backward, tree }
              setFocus(index)
            })
        }}
      />,
    )
  }
  function rows(from: number, to: number) {
    for (let i = from * columns; i < Math.min(count, to * columns); i++) {
      indices.push(i)
      output.push(children(i))
    }
  }
  if (pinned >= 0 && pinned < start) {
    space(0, pinned)
    rows(pinned, pinned + 1)
    space(pinned + 1, start)
  } else space(0, start)
  rows(start, stop)
  if (pinned >= stop) {
    space(stop, pinned)
    rows(pinned, pinned + 1)
    space(pinned + 1, total)
  } else space(stop, total)
  useLayoutEffect(() => {
    const target = pending.current
    if (!target) return
    pending.current = null
    const cell = host.current!.children[indices.indexOf(target.index)]
    const buttons = cell?.querySelectorAll<HTMLElement>(
      target.tree ? '.tree-name' : 'button:not(:disabled)',
    )
    buttons?.[target.backward ? buttons.length - 1 : 0]?.focus()
  })
  function direct(target: EventTarget) {
    let el = target as HTMLElement
    while (el.parentElement && el.parentElement !== host.current) el = el.parentElement
    return el
  }
  return (
    <div
      ref={host}
      className={className}
      data-windowed=""
      onFocusCapture={(event) => {
        const position = Array.prototype.indexOf.call(host.current!.children, direct(event.target))
        if (position >= 0) setFocus(indices[position])
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab' || event.defaultPrevented) return
        const el = direct(event.target)
        const next = event.shiftKey ? el.previousElementSibling : el.nextElementSibling
        const jump = next && gaps.get(next)
        if (!jump) return
        const buttons = el.querySelectorAll('button:not(:disabled)')
        if (event.target !== buttons[event.shiftKey ? 0 : buttons.length - 1]) return
        event.preventDefault()
        jump(event.shiftKey, false)
      }}
    >
      {output}
    </div>
  )
}
