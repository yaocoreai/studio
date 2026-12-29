import { PageWindow, type Metrics } from './page-window'
import { pageName, isPage } from './page'
import { arrangeWindows, type Arrangement } from './arrange'
import { useKeybinding } from '@studio/sdk'
import { readIndex, newIndex, packIndex, saveIndex, indexFile } from './model'
import { documentEntries } from './document-entry'
import { usePublicAction, useTranslation } from '@studio/sdk'
import {
  ResourceLinks,
  CanvasWindowHeader,
  ActionTooltip,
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
import {
  watchFiles,
  droppedFiles,
  useExtensionActions,
  parent,
  baseName,
  zoomAt as zoomViewport,
} from '@studio/sdk'
import { useContext, useEffect, useLayoutEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { CanvasMaximized, ProjectTools, ViewMemory } from './ai-project'
import { useState, useRef } from 'react'
import { useStudio, Slot, useData, type Item } from '@studio/sdk'
import { Plus, Minus, LayoutGrid, GripVertical, X } from 'lucide-react'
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
  placement?: Item[]
  placed?: () => void
}) {
  const tools = useContext(ProjectTools)
  const s = useStudio()
  const translate = useTranslation()
  const memory = useContext(ViewMemory)
  const initial = memory.current ?? s.state.canvasViews?.[item.path]
  const [removing, remove] = useState<Note>()
  const [storedNodes, set] = useState<Note[]>([]),
    [view, pan] = useState<{ x: number; y: number; z: number }>(() =>
      initial &&
      [initial.x, initial.y, initial.z].every(Number.isFinite) &&
      initial.z >= 0.01 &&
      initial.z <= 3
        ? initial
        : { x: 0, y: 0, z: 1 },
    )
  const [filesOnDisk, listFiles] = useState<Item[]>([])
  const [metrics, measure] = useState<Record<string, Metrics>>({})
  const nodes = useMemo(
    () =>
      storedNodes.map((n) => {
        const name = pageName(n)
        if (!name) return n
        const m = metrics[name]
        return {
          ...n,
          height: m?.ratio ? Math.ceil(((n.width ?? 390) - 2) * m.ratio) + m.chrome : 300,
        }
      }),
    [storedNodes, metrics],
  )
  useLayoutEffect(() => {
    memory.current = view
  }, [view, memory])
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
    revision = useRef('')
  const world = useRef<HTMLDivElement>(null)
  const [saving, wait] = useState(false),
    [large, maximize] = useState<number | null>(null)
  const isMaximized = large !== null
  const opened = useRef(false)
  const [destination, navigate] = useState<{ id?: string; file: Item }>()
  const [front, bringForward] = useState<string>()
  const temporary = useRef(new Set<string>())
  const failed = useRef<number | null>(null)
  const [entry, setEntry] = useState<string>()
  const [entryError, setEntryError] = useState('')
  const [components, register] = useState<Record<string, string>>({})
  const [lines, setLines] = useState<CanvasLine[]>([])
  const [protectedIndex, protect] = useState(false)
  const readOnly = !!(s.readonly || item.readOnly || item.blocked || item.guarded || protectedIndex)
  const [layout, loadLayout] = useState<any>(null)
  const path = item.path + '/' + indexFile
  const editingFile = Object.keys(s.state).some(
    (key) => s.state[key] && key.startsWith('dirty:' + item.path + '/'),
  )
  const [dirty, mark] = useState(false)
  const [generation, bump] = useState(0)
  const feedback = useSaveNotice()
  const changes = useRef(0)
  useEffect(
    () =>
      watchFiles(
        (events) => {
          const entryChanged = events.some(
            (e) =>
              e.type === 'reset' ||
              e.path === path ||
              (e.path !== path &&
                e.path.startsWith(item.path + '/') &&
                (e.type !== 'change' || /\.mdx$/i.test(e.path))),
          )
          if (entryChanged || events.some((e) => e.path === path)) bump((v) => v + 1)
        },
        { subtrees: [item.path] },
      ),
    [item.path, path],
  )
  function retryEntry() {
    bump((v) => v + 1)
  }
  const { data, error } = useData(
    async (signal) => {
      // A watcher refresh queued before placement must not replace an unsaved window.
      if (dirty || editingFile) return true
      const counter = ++changes.current
      const files = await s.api('list', { path: item.path })
      const has = (name: string) => files.some((f: Item) => f.name === name)
      const r = has(indexFile) ? await s.api('read', { path }) : undefined
      if (counter !== changes.current) return true
      const index = r ? readIndex(r.text) : newIndex(item.name)
      const parsed = index.canvas
      const meta = index.project
      const rows = parsed?.nodes
      listFiles(files)
      let selected: string | undefined
      let failure = ''
      try {
        selected = (await documentEntries(files)).resolved.entry
      } catch {
        failure = 'Cannot open project file'
      }
      if (signal.aborted || counter !== changes.current) return true
      register(meta.canvasNodes || {})

      setEntry(selected)
      setEntryError(failure)
      const restoredLines = readCanvasLines(parsed?.lines)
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
            (!Number.isFinite(n.height) && !pageName(n)) ||
            typeof (n.props?.text ?? '') !== 'string' ||
            typeof (n.props?.src ?? '') !== 'string',
        )
      )
        throw Error('Invalid canvas format. The original file is unchanged.')
      if (!opened.current) {
        opened.current = true
        const home = rows.find((n: Note) => pageName(n) === 'index.mdx')
        if (home && !initial) pan({ x: 32 - home.x, y: 32 - home.y, z: 1 })
      }
      setLines(restoredLines)
      protect(!!r && (!r.editableText || !r.revision || !!r.protectedFields))
      loadLayout(index)
      revision.current = r?.revision ?? ''
      set((previous) =>
        counter === changes.current
          ? [...rows, ...previous.filter((n) => n.id && temporary.current.has(n.id))]
          : previous,
      )
      return true
    },
    [item.path, generation, dirty, editingFile],
  )
  usePublicAction('ux.remove-node', ({ path, id, expectedRevision }) => {
    if (
      path !== item.path ||
      dirty ||
      editingFile ||
      saving ||
      readOnly ||
      revision.current !== expectedRevision
    )
      return false
    const node = nodes.find((n) => n.id === id)
    if (!node || temporary.current.has(id)) return false
    remove(node)
  })
  function zoomCenter(factor: number) {
    if (isMaximized) return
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
  useKeybinding('ux.zoomIn', () => zoomCenter(1.2))
  useKeybinding('ux.zoomOut', () => zoomCenter(1 / 1.2))
  useKeybinding('ux.fit', () => !isMaximized && fit())
  useKeybinding('ux.save', () => dirty && save())
  usePublicAction('ux.zoom-to-fit', ({ path }) => (path === item.path ? fit() : false))
  usePublicAction('ux.focus-node', ({ path, id }) => {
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
    autoRoute: true,
    hidden: isMaximized || !data || !!error,
    readOnly: !!readOnly,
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
    const boxes = windowBoxes(rows)
    const bounds = [...rows, ...lineBounds(resolveLines(lines, boxes), boxes)]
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
  const canArrange = !isMaximized && nodes.length > 0 && !readOnly && !saving && !editingFile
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

  const actions = useExtensionActions()
  const [drop, receive] = useState<{ files: Item[]; point: { x: number; y: number } }>()
  async function accept(paths: string[], point: { x: number; y: number }) {
    try {
      const files: Item[] = []
      for (const dir of new Set(paths.map(parent))) {
        const list: Item[] = await s.api('list', { path: dir })
        files.push(
          ...list.filter(
            (i) => paths.includes(i.path) && !i.dir && !i.blocked && !i.guarded && !i.sourceBlob,
          ),
        )
      }
      const outside = files.filter((i) => !i.path.startsWith(item.path + '/'))
      if (outside.length) {
        if (readOnly) return
        if (outside.length > 32) return s.notice(translate('Select up to 32 items'), 'warning')
        const ok = await actions.run('explorer.request-file-operation', {
          operation: 'copy',
          paths: outside.map((i) => i.path),
          target: item.path,
        })
        if (!ok) return
      }
      receive({
        files: files.map((i) =>
          outside.includes(i) ? { ...i, path: item.path + '/' + baseName(i.path) } : i,
        ),
        point,
      })
    } catch (e) {
      s.notice((e as Error).message, 'error')
    }
  }
  useEffect(() => {
    if (!drop || !data || error) return
    insertFiles(drop.files, drop.point)
    receive(undefined)
  }, [drop, data, error])
  function insertFiles(files: Item[], point?: { x: number; y: number }) {
    if (!files.length || !world.current) return
    if (files.length === 1) return insert(files[0].path, point, files[0].guarded)
    const next = [...nodes]
    const added: Note[] = []
    const columns = Math.ceil(Math.sqrt(files.length))
    const width = Math.max(520, ...nodes.map((n) => n.width || 0)) + 36
    const height = Math.max(340, ...nodes.map((n) => n.height || 0)) + 36
    const origin = point ?? {
      x:
        view.x +
        view.z * (width / 2 + Math.max(0, ...nodes.map((n) => n.x + (n.width || 225) + 36))),
      y: view.y + (view.z * height) / 2,
    }
    for (const file of files) {
      const node = insert(
        file.path,
        {
          x: origin.x + (added.length % columns) * width * view.z,
          y: origin.y + Math.floor(added.length / columns) * height * view.z,
        },
        file.guarded,
        next,
      )
      if (node) {
        if (node.id && file.path.endsWith('.studio-ref') && !nodes.some((n) => n.id === node.id))
          temporary.current.add(node.id)
        added.push(node)
      }
    }
    if (!added.length) return
    if (readOnly) set(next)
    else change(next)
    bringForward(added.at(-1)?.id)
    if (!point) frameWindows(added, 1)
  }
  function insert(file: string, point?: { x: number; y: number }, guarded = false, source = nodes) {
    if (!file.startsWith(item.path + '/') || !world.current) return
    const src = file.slice(item.path.length + 1)
    if (src.split('/').some((p) => !p || p === '.' || p === '..')) return
    const sourceOf = (n: Note) =>
      (n.component === 'Program' && !n.props?.src ? entry : n.props?.src)?.replace(/^\.\//, '')
    const matches = (n: Note) => sourceOf(n) === src
    const existing = source.find((n) => n.id === front && matches(n)) || source.find(matches)
    maximize(null)
    if (existing && !point) {
      bringForward(existing.id)
      reveal(existing)
      return existing
    }
    const isTemporary = readOnly || guarded || src.endsWith('.studio-ref')
    const width =
      existing?.width ||
      Math.max(240, Math.min(isPage(src) ? 390 : 520, world.current.clientWidth - 64))
    const height = existing?.height || Math.max(180, Math.min(340, world.current.clientHeight - 64))
    const anchor = source.find((n) => n.id && n.id === front) || source.at(-1)
    let x = anchor ? anchor.x + (anchor.width || 225) + 36 : 32
    let y = anchor?.y ?? 32
    if (point) {
      x = (point.x - view.x) / view.z - width / 2
      y = (point.y - view.y) / view.z - height / 2
    } else {
      for (const n of [...source].sort((a, b) => a.x - b.x)) {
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
    const next = existing ? source.map((n) => (n === existing ? node : n)) : [...source, node]
    if (source !== nodes) {
      source.splice(0, source.length, ...next)
      return node
    }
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
    insertFiles(placement)
    placed?.()
  }, [placement, data, error])
  useEffect(() => {
    if (!dirty || saving || failed.current === changes.current) return
    const timer = setTimeout(() => void save(), 350)
    return () => clearTimeout(timer)
  }, [nodes, lines, dirty, saving])
  async function save() {
    if (saving || readOnly) return
    const persisted = nodes
      .filter((n) => !n.id || !temporary.current.has(n.id))
      .map((n) => (pageName(n) ? { ...n, height: undefined } : n))
    const before = changes.current
    wait(true)
    try {
      const text = packIndex(layout, 'canvas', {
        ...layout.canvas,
        nodes: persisted,
        lines: resolved,
      })
      revision.current = await saveIndex(s, path, revision.current, text)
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
  const reportMaximized = useContext(CanvasMaximized)
  const maximized = error ? false : data ? isMaximized : null
  useLayoutEffect(() => {
    reportMaximized(maximized)
    return () => reportMaximized(null)
  }, [reportMaximized, maximized])
  useCanvasZoom(world, !!data && !error && large === null, drag, pan)
  if (error || !data)
    return error ? <ErrorState>{error}</ErrorState> : <LoadingState>Opening canvas…</LoadingState>
  const grid = (s.config.uxDotGap || 24) * view.z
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
          void accept(droppedFiles(e.dataTransfer).paths, {
            x: e.clientX - r.left,
            y: e.clientY - r.top,
          })
        }}
        className="board-world"
        aria-busy={dirty || saving}
        style={{
          backgroundImage: s.config.uxCanvasDots === false ? 'none' : undefined,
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
          if (i >= 0 && readOnly) return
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
                        width: Math.min(
                          8192,
                          Math.max(pageName(n) ? 300 : 160, a.start.width + x / view.z),
                        ),
                        height: Math.min(8192, Math.max(100, a.start.height + y / view.z)),
                      }
                    : { ...n, x: a.start.x + x / view.z, y: a.start.y + y / view.z }
                  : n,
              ),
            )
        }}
      >
        {removing && nodes.some((n) => n.id === removing.id) && !editingFile && !readOnly && (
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
              change(nodes.filter((n) => n.id !== removing.id))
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
          {nodes.map((n, i) => {
            const closeDisabled = editingFile || (readOnly && !temporary.current.has(n.id || ''))
            const close = () => {
              if (n.id && temporary.current.delete(n.id)) {
                maximize(null)
                set(nodes.filter((_, j) => i !== j))
              } else remove(n)
            }
            const header = () =>
              pageName(n) ? (
                <header>
                  <ActionTooltip label={pageName(n)}>
                    <span className="window-grip">
                      <GripVertical size={16} />
                    </span>
                  </ActionTooltip>
                  <IconButton label="Remove from canvas" disabled={closeDisabled} onClick={close}>
                    <X />
                  </IconButton>
                </header>
              ) : (
                <CanvasWindowHeader
                  title={n.title || n.component || 'Note ' + (i + 1)}
                  maximized={large === i}
                  onToggle={() => maximize(large === i ? null : i)}
                  closeDisabled={closeDisabled}
                  closeLabel="Remove from canvas"
                  onClose={close}
                />
              )
            return (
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
                {pageName(n) ? (
                  <>
                    {header()}
                    <PageWindow
                      compact={(n.width ?? 390) < 340}
                      key={pageName(n)}
                      root={item.path}
                      name={pageName(n)}
                      files={filesOnDisk}
                      generation={generation}
                      readOnly={readOnly || editingFile}
                      large={large === i}
                      report={(m) => measure((prev) => ({ ...prev, [pageName(n)]: m }))}
                      jump={(name) => {
                        const target = filesOnDisk.find(
                          (f) => f.name === name && !f.blocked && !f.guarded && !f.dir,
                        )
                        if (target) insert(target.path)
                        else s.notice(translate('Cannot open project file'), 'warning')
                      }}
                    />
                  </>
                ) : (
                  <>
                    {header()}
                    {n.component === 'Note' ? (
                      <Shadcn.Textarea
                        className="field-sizing-fixed rounded-none border-0"
                        readOnly={readOnly}
                        value={n.props?.text || ''}
                        onChange={(e) =>
                          change(
                            nodes.map((row, j) =>
                              i !== j
                                ? row
                                : { ...row, props: { ...row.props, text: e.target.value } },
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
                        /^(?:\.\/)?[\w-]+(?:\/[\w-]+)*\.mdx$/.test(components[n.component]) ? (
                          <Program
                            key={n.id}
                            item={item}
                            entry={components[n.component].replace(/^\.\//, '')}
                            props={n.props}
                            apply={
                              readOnly
                                ? undefined
                                : (props) =>
                                    change(
                                      nodes.map((row, j) => (i === j ? { ...row, props } : row)),
                                    )
                            }
                          />
                        ) : n.component === 'Program' && !n.props?.src && !entry ? (
                          <ErrorState action={<Button onClick={retryEntry}>Retry</Button>}>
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
                  </>
                )}
                {!readOnly && large === null && (
                  <span
                    data-resize=""
                    className="absolute bottom-0 right-0 cursor-se-resize px-1 bg-background"
                  >
                    ◢
                  </span>
                )}
              </div>
            )
          })}
          <Slot name="ux.canvas.nodes" item={item} />
        </div>
        {elements.layer}
        {tools &&
          createPortal(
            <Toolbar>
              <IconButton
                label={'Zoom out'}
                disabled={isMaximized}
                onClick={() => pan({ ...view, z: Math.max(0.25, view.z - 0.25) })}
              >
                <Minus />
              </IconButton>
              <Button
                tooltip={'Reset view'}
                disabled={isMaximized}
                onClick={() => pan({ x: 0, y: 0, z: 1 })}
              >
                {Math.round(view.z * 100)}%
              </Button>
              <IconButton
                label={'Zoom in'}
                disabled={isMaximized}
                onClick={() => pan({ ...view, z: Math.min(3, view.z + 0.25) })}
              >
                <Plus />
              </IconButton>
              <MoreMenu
                trigger={
                  <IconButton label={translate('Arrange windows')} disabled={isMaximized}>
                    <LayoutGrid />
                  </IconButton>
                }
                items={[
                  { title: 'Fit all', run: fit },
                  { title: 'Arrange in grid', disabled: !canArrange, run: () => arrange('grid') },
                  {
                    title: 'Arrange horizontally',
                    disabled: !canArrange,
                    run: () => arrange('row'),
                  },
                  {
                    title: 'Arrange vertically',
                    disabled: !canArrange,
                    run: () => arrange('column'),
                  },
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
