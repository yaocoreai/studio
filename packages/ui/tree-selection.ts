import { useRef, useState, useEffect, useLayoutEffect, type DragEvent } from 'react'
import { dragFiles, droppedFiles, hasFileDrag, type Item } from '@studio/sdk/react'

const eligible = (i: Item) => !!i.path && !i.blocked && !i.guarded && !i.sourceBlob
type Drop = (paths: string[], target: string, copy: boolean) => void

/** One controller per tree. Visible order includes rows outside the virtual viewport. */
export function useTreeSelection(scope: string, drop?: Drop) {
  const [selected, set] = useState(new Map<string, Item>())
  const currentDrop = useRef(drop)
  useLayoutEffect(() => {
    currentDrop.current = drop
  })
  const explicit = useRef(false)
  const activePath = useRef('')
  const anchor = useRef('')
  const dragged = useRef<Set<string> | null>(null)
  const rows = useRef<Item[]>([])
  const hover = useRef<{ element: HTMLElement; timer: number } | undefined>(undefined)
  function leave() {
    if (!hover.current) return
    clearTimeout(hover.current.timer)
    delete hover.current.element.dataset.drop
    hover.current = undefined
  }
  function endDrag() {
    dragged.current = null
    leave()
  }
  useEffect(() => {
    window.addEventListener('dragend', endDrag)
    return () => {
      window.removeEventListener('dragend', endDrag)
      endDrag()
    }
  }, [])
  function clear() {
    explicit.current = false
    anchor.current = ''
    set(new Map())
  }
  function sync(items: Item[], expanded: Record<string, Item[]>, active: string) {
    const changed = activePath.current !== active
    activePath.current = active
    const visible: Item[] = []
    function visit(list: Item[]) {
      for (const i of list) {
        if (eligible(i)) visible.push(i)
        if (
          i.dir &&
          !i.hostedTree &&
          (!i.project || i.presentation === 'folder') &&
          Object.hasOwn(expanded, i.path)
        )
          visit(expanded[i.path])
      }
    }
    visit(items)
    rows.current = visible
    if (anchor.current && !visible.some((row) => row.path === anchor.current)) anchor.current = ''
    if (!selected.size) return
    // A tab change invalidates the implicit click anchor, not a deliberate group.
    if (changed && !explicit.current && !selected.has(active)) return clear()
    const next = new Map(visible.filter((i) => selected.has(i.path)).map((i) => [i.path, i]))
    if (!next.size) return clear()
    if (next.size !== selected.size || [...next].some(([p, i]) => selected.get(p) !== i)) set(next)
  }
  function pick(i: Item, add = false, range = false, direct = false) {
    explicit.current = !direct || add || range
    const next = new Map(add ? selected : [])
    const list = rows.current
    const start = range ? list.findIndex((row) => row.path === anchor.current) : -1
    const end = range ? list.findIndex((row) => row.path === i.path) : -1
    if (start >= 0 && end >= 0) {
      for (const row of list.slice(Math.min(start, end), Math.max(start, end) + 1))
        next.set(row.path, row)
    } else {
      anchor.current = i.path
      if (add && next.has(i.path)) next.delete(i.path)
      else if (eligible(i)) next.set(i.path, i)
    }
    set(next)
  }
  function targets(i: Item) {
    return selected.has(i.path) ? [...selected.values()] : [i]
  }
  function context(i: Item) {
    if (!selected.has(i.path) || !explicit.current) pick(i)
  }
  function drag(i: Item, e: DragEvent<HTMLElement>) {
    context(i)
    const paths = targets(i).map((row) => row.path)
    dragged.current = new Set(paths)
    dragFiles(e.dataTransfer, paths, scope)
    if (paths.length > 1) {
      const badge = document.createElement('span')
      badge.className = 'tree-drag-count'
      badge.textContent = String(paths.length)
      document.body.append(badge)
      e.dataTransfer.setDragImage(badge, 8, 8)
      requestAnimationFrame(() => badge.remove())
    }
  }
  function scroll(e: DragEvent<HTMLElement>) {
    if (!hasFileDrag(e.dataTransfer)) return
    const el = e.currentTarget.closest('.scroll')
    if (!el) return
    const { top, bottom } = el.getBoundingClientRect()
    el.scrollTop += e.clientY < top + 30 ? -24 : e.clientY > bottom - 30 ? 24 : 0
  }
  function destination(i?: Item, expand?: () => void) {
    if (i && (!i.dir || !eligible(i) || i.readOnly))
      return {
        onDragOver: (e: DragEvent) => e.stopPropagation(),
        onDrop: (e: DragEvent) => e.stopPropagation(),
      }
    if (!drop) return {}
    const target = i?.path ?? scope
    return {
      onDragOver(e: DragEvent<HTMLElement>) {
        if (!hasFileDrag(e.dataTransfer)) return
        e.stopPropagation()
        if (
          dragged.current &&
          [...dragged.current].some((p) => target === p || target.startsWith(p + '/'))
        ) {
          leave()
          e.dataTransfer.dropEffect = 'none'
          return
        }
        e.preventDefault()
        const el = e.currentTarget
        if (hover.current?.element === el) return
        leave()
        el.dataset.drop = 'true'
        hover.current = { element: el, timer: expand ? window.setTimeout(expand, 650) : 0 }
      },
      onDragLeave(e: DragEvent<HTMLElement>) {
        if (
          hover.current?.element === e.currentTarget &&
          (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
        )
          leave()
      },
      onDrop(e: DragEvent<HTMLElement>) {
        if (!hasFileDrag(e.dataTransfer)) return
        e.stopPropagation()
        e.preventDefault()
        leave()
        const data = droppedFiles(e.dataTransfer)
        if (
          data.paths.length &&
          !data.paths.some((p) => target === p || target.startsWith(p + '/'))
        )
          currentDrop.current?.(data.paths, target, e.altKey || e.ctrlKey || data.scope !== scope)
      },
    }
  }
  return {
    explicit: explicit.current,
    selected,
    sync,
    pick,
    targets,
    context,
    clear,
    drag,
    scroll,
    eligible,
    destination,
    endDrag,
    selectAll: () => {
      explicit.current = true
      set(new Map(rows.current.map((i) => [i.path, i])))
    },
  }
}
