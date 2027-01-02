import { useTrustedText } from '@studio/sdk/react'
import {
  useState,
  useRef,
  useLayoutEffect,
  useEffect,
  type PointerEvent,
  type ReactNode,
} from 'react'
import {
  useStudio,
  resolveViewer,
  droppedFiles,
  canvasPoint,
  zoomAt,
  type Item,
  type Bounds,
} from '@studio/sdk/react'
import {
  ActionTooltip,
  Button,
  IconButton,
  Toolbar,
  useLabels,
  CanvasWindowHeader,
  useCanvasZoom,
  useCanvasElements,
  readCanvasLines,
  resolveLines,
  lineBounds,
  Shadcn,
  GlobalPrompt,
} from '@studio/ui'
import { centeredView, restoreCanvas } from './canvas-state'
import { GlyphLayoutGrid as LayoutGrid, GlyphMinus as Minus, GlyphPlus as Plus, GlyphScan as Scan } from '@studio/ui'

type Gesture = { id: number; x: number; y: number; move: (dx: number, dy: number) => void }
type Note = { id: string; text: string; box: Bounds }
export function eligible(item: Item) {
  return item.path && !item.dir && !item.blocked && !item.guarded && !item.sourceBlob
}

export function TabStage({
  tabs,
  active,
  reveal,
  openDropped,
  close,
  canvas,
  hidden,
  render,
}: {
  tabs: Item[]
  active: string
  reveal: number
  openDropped: (paths: string[]) => string[]
  close: (path: string) => void
  canvas: boolean
  hidden: boolean
  render: (item: Item, visible: boolean) => ReactNode
}) {
  const t = useLabels()
  const trusted = useTrustedText()
  const s = useStudio()
  const area = useRef<HTMLDivElement>(null)
  const [size, measure] = useState({ width: 0, height: 0 })
  const [saved] = useState(() =>
    restoreCanvas(s.state.explorerCanvas, new Set(tabs.filter(eligible).map((item) => item.path))),
  )
  // A reload resumes the saved view. An explicit mode change starts at actual size.
  const centerOnEntry = useRef(!canvas || !saved.active)
  const [view, pan] = useState(saved.view)
  const [custom, layout] = useState(saved.boxes)
  const [front, raise] = useState(saved.front)
  const [large, maximize] = useState(canvas ? saved.maximized : undefined)
  const [notes, setNotes] = useState<Note[]>([])
  const [removing, remove] = useState<Note>()
  const gesture = useRef<Gesture | null>(null)
  const placement = useRef<Map<string, Bounds> | null>(null)
  const [first, start] = useState(saved.first)
  const located = useRef<{ active: string; reveal: number } | null>(
    saved.active ? { active: saved.active, reveal } : null,
  )
  useLayoutEffect(() => {
    if (canvas && !first && active) start(active)
  }, [canvas, active, first])
  const ordered = tabs
    .filter(eligible)
    .sort((a, b) => Number(b.path === first) - Number(a.path === first))
  const columns = ordered.length <= 1 || size.width < 700 ? 1 : 2
  // Keep the initial file in a visible row even when the grid extends above the viewport.
  if (ordered.length && ordered[0].path === first) {
    const middle = Math.floor(Math.ceil(ordered.length / columns) / 2) * columns
    const [initial] = ordered.splice(0, 1)
    ordered.splice(middle, 0, initial)
  }
  const width = Math.max(300, (size.width - 16) / columns - 16)
  const height = Math.max(300, size.height - 32)
  const boxes = new Map(
    ordered.map((item, index) => [
      item.path,
      custom.get(item.path) ?? {
        x: 16 + (index % columns) * (width + 16),
        y: 16 + Math.floor(index / columns) * (height + 16),
        width,
        height,
      },
    ]),
  )
  const windows = new Map(boxes)
  for (const note of notes) windows.set(note.id, note.box)
  const full = canvas && large && windows.has(large) ? large : undefined
  const [lines, setLines] = useState(() => readCanvasLines(s.state.explorerCanvas?.lines) ?? [])
  const resolved = resolveLines(lines, windows)
  const elements = useCanvasElements({
    windows,
    view,
    lines: resolved,
    onChange: setLines,
    onNote: addNote,
    hidden: !canvas || !!full,
  })
  const extents = [...windows.values(), ...lineBounds(resolved)]
  // Keep endpoints at their last position when a file tab closes.
  const previousWindows = useRef(windows)
  useLayoutEffect(() => {
    const previous = previousWindows.current
    previousWindows.current = windows
    if (lines.some((l) => [l.start, l.end].some((p) => p.anchor && !windows.has(p.anchor.id)))) {
      setLines(resolveLines(resolveLines(lines, previous), windows))
    }
  }, [windows, lines])
  // Coalesce wheel and pointer updates. Flush the last position before leaving the canvas.
  const pending = useRef<(() => void) | null>(null)
  const [initialState] = useState(() => JSON.stringify(s.state.explorerCanvas))
  const stored = useRef(initialState)
  const lastWrite = useRef(0)
  function flush() {
    pending.current?.()
    pending.current = null
  }
  const filePath = (id?: string) => (id && boxes.has(id) ? id : undefined)
  const fileActive = filePath(active) ?? ordered[0]?.path
  const fileFirst = filePath(first)
  const fileFront = filePath(front)
  const fileLarge = filePath(full)
  useEffect(() => {
    if (!canvas || !size.width) return
    const snapshot = {
      active: fileActive,
      first: fileFirst,
      front: fileFront,
      maximized: fileLarge,
      view,
      lines: resolved.filter((line) =>
        [line.start, line.end].every((p) => !p.anchor || boxes.has(p.anchor.id)),
      ),
      windows: [...custom]
        .filter(([path]) => boxes.has(path))
        .map(([path, { x, y, width, height }]) => ({ path, x, y, width, height })),
    }
    pending.current = () => {
      const encoded = JSON.stringify(snapshot)
      if (stored.current === encoded) return
      stored.current = encoded
      lastWrite.current = performance.now()
      s.set('explorerCanvas', snapshot)
    }
    // Save discrete changes immediately and combine bursts from the trackpad.
    if (!gesture.current && performance.now() - lastWrite.current >= 160) {
      flush()
      return
    }
    const timer = setTimeout(flush, 160)
    return () => clearTimeout(timer)
  }, [
    canvas,
    size.width,
    size.height,
    fileActive,
    fileFirst,
    fileFront,
    fileLarge,
    view,
    custom,
    lines,
  ])
  useEffect(() => {
    if (!canvas) return
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [canvas])
  useCanvasZoom(area, canvas && !full, gesture, pan)
  useLayoutEffect(() => {
    if (!canvas) {
      centerOnEntry.current = true
      measure({ width: 0, height: 0 })
      maximize(undefined)
      gesture.current = null
      placement.current = null
      return
    }
    const element = area.current!
    const observer = new ResizeObserver(() => {
      if (element.clientWidth) measure({ width: element.clientWidth, height: element.clientHeight })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [canvas])
  useEffect(() => {
    if (!full && large) maximize(undefined)
    if ([...custom.keys()].some((id) => !boxes.has(id)))
      layout(new Map([...custom].filter(([id]) => boxes.has(id))))
  }, [tabs, full, large, custom])
  useLayoutEffect(() => {
    if (!canvas || !size.width) return
    if (centerOnEntry.current) {
      centerOnEntry.current = false
      located.current = { active, reveal }
      pan(centeredView(extents, size))
      return
    }
    if (located.current?.active === active && located.current.reveal === reveal) return
    located.current = { active, reveal }
    const drop = placement.current
    if (drop?.has(active) && boxes.has(active)) {
      layout((old) => new Map([...old,...drop]))
      placement.current = null
      raise(active)
      return
    }
    const b = boxes.get(active)
    if (!b) return
    raise(active)
    maximize(undefined)
    pan((v) => {
      const x = v.x + b.x * v.z,
        y = v.y + b.y * v.z
      if (x >= 0 && y >= 0 && x + b.width * v.z <= size.width && y + b.height * v.z <= size.height)
        return v
      const z = Math.max(
        0.01,
        Math.min(v.z, (size.width - 16) / b.width, (size.height - 16) / b.height),
      )
      return {
        x: (size.width - b.width * z) / 2 - b.x * z,
        y: (size.height - b.height * z) / 2 - b.y * z,
        z,
      }
    })
  }, [canvas, active, reveal, size.width, size.height, custom])
  function center(fit = false) {
    maximize(undefined)
    pan(centeredView(extents, size, fit))
  }
  function zoom(step: number) {
    pan((v) =>
      zoomAt(
        v,
        { x: size.width / 2, y: size.height / 2 },
        Math.min(3, Math.max(Math.min(0.25, v.z), v.z + step)),
      ),
    )
  }
  function drag(e: PointerEvent, move: Gesture['move']) {
    if (full || e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, move }
  }
  function addNote() {
    const id = '\0' + crypto.randomUUID()
    const offset = 24 * (notes.length % 5)
    const point = canvasPoint(view, { x: 32 + offset, y: 32 + offset })
    setNotes([...notes, { id, text: '', box: { ...point, width: 225, height: 160 } }])
    raise(id)
  }
  function discard(id: string) {
    setLines((rows) => rows.filter((l) => l.start.anchor?.id !== id && l.end.anchor?.id !== id))
    setNotes((rows) => rows.filter((n) => n.id !== id))
    remove(undefined)
  }
  function frame(id: string, box?: Bounds, note?: Note) {
    const big = full === id
    function change(next: Bounds) {
      if (note) setNotes((rows) => rows.map((n) => (n.id === id ? { ...n, box: next } : n)))
      else layout((old) => new Map(old).set(id, next))
    }
    return {
      hidden: canvas ? !box || (!!full && !big) : active !== id,
      className: box ? 'sticky-note overflow-hidden' : 'pane',
      style: !box
        ? undefined
        : big
          ? {
              inset: 0,
              width: '100%',
              height: '100%',
              border: 0,
              borderRadius: 0,
              boxShadow: 'none',
            }
          : {
              left: box.x,
              top: box.y,
              width: box.width,
              height: box.height,
              zIndex: front === id ? 1 : 0,
            },
      onFocusCapture: () => {
        if (box) raise(id)
      },
      onPointerDown: (e: PointerEvent) => {
        if (!box) return
        raise(id)
        const el = e.target as HTMLElement
        if (el.closest('button,textarea')) return
        if (el.closest('[data-resize]'))
          drag(e, (dx, dy) =>
            change({
              ...box,
              width: Math.min(8192, Math.max(note ? 160 : 300, box.width + dx / view.z)),
              height: Math.min(8192, Math.max(150, box.height + dy / view.z)),
            }),
          )
        else if (el.closest('header'))
          drag(e, (dx, dy) => change({ ...box, x: box.x + dx / view.z, y: box.y + dy / view.z }))
      },
    }
  }
  function header(id: string, title: string, note?: Note) {
    return (
      <CanvasWindowHeader
        title={title}
        maximized={full === id}
        onToggle={() => {
          raise(id)
          maximize(full === id ? undefined : id)
        }}
        closeLabel={note ? 'Remove note' : 'Close tab'}
        onClose={() => {
          if (!note) close(id)
          else if (note.text) remove(note)
          else discard(id)
        }}
      />
    )
  }
  const resize = !full && (
    <ActionTooltip label={t('Resize file')}>
      <span
        data-resize=""
        className="absolute bottom-0 right-0 cursor-se-resize px-1 bg-background"
     >
        ◢
      </span>
    </ActionTooltip>
  )
  return (
    <div className="pane" hidden={hidden} data-file-canvas={canvas ? '' : undefined}>
      {canvas && (
        <div className="bar pl-1!">
          <Toolbar className="min-w-0 self-stretch overflow-x-auto px-1 [scrollbar-width:none]">
            <IconButton label={t('Fit all files')} onClick={() => center(true)}>
              <Scan />
            </IconButton>
            <IconButton
              label={t('Zoom out on canvas')}
              disabled={!!full}
              onClick={() => zoom(-0.25)}
            >
              <Minus />
            </IconButton>
            <Button tooltip={t('Reset view')} onClick={() => center()}>
              {Math.round((full ? 1 : view.z) * 100)}%
            </Button>
            <IconButton label={t('Zoom in on canvas')} disabled={!!full} onClick={() => zoom(0.25)}>
              <Plus />
            </IconButton>
            <IconButton
              label={t('Arrange files')}
              onClick={() => {
                start(active)
                maximize(undefined)
                layout(new Map())
                // Move notes out from behind any file windows.
                const top = 16 + Math.ceil(boxes.size / columns) * (height + 16)
                let y = top
                setNotes(
                  notes.map((note) => {
                    const box = { ...note.box, x: 16, y }
                    y += box.height + 16
                    return { ...note, box }
                  }),
                )
                centerOnEntry.current = true
              }}
            >
              <LayoutGrid />
            </IconButton>
            {elements.menu}
          </Toolbar>
        </div>
      )}
      <div
        ref={area}
        className={canvas ? 'board-world min-h-0' : 'contents'}
        style={
          canvas
            ? {
                backgroundSize: 24 * view.z + 'px ' + 24 * view.z + 'px',
                backgroundPosition: view.x + 'px ' + view.y + 'px',
              }
            : undefined
        }
        onDragOver={(e) => {
          if (canvas && !full) e.preventDefault()
        }}
        onDrop={(e) => {
          if (!canvas || full) return
          e.preventDefault()
          const paths = openDropped(droppedFiles(e.dataTransfer).paths)
          if (!paths.length) return
          const rect = e.currentTarget.getBoundingClientRect()
          const point = canvasPoint(view, { x: e.clientX - rect.left, y: e.clientY - rect.top })
          const strideX = Math.max(width, ...paths.map((p) => boxes.get(p)?.width || 0)) + 16
          const strideY = Math.max(height, ...paths.map((p) => boxes.get(p)?.height || 0)) + 16
          placement.current = new Map(
            paths.map((path, index) => [
              path,
              {
                width,
                height,
                ...boxes.get(path),
                x: point.x + (index % columns) * strideX,
                y: point.y + Math.floor(index / columns) * strideY,
              },
            ]),
          )
        }}
        onPointerDown={(e) => {
          if (!canvas || (e.target as HTMLElement).closest('.sticky-note')) return
          drag(e, (dx, dy) => pan({ ...view, x: view.x + dx, y: view.y + dy }))
        }}
        onPointerMove={(e) => {
          const g = gesture.current
          if (g?.id === e.pointerId) g.move(e.clientX - g.x, e.clientY - g.y)
        }}
        onLostPointerCapture={() => {
          gesture.current = null
          flush()
        }}
      >
        {elements.layer}
        {canvas && !windows.size && !lines.length && (
          <p className="p-4 text-sm">{t('Open a file to add it to the canvas')}</p>
        )}
        <div
          className={canvas ? 'absolute inset-0 origin-top-left' : 'contents'}
          style={
            canvas && !full
              ? { transform: 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.z + ')' }
              : undefined
          }
        >
          {tabs.map((item) => {
            const path = item.path
            const box = canvas ? boxes.get(path) : undefined
            const inline =
              box &&
              !s.registry.get('file.afterRead', { item }).some((row) => row.view) &&
              resolveViewer(s, item).current?.inlineToolbar
            const target = inline ? { ...item, toolbarInsets: { left: 26, right: 76 } } : item
            return (
              <section key={path} data-card={box ? path : undefined} {...frame(path, box)}>
                {box && header(path, path)}
                <WindowBody
                  observe={!!box}
                  render={(visible) => render(target, !!box && (visible || full === path))}
                />
                {box && resize}
              </section>
            )
          })}
          {canvas &&
            notes.map((note, i) => (
              <section key={note.id} data-note={i} {...frame(note.id, note.box, note)}>
                {header(note.id, t('Note') + ' ' + (i + 1), note)}
                <Shadcn.Textarea
                  className="field-sizing-fixed rounded-none border-0 h-[calc(100%-42px)]"
                  aria-label={t('Note')}
                  placeholder={t('Temporary note (cleared on reload)')}
                  value={note.text}
                  onChange={(e) => {
                    const text = e.target.value
                    setNotes((rows) => rows.map((n) => (n.id === note.id ? { ...n, text } : n)))
                  }}
                />
                {resize}
              </section>
            ))}
        </div>
      </div>
      {canvas && removing && (
        <GlobalPrompt
          destructive
          title={trusted('Remove from canvas?')}
          message={trusted('Discard unsaved changes?')}
          confirm={trusted('Remove')}
          onCancel={() => remove(undefined)}
          onConfirm={() => discard(removing.id)}
        />
      )}
    </div>
  )
}
// Keep the same parent chain for each editor, including while a save is pending.
function WindowBody({
  observe,
  render,
}: {
  observe: boolean
  render: (visible: boolean) => ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, show] = useState(false)
  useEffect(() => {
    if (!observe) {
      show(false)
      return
    }
    const observer = new IntersectionObserver(([entry]) => show(entry.isIntersecting), {
      rootMargin: '120px',
    })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [observe])
  return (
    <div ref={ref} className="column node-body overflow-hidden">
      {render(visible)}
    </div>
  )
}
