import { arrangeWindows, type Arrangement } from './arrange'
import { useKeybinding } from '@studio/sdk'
import { template } from './model'
import { documentEntries } from './document-entry'
import { usePublicAction, useTranslation } from '@studio/sdk'
import {
  ResourceLinks,
  CanvasWindowHeader,
  useCanvasZoom,
  useCanvasElements,
  readCanvasLines,
  resolveLines,
  lineBounds,
  type CanvasLine,
  GlobalPrompt,
  Shadcn,
  EmptyState,
  LoadingState,
  ErrorState,
  Button,
  IconButton,
  Toolbar,
  MoreMenu,
  useSaveNotice,
} from '@studio/ui'
import { EmbeddedFile } from './embedded-file'
import { Program } from './program'
import { watchFiles, droppedFile, zoomAt as zoomViewport } from '@studio/sdk'
import { useContext, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { ProjectTools } from './ai-project'
import { useState, useRef } from 'react'
import { useStudio, Slot, useData, type Item } from '@studio/sdk'
import { Plus, Minus, Scan, LayoutGrid } from 'lucide-react'
type Note = {
  x: number
  y: number
  id?: string
  title?: string
  component?: string
  width?: number
  height?: number
  props?: { text?: string; src?: string }
}
function Source({ node, item, destination }: { node: Note; item: Item; destination?: Item }) {
  const src = node.props?.src || (node.component === 'Program' ? 'index.mdx' : '')
  if (!src) return <EmptyState>{node.component}</EmptyState>
  const rel = src.replace(/^\.\//, '')
  if (rel.split('/').some((p) => !p || p === '.' || p === '..'))
    return <ErrorState>Invalid path</ErrorState>
  if (node.component === 'Program' && !/\.mdx$/i.test(rel))
    return <ErrorState>Cannot open project file</ErrorState>
  return <EmbeddedFile item={item} entry={rel} destination={destination} windowed />
}
export default function Canvas({
  item,
  placement,
  placed,
}: {
  item: Item
  placement?: Item
  placed?: () => void
}) {
  const tools = useContext(ProjectTools)
  const s = useStudio()
  const translate = useTranslation()
  const initial = s.state.canvasViews?.[item.path]
  const [removing, remove] = useState<Note>()
  const [nodes, set] = useState<Note[]>([]),
    [view, pan] = useState<{ x: number; y: number; z: number }>(() =>
      initial &&
      [initial.x, initial.y, initial.z].every(Number.isFinite) &&
      initial.z >= 0.01 &&
      initial.z <= 3
        ? initial
        : { x: 0, y: 0, z: 1 },
    )
  const pendingView = useRef<(() => void) | null>(null)
  const recorded = useRef(view)
  useEffect(() => {
    if (recorded.current === view || s.readonly || item.readOnly) return
    pendingView.current = () => {
      pendingView.current = null
      recorded.current = view
      s.set('canvasViews', { ...s.state.canvasViews, [item.path]: view })
    }
    const timer = setTimeout(() => pendingView.current?.(), 350)
    return () => clearTimeout(timer)
  }, [view, item.path, s.state.canvasViews])
  useEffect(() => () => pendingView.current?.(), [])
  const drag = useRef<any>(null),
    revision = useRef<string | undefined>(undefined)
  const world = useRef<HTMLDivElement>(null)
  const [saving, wait] = useState(false),
    [large, maximize] = useState<number | null>(null)
  const opened = useRef(false)
  const [destination, navigate] = useState<{ id?: string; file: Item }>()
  const [front, bringForward] = useState<string>()
  const temporary = useRef(new Set<string>())
  const failed = useRef<number | null>(null)
  const [entry, setEntry] = useState<string>()
  const [entryError, setEntryError] = useState('')
  const [components, register] = useState<Record<string, string>>({})
  const [lines, setLines] = useState<CanvasLine[]>([])
  const [layout, loadLayout] = useState<any>(null)
  const path = item.path + '/canvas.json'
  const editingFile = Object.keys(s.state).some(
    (key) => s.state[key] && key.startsWith('dirty:' + item.path + '/'),
  )
  const [dirty, mark] = useState(false)
  const [generation, bump] = useState(0)
  const feedback = useSaveNotice()
  const changes = useRef(0)
  useEffect(
    () =>
      watchFiles((events) => {
        if (
          events.some(
            (e) =>
              e.type === 'reset' ||
              e.path === path ||
              e.path === item.path + '/studio.json' ||
              (e.path.startsWith(item.path + '/') &&
                (e.type !== 'change' || /\.mdx$/i.test(e.path))),
          )
        )
          bump((v) => v + 1)
      }),
    [item.path, path],
  )
  const { data, error } = useData(
    async (signal) => {
      // A watcher refresh queued before placement must not replace an unsaved window.
      if (dirty || editingFile) return true
      const counter = ++changes.current
      const files = await s.api('list', { path: item.path })
      const has = (name: string) => files.some((f: Item) => f.name === name)
      const r = has('canvas.json') ? await s.api('read', { path }) : undefined
      if (counter !== changes.current) return true
      const parsed = r ? JSON.parse(r.text) : {
        version: 1,
        nodes: template['canvas.json'].nodes.map(n => ({ ...n, title: item.name, height: 520 })),
      }
      const meta = has('studio.json')
        ? JSON.parse((await s.api('read', { path: item.path + '/studio.json' })).text)
        : {}
      const rows = parsed?.nodes
      // Only implicit Program nodes follow the interface language. A missing
      // entry must not prevent explicit files from mounting their own viewers.
      let selected: string | undefined
      let failure = ''
      if (Array.isArray(rows) && rows.some((n) => n?.component === 'Program' && !n.props?.src)) {
        try {
          const { resolved } = await documentEntries(files, meta.entry, s.config, (path) =>
            s.api('list', { path }, signal),
          )
          selected = resolved.entry
        } catch (e) {
          failure = e instanceof Error ? e.message : 'Cannot open project file'
        }
      }
      if (signal.aborted || counter !== changes.current) return true
      register(meta.canvasNodes || {})
      setEntry(selected)
      setEntryError(failure)
      const restoredLines = readCanvasLines(parsed?.studioLines)
      if (
        !restoredLines ||
        !Array.isArray(rows) ||
        rows.some(
          (n) =>
            !Number.isFinite(n?.x) ||
            !Number.isFinite(n.y) ||
            typeof n.component !== 'string' ||
            typeof n.id !== 'string' ||
            !Number.isFinite(n.width) ||
            !Number.isFinite(n.height) ||
            typeof (n.props?.text ?? '') !== 'string' ||
            typeof (n.props?.src ?? '') !== 'string',
        ) ||
        parsed.version !== 1
      )
        throw Error('Invalid canvas format. The original file is unchanged.')
      if (!opened.current) {
        opened.current = true
        const primary = rows.findIndex((n: Note) => n.component === 'Program' && !n.props?.src)
        const index = primary >= 0 ? primary : rows.findIndex((n: Note) =>
          (n.component === 'File' || n.component === 'Program') && /\.mdx$/i.test(n.props?.src || ''),
        )
        if (index >= 0) maximize(index)
      }
      setLines(restoredLines)
      loadLayout(parsed)
      revision.current = r?.revision
      set((previous) =>
        counter === changes.current
          ? [...rows, ...previous.filter((n) => n.id && temporary.current.has(n.id))]
          : previous,
      )
      return true
    },
    [
      item.path,
      generation,
      dirty,
      editingFile,
      s.config.language,
      s.config.documentEntry,
      s.config.followDocumentLanguage,
    ],
  )
  usePublicAction('document.remove-node', ({ path, id, expectedRevision }) => {
    if (
      path !== item.path ||
      dirty ||
      editingFile ||
      saving ||
      s.readonly ||
      item.readOnly ||
      revision.current !== expectedRevision
    )
      return false
    const node = nodes.find((n) => n.id === id)
    if (!node || temporary.current.has(id)) return false
    remove(node)
  })
  function zoomCenter(factor: number) {
    const el = world.current
    if (el)
      pan((v) =>
        zoomViewport(
          v,
          { x: el.clientWidth / 2, y: el.clientHeight / 2 },
          Math.max(0.01, Math.min(3, v.z * factor)),
        ),
      )
  }
  useKeybinding('document.zoomIn', () => zoomCenter(1.2))
  useKeybinding('document.zoomOut', () => zoomCenter(1 / 1.2))
  useKeybinding('document.fit', fit)
  useKeybinding('document.save', () => dirty && save())
  usePublicAction('document.zoom-to-fit', ({ path }) =>
    path === item.path ? fit() : false,
  )
  usePublicAction('document.focus-node', ({ path, id }) => {
    const node = nodes.find((n) => n.id === id)
    if (!node || path !== item.path) return false
    maximize(null)
    reveal(node)
  })
  function windowBoxes(rows: Note[]) {
    const windows = new Map<string, { x: number; y: number; width: number; height: number }>()
    for (const n of rows) {
      if (n.id && !temporary.current.has(n.id))
        windows.set(n.id, { x: n.x, y: n.y, width: n.width ?? 225, height: n.height ?? 150 })
    }
    return windows
  }
  const windows = windowBoxes(nodes)
  const resolved = resolveLines(lines, windows)
  const elements = useCanvasElements({
    windows,
    view,
    lines: resolved,
    hidden: large !== null || !data || !!error,
    readOnly: !!(s.readonly || item.readOnly),
    onChange: (next) => {
      setLines(next)
      change(nodes)
    },
    onNote: () => {
      bringForward(undefined)
      change([
        ...nodes,
        {
          x: (40 + nodes.length * 22 - view.x) / view.z,
          y: (50 + nodes.length * 24 - view.y) / view.z,
          id: crypto.randomUUID(),
          component: 'Note',
          props: { text: '' },
          width: 225,
          height: 160,
        },
      ])
    },
  })
  function fit() {
    frameWindows(nodes, 2)
  }
  function frameWindows(rows: Note[], maxZoom: number) {
    const area = world.current
    if (!area) return
    const bounds = [...rows, ...lineBounds(resolveLines(lines, windowBoxes(rows)))]
    if (!bounds.length) return
    const left = Math.min(...bounds.map((n) => n.x))
    const top = Math.min(...bounds.map((n) => n.y))
    const w = Math.max(...bounds.map((n) => n.x + (n.width ?? 225))) - left
    const h = Math.max(...bounds.map((n) => n.y + (n.height ?? 150))) - top
    const z = Math.max(
      0.01,
      Math.min(maxZoom, (area.clientWidth - 44) / w, (area.clientHeight - 44) / h),
    )
    maximize(null)
    pan({
      x: (area.clientWidth - w * z) / 2 - left * z,
      y: (area.clientHeight - h * z) / 2 - top * z,
      z,
    })
  }
  const canArrange = nodes.length > 0 && !s.readonly && !item.readOnly && !saving && !editingFile
  function arrange(mode: Arrangement) {
    const area = world.current
    if (!area || !canArrange) return
    const next = arrangeWindows(nodes, mode, { width: area.clientWidth, height: area.clientHeight })
    const moved = next.filter((node, i) => node !== nodes[i])
    if (moved.some((node) => !node.id || !temporary.current.has(node.id))) change(next)
    else if (moved.length) set(next)
    frameWindows(next, 1)
  }
  function change(next: Note[]) {
    if (next.length < nodes.length) setLines(resolveLines(resolved, windowBoxes(next)))
    changes.current++
    set(next)
    if (!dirty) {
      mark(true)
      s.set('dirty:' + item.path, true)
    }
  }
  function reveal(node: Note) {
    const el = world.current
    if (!el || !el.clientWidth || !el.clientHeight) return
    const width = node.width || 400,
      height = node.height || 300
    const available = el.clientHeight
    const z = Math.max(
      0.01,
      Math.min(view.z, (el.clientWidth - 44) / width, (available - 36) / height),
    )
    pan({
      x: (el.clientWidth - width * z) / 2 - node.x * z,
      y: (available - height * z) / 2 - node.y * z,
      z,
    })
  }

  function insert(file: string, point?: { x: number; y: number }, guarded = false) {
    if (!file.startsWith(item.path + '/') || !world.current) return
    const src = file.slice(item.path.length + 1)
    if (src.split('/').some((p) => !p || p === '.' || p === '..')) return
    const sourceOf = (n: Note) =>
      (n.component === 'Program' && !n.props?.src ? entry : n.props?.src)?.replace(/^\.\//, '')
    const matches = (n: Note) => sourceOf(n) === src
    const existing = nodes.find((n) => n.id === front && matches(n)) || nodes.find(matches)
    maximize(null)
    if (existing && !point) {
      bringForward(existing.id)
      reveal(existing)
      return existing
    }
    const isTemporary = s.readonly || item.readOnly || guarded || src.endsWith('.studio-ref')
    const width = existing?.width || Math.max(240, Math.min(520, world.current.clientWidth - 64))
    const height = existing?.height || Math.max(180, Math.min(340, world.current.clientHeight - 64))
    const anchor = nodes.find((n) => n.id && n.id === front) || nodes.at(-1)
    let x = anchor ? anchor.x + (anchor.width || 225) + 36 : 32
    let y = anchor?.y ?? 32
    if (point) {
      x = (point.x - view.x) / view.z - width / 2
      y = (point.y - view.y) / view.z - height / 2
    } else {
      for (const n of [...nodes].sort((a, b) => a.x - b.x)) {
        const right = n.x + (n.width || 225)
        if (
          x < right + 16 &&
          x + width + 16 > n.x &&
          y < n.y + (n.height || 150) + 16 &&
          y + height + 16 > n.y
        )
          x = right + 36
      }
    }
    const node: Note = existing
      ? { ...existing, x, y }
      : {
          id: crypto.randomUUID(),
          title: src.split('/').pop(),
          component: 'File',
          props: { src: './' + src },
          width,
          height,
          x,
          y,
        }
    const next = existing ? nodes.map((n) => (n === existing ? node : n)) : [...nodes, node]
    if (isTemporary) {
      if (!existing && node.id) temporary.current.add(node.id)
      set(next)
    } else change(next)
    bringForward(node.id)
    if (!point) reveal(node)
    return node
  }
  useEffect(() => {
    if (!data || !placement || error) return
    insert(placement.path, undefined, placement.guarded)
    placed?.()
  }, [placement, data, error])
  useEffect(() => {
    if (!dirty || saving || failed.current === changes.current) return
    const timer = setTimeout(() => void save(), 350)
    return () => clearTimeout(timer)
  }, [nodes, lines, dirty, saving])
  async function save() {
    if (saving || s.readonly || item.readOnly) return
    const persisted = nodes.filter((n) => !n.id || !temporary.current.has(n.id))
    const before = changes.current
    wait(true)
    try {
      const text = JSON.stringify(
        { ...layout, nodes: persisted, studioLines: resolved.length ? resolved : undefined },
        null,
        2,
      )
      const r = await s.api('save', { path, text, revision: revision.current })
      revision.current = r.revision
      if (before !== changes.current) return
      changes.current++
      mark(false)
      s.set('dirty:' + item.path, false)
      feedback.saved('Canvas saved', true)
    } catch (e: any) {
      failed.current = before
      feedback.failed('Canvas autosave failed: ' + e.message)
    } finally {
      wait(false)
    }
  }
  useCanvasZoom(world, !!data && !error && large === null, drag, pan)
  if (error || !data)
    return error ? <ErrorState>{error}</ErrorState> : <LoadingState>Opening canvas…</LoadingState>
  const grid = (s.config.dotGap || 24) * view.z
  return (
    <ResourceLinks
      open={(file) => {
        if (file.dir || !file.path.startsWith(item.path + '/')) {
          s.run('explorer.open', file)
          return
        }
        const node = insert(file.path)
        if (node) navigate({ id: node.id, file: { ...file, navigationId: crypto.randomUUID() } })
      }}
    >
      <div
        ref={world}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          const r = e.currentTarget.getBoundingClientRect()
          insert(droppedFile(e.dataTransfer), {
            x: e.clientX - r.left,
            y: e.clientY - r.top,
          })
        }}
        className="board-world"
        aria-busy={dirty || saving}
        style={{
          backgroundImage: s.config.canvasDots === false ? 'none' : undefined,
          backgroundSize: grid + 'px ' + grid + 'px',
          backgroundPosition: view.x + 'px ' + view.y + 'px',
        }}
        onPointerDown={(e) => {
          const el = e.target as HTMLElement
          // Portaled toolbar menus also bubble through the canvas in React.
          if (!e.currentTarget.contains(el)) return
          if (large !== null || el.closest('button,textarea,select')) return
          const handle = el.closest<HTMLElement>('[data-note]')
          const i = handle ? Number(handle.dataset.note) : -1
          if (i >= 0) bringForward(nodes[i].id)
          if (i >= 0 && (s.readonly || item.readOnly)) return
          drag.current = {
            resize: !!el.closest('[data-resize]'),
            i,
            x: e.clientX,
            y: e.clientY,
            start: i >= 0 ? nodes[i] : view,
          }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onLostPointerCapture={() => (drag.current = null)}
        onPointerMove={(e) => {
          const a = drag.current
          if (!a) return
          const x = e.clientX - a.x,
            y = e.clientY - a.y
          if (a.i < 0) pan({ ...view, x: a.start.x + x, y: a.start.y + y })
          else
            (a.start.id && temporary.current.has(a.start.id) ? set : change)(
              nodes.map((n, i) =>
                i === a.i
                  ? a.resize
                    ? {
                        ...n,
                        width: Math.min(8192, Math.max(160, a.start.width + x / view.z)),
                        height: Math.min(8192, Math.max(100, a.start.height + y / view.z)),
                      }
                    : { ...n, x: a.start.x + x / view.z, y: a.start.y + y / view.z }
                  : n,
              ),
            )
        }}
      >
        {removing && nodes.includes(removing) && !editingFile && !s.readonly && !item.readOnly && (
          <GlobalPrompt
            destructive
            title={'Remove from canvas?'}
            message={translate(
              'This change will be saved. Linked files are kept, but note content will be lost.',
            )}
            confirm={'Remove'}
            onCancel={() => remove(undefined)}
            onConfirm={() => {
              maximize(null)
              change(nodes.filter((n) => n !== removing))
              remove(undefined)
            }}
          />
        )}
        <div
          style={{
            transform:
              large !== null
                ? 'none'
                : 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.z + ')',
            transformOrigin: '0 0',
          }}
        >
          {nodes.map((n, i) => (
            <div
              className="sticky-note"
              hidden={large !== null && large !== i}
              data-note={i}
              onFocusCapture={() => bringForward(n.id)}
              key={n.id || i}
              style={
                large === i
                  ? {
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      border: 0,
                      borderRadius: 0,
                      boxShadow: 'none',
                      zIndex: 2,
                    }
                  : {
                      left: n.x,
                      top: n.y,
                      width: n.width,
                      height: n.height,
                      zIndex: n.id && front === n.id ? 1 : undefined,
                    }
              }
            >
              <CanvasWindowHeader
                title={n.title || n.component || 'Note ' + (i + 1)}
                maximized={large === i}
                onToggle={() => maximize(large === i ? null : i)}
                closeDisabled={
                  editingFile ||
                  ((s.readonly || item.readOnly) && !temporary.current.has(n.id || ''))
                }
                closeLabel="Remove from canvas"
                onClose={() => {
                  if (n.id && temporary.current.delete(n.id)) {
                    maximize(null)
                    set(nodes.filter((_, j) => i !== j))
                  } else remove(n)
                }}
              />
              {n.component === 'Note' ? (
                <Shadcn.Textarea
                  className="field-sizing-fixed rounded-none border-0"
                  readOnly={s.readonly || item.readOnly}
                  value={n.props?.text || ''}
                  onChange={(e) =>
                    change(
                      nodes.map((row, j) =>
                        i !== j ? row : { ...row, props: { ...row.props, text: e.target.value } },
                      ),
                    )
                  }
                />
              ) : (
                <div
                  className="column node-body"
                  style={{
                    background: 'var(--surface)',
                    color: 'var(--ink)',
                  }}
                >
                  {n.component &&
                  n.component !== 'File' &&
                  Object.hasOwn(components, n.component) &&
                  typeof components[n.component] === 'string' &&
                  /^(?:\.\/)?[\w-]+(?:\/[\w-]+)*\.mdx$/.test(
                    components[n.component],
                  ) ? (
                    <Program
                      key={n.id}
                      item={item}
                      entry={components[n.component].replace(/^\.\//, '')}
                      props={n.props}
                      apply={
                        s.readonly || item.readOnly
                          ? undefined
                          : (props) =>
                              change(nodes.map((row, j) => (i === j ? { ...row, props } : row)))
                      }
                    />
                  ) : n.component === 'Program' && !n.props?.src && !entry ? (
                    <ErrorState action={<Button onClick={() => bump((v) => v + 1)}>Retry</Button>}>
                      {translate(entryError || 'Cannot open project file')}
                    </ErrorState>
                  ) : (
                    <Source
                      destination={
                        destination && destination.id === n.id ? destination.file : undefined
                      }
                      node={
                        n.component === 'Program' && !n.props?.src
                          ? { ...n, props: { ...n.props, src: entry } }
                          : n
                      }
                      item={item}
                    />
                  )}
                </div>
              )}
              {!s.readonly && !item.readOnly && large === null && (
                <span
                  data-resize=""
                  className="absolute bottom-0 right-0 cursor-se-resize px-1 bg-background"
                >
                  ◢
                </span>
              )}
            </div>
          ))}
          <Slot name="canvas.nodes" item={item} />
        </div>
        {elements.layer}
        {tools &&
          createPortal(
            <Toolbar>
              {' '}
              <IconButton label={'Fit all'} onClick={fit}>
                <Scan />
              </IconButton>
              <IconButton
                label={'Zoom out'}
                onClick={() => pan({ ...view, z: Math.max(0.25, view.z - 0.25) })}
              >
                <Minus />
              </IconButton>
              <Button tooltip={'Reset view'} onClick={() => pan({ x: 0, y: 0, z: 1 })}>
                {Math.round(view.z * 100)}%
              </Button>
              <IconButton
                label={'Zoom in'}
                onClick={() => pan({ ...view, z: Math.min(3, view.z + 0.25) })}
              >
                <Plus />
              </IconButton>
              <MoreMenu
                trigger={
                  <IconButton label={translate('Arrange windows')} disabled={!canArrange}>
                    <LayoutGrid />
                  </IconButton>
                }
                items={[
                  { title: 'Arrange in grid', run: () => arrange('grid') },
                  { title: 'Arrange horizontally', run: () => arrange('row') },
                  { title: 'Arrange vertically', run: () => arrange('column') },
                ]}
              />
              {elements.menu}
            </Toolbar>,
            tools,
          )}
      </div>
    </ResourceLinks>
  )
}
