import { decode } from './formats'
import { Exchange } from './exchange'
import { useLayoutEffect, useEffect, useRef, useState } from 'react'
import {
  Slot,
  copyText,
  editHistory,
  projectFiles,
  readStream,
  useData,
  useStudio,
  usePublicAction,
  type API,
  type Item,
  type ProjectText,
} from '@studio/sdk'
import { useMapViewport } from './viewport'
import { Connections, useAppearance } from './appearance'
import { Glyph } from './icons'
import {
  useLabels,
  LoadingState,
  Button,
  Input,
  IconButton,
  StatusBar,
  Toolbar,
} from '@studio/ui'
import { Controls, entry } from './shared'
import {
  invalidMap,
  destination,
  type Placement,
  move,
  parse,
  at,
  replace,
  count,
  maxDepth,
  maxNodes,
  type Topic,
  type Path,
} from './tree'

type Snapshot = { root: Topic; path: Path }
function Editor({
  item,
  initial,
}: {
  item: Item
  initial: ProjectText & { root: Topic; size?: number }
}) {
  const studio = useStudio()
  const t = useLabels()
  const [history, setHistory] = useState(() =>
    editHistory<Snapshot>({ root: initial.root, path: [] }),
  )
  const [{ root, path }, show] = useState(history.current)
  const [saved, commit] = useState({
    root,
    revision: initial.revision,
    text: initial.text,
    editableText: initial.editableText,
    size: initial.size,
  })
  const [busy, saving] = useState(false)
  const [error, fail] = useState('')
  // A first click must not move the button out from under the second click.
  const pointerSelection = useRef<Path | null>(null)
  const [reading, refreshing] = useState(false)
  const [readError, report] = useState('')
  const [centerTick, recenter] = useState(0)
  const active = useRef<HTMLButtonElement>(null)
  const [draft, edit] = useState<string | null>(null)
  const editing = useRef(false)
  useLayoutEffect(() => {
    editing.current = draft !== null
  }, [draft])
  const [drag, dragging] = useState<Path | null>(null)
  const { board, content, zoom, scale } = useMapViewport(!!drag)
  const [hover, highlight] = useState<{
    node: Topic
    position: Placement
  } | null>(null)
  // Branch arrays survive renames and moves. Keep disclosure state local to this view.
  const [folded] = useState(() => new WeakSet<Topic[]>())
  const foldAnchor = useRef<{
    button: HTMLButtonElement
    rect: DOMRect
  } | null>(null)
  const [foldVersion, redraw] = useState(0)
  const { line, layout, menu, key: appearanceKey } = useAppearance(item.path, root)
  const dirty = root !== saved.root || (draft !== null && draft !== at(root, path).title)
  const external = !item.dir
  const noWrite =
    studio.readonly || !!item.readOnly || !!item.guarded || !!item.blocked || !!item.sourceBlob
  const readonly = external || noWrite || !saved.editableText
  const [editMode, setEditMode] = useState('mindmapEdit' in item && item.mindmapEdit === true)
  const editable = editMode && !readonly
  const locked = !editable || reading
  const topic = at(root, path)
  const total = count(root)
  const selection = topic.id || ['root', ...path].join('-')
  useEffect(() => {
    if (!external && studio.state.active === item.path)
      studio.set('mindmap.selection:' + item.path, selection)
  }, [item.path, selection, external, studio.state.active])
  function act(input: { path: string; id?: string; value?: string }, op: string) {
    if (
      input.path !== item.path ||
      studio.state.active !== item.path ||
      external ||
      reading ||
      draft !== null ||
      drag
    )
      return false
    if (input.id !== undefined) {
      function find(n: Topic, route: Path): Path | undefined {
        if ((n.id || ['root', ...route].join('-')) === input.id) return route
        for (const [i, c] of n.children.entries()) {
          const result = find(c, [...route, i])
          if (result) return result
        }
      }
      const route = find(root, [])
      if (!route || (op === 'edit' && locked)) return false
      const target = at(root, route)
      restore({ root, path: route })
      if (op === 'edit') edit(target.title)
      if (op === 'expand' || op === 'collapse') {
        if (op === 'expand') folded.delete(target.children)
        else folded.add(target.children)
        redraw((v) => v + 1)
      }
      return true
    }
    if (op === 'undo' || op === 'redo') {
      if (locked) return false
      restore(op === 'undo' ? history.undo() : history.redo())
      return true
    }
    if (op === 'layout' || op === 'line') {
      if (
        !input.value ||
        !(op === 'layout' ? ['right', 'left', 'both'] : ['curve', 'rounded', 'straight']).includes(
          input.value,
        )
      )
        return false
      studio.set(appearanceKey, { line, layout, [op]: input.value })
      return true
    }
    if (op === 'fit' && board.current && content.current)
      scale(
        Math.floor(
          100 *
            Math.min(
              1,
              board.current.clientWidth / content.current.offsetWidth,
              board.current.clientHeight / content.current.offsetHeight,
            ),
        ),
      )
    recenter((n) => n + 1)
    return true
  }
  usePublicAction('files.focus-topic', (input) => act(input, 'focus'))
  usePublicAction('files.expand-topic', (input) => act(input, 'expand'))
  usePublicAction('files.collapse-topic', (input) => act(input, 'collapse'))
  usePublicAction('files.edit-topic', (input) => act(input, 'edit'))
  usePublicAction('files.set-mindmap-layout', (input) => act(input, 'layout'))
  usePublicAction('files.set-mindmap-connection', (input) => act(input, 'line'))
  usePublicAction('files.undo-mindmap', (input) => act(input, 'undo'))
  usePublicAction('files.redo-mindmap', (input) => act(input, 'redo'))
  usePublicAction('files.fit-mindmap', (input) => act(input, 'fit'))
  usePublicAction('files.center-mindmap', (input) => act(input, 'center'))
  useEffect(() => {
    studio.set('dirty:' + item.path, dirty || busy)
  }, [dirty, busy, item.path])
  useLayoutEffect(() => {
    if (pointerSelection.current === path) {
      pointerSelection.current = null
      return
    }
    active.current?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [path])
  useLayoutEffect(() => {
    const anchor = foldAnchor.current
    foldAnchor.current = null
    if (!anchor?.button.isConnected) return
    const rect = anchor.button.getBoundingClientRect()
    board.current?.scrollBy(rect.left - anchor.rect.left, rect.top - anchor.rect.top)
  }, [foldVersion])
  useLayoutEffect(() => {
    const el = board.current
    const map = content.current
    if (external && el && map && el.clientWidth && el.clientHeight) {
      const ratio = Math.min(
        1,
        el.clientWidth / map.offsetWidth,
        el.clientHeight / map.offsetHeight,
      )
      scale(Math.floor(100 * ratio))
    }
    if (el)
      el.scrollTo((el.scrollWidth - el.clientWidth) / 2, (el.scrollHeight - el.clientHeight) / 2)
  }, [centerTick, layout, external])
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        locked ||
        e.isComposing ||
        e.altKey ||
        !(e.metaKey || e.ctrlKey) ||
        (e.target instanceof Element && e.target.closest('input,[role=dialog]'))
      )
        return
      const key = e.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      e.preventDefault()
      restore(key === 'y' || e.shiftKey ? history.redo() : history.undo())
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [history, locked])
  function restore(next: Snapshot) {
    let node = next.root
    for (const i of next.path) {
      folded.delete(node.children)
      node = node.children[i]
    }
    show(next)
  }
  function finish() {
    if (draft !== null && draft !== topic.title) change(path, { ...topic, title: draft })
    edit(null)
  }
  function endDrag() {
    dragging(null)
    highlight(null)
  }
  function change(where: Path, next: Topic, select = path) {
    if (!locked) show(history.commit({ root: replace(root, where, next), path: select }))
  }
  function add(sibling: boolean) {
    const where = sibling ? path.slice(0, -1) : path
    const parent = at(root, where)
    const children = parent.children.slice()
    const i = sibling ? path[path.length - 1] + 1 : children.length
    children.splice(i, 0, {
      ...(root.id ? { id: crypto.randomUUID() } : {}),
      title: t('New topic'),
      children: [],
    })
    change(where, { ...parent, children }, [...where, i])
    edit(children[i].title)
  }
  function remove() {
    const where = path.slice(0, -1)
    const parent = at(root, where)
    change(
      where,
      {
        ...parent,
        children: parent.children.filter((_, i) => i !== path.at(-1)),
      },
      where,
    )
  }
  // Each write uses the previous acknowledgement. Edits made in flight stay queued.
  useEffect(() => {
    // Switching to preview stops new edits but must still flush the last commit.
    if (readonly || reading || busy || error || root === saved.root || draft !== null) return
    const id = window.setTimeout(async () => {
      saving(true)
      try {
        const text = JSON.stringify(root, null, 2) + '\n'
        const result = await projectFiles(studio, item.path).save(entry, text, saved.revision)
        const actual = result.text ?? text
        if (actual !== text) {
          const filtered = parse(actual)
          commit({
            ...saved,
            root: filtered,
            text: actual,
            revision: result.revision,
          })
          if (history.current.root !== root || editing.current) {
            fail(
              t(
                'Saved content was filtered. Review local changes.',
              ),
            )
          } else {
            const clean = editHistory<Snapshot>({ root: filtered, path: [] })
            setHistory(clean)
            show(clean.current)
          }
        } else commit({ ...saved, root, text, revision: result.revision })
      } catch (e) {
        fail(String(e))
      } finally {
        saving(false)
      }
    }, 250)
    return () => clearTimeout(id)
  }, [root, saved, busy, readonly, reading, error, draft, history, item.path])
  async function refresh() {
    if (dirty || busy || reading || draft !== null) return
    refreshing(true)
    report('')
    try {
      const file = await loadMap(studio, item)
      const fresh = file.root
      const next = editHistory<Snapshot>({ root: fresh, path: [] })
      setHistory(next)
      show(next.current)
      commit({ ...file, root: fresh })
      fail('')
      recenter((n) => n + 1)
    } catch (e) {
      report(String(e))
    } finally {
      refreshing(false)
    }
  }
  const panel = {
    display: 'flex',
    alignItems: 'center',
    background: 'hsl(var(--background))',
    border: '1px solid hsl(var(--border))',
    borderRadius: 10,
    boxShadow: '0 2px 6px #0001',
    padding: 2,
  } as const
  const small = { width: 26, height: 26, padding: 0, borderRadius: 7 }
  const bytes = saved.size ?? new TextEncoder().encode(saved.text).length
  function branch(
    node: Topic,
    route: Path,
    color: string,
    left = layout === 'left',
  ): React.ReactNode {
    const selected = node === topic
    const split = !route.length && layout === 'both'
    function children(onLeft: boolean) {
      if (collapsed || !node.children.length) return null
      const rows = node.children.map((child, i) => {
        if ((split ? i % 2 === 1 : left) !== onLeft) return null
        const tint = route.length ? color : ['#0d9488', '#d97706', '#8b5cf6', '#0284c7'][i % 4]
        return branch(child, [...route, i], tint, onLeft)
      })
      if (!rows.some(Boolean)) return null
      return (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: onLeft ? 'flex-end' : 'flex-start',
          }}
        >
          {rows}
        </div>
      )
    }
    const collapsed = folded.has(node.children)
    const position = hover?.node === node ? hover.position : null
    const target = position === 'child'
    function locate(event: React.DragEvent<HTMLDivElement>): Placement {
      if (!route.length) return 'child'
      const rect = event.currentTarget.getBoundingClientRect()
      const fraction = (event.clientY - rect.top) / rect.height
      return fraction < 0.27 ? 'before' : fraction > 0.73 ? 'after' : 'child'
    }
    const draggable = !locked && !!route.length
    const hint = t(
      'Double-click to edit. Drop above or below to reorder, or in the middle to nest.',
    )
    return (
      <div
        key={route.join('.')}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: external ? 76 : 112,
          paddingBlock: external ? 8 : 22,
        }}
      >
        {children(true)}
        <div
          data-topic={route.join('.')}
          data-color={color}
          onDragOver={(e) => {
            if (!drag || locked) return
            const next = locate(e)
            if (!destination(root, drag, route, next, layout === 'both')) {
              if (hover) highlight(null)
              return
            }
            e.preventDefault()
            e.dataTransfer.dropEffect = 'move'
            if (position !== next) highlight({ node, position: next })
          }}
          onDragLeave={(e) => {
            if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return
            highlight((current) => (current?.node === node ? null : current))
          }}
          onDrop={(e) => {
            e.preventDefault()
            if (!drag || locked) return
            const next = move(root, drag, route, locate(e), layout === 'both')
            endDrag()
            if (next) restore(history.commit(next))
          }}
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: 72,
          }}
        >
          {!locked && selected && draft !== null ? (
            <Input
              ref={(el) => {
                if (el && document.activeElement !== el)
                  el.scrollIntoView({ block: 'nearest', inline: 'center' })
              }}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              aria-label={t('Edit topic')}
              style={{
                width: 200,
                height: 40,
                borderColor: color,
                userSelect: 'text',
              }}
              value={draft}
              onChange={(e) => edit(e.target.value)}
              onBlur={finish}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Enter') {
                  e.preventDefault()
                  e.currentTarget.blur()
                }
                if (e.key === 'Escape') {
                  e.stopPropagation()
                  edit(null)
                }
              }}
            />
          ) : (
            <Button
              title={locked ? node.title : hint}
              draggable={draggable}
              onDoubleClick={() => {
                if (!locked) {
                  show({ root, path: route })
                  edit(node.title)
                }
              }}
              onDragStart={(e) => {
                if (!draggable) {
                  e.preventDefault()
                  return
                }
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('application/x-mindmap-node', 'move')
                dragging(route)
              }}
              onDragEnd={endDrag}
              ref={selected ? active : undefined}
              variant={route.length ? 'outline' : 'primary'}
              aria-pressed={selected}
              style={{
                height: 'auto',
                minHeight: 40,
                minWidth: 72,
                maxWidth: 220,
                whiteSpace: 'pre-wrap',
                overflowWrap: 'anywhere',
                borderColor: color,
                cursor: draggable ? 'grab' : undefined,
                opacity: drag && at(root, drag) === node ? 0.45 : 1,
                boxShadow: target ? '0 0 0 6px #14b8a655' : undefined,
                outline: target
                  ? '3px solid #0d9488'
                  : editable && selected
                    ? '3px solid ' + color
                    : undefined,
                outlineOffset: 2,
              }}
              onClick={() => {
                pointerSelection.current = route
                show({ root, path: route })
              }}
            >
              <span>{node.title || t('Untitled')}</span>
            </Button>
          )}
          {drag &&
            !!route.length &&
            (['top', 'bottom'] as const).map((side) => (
              <span
                key={side}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  [side]: '100%',
                  left: 0,
                  right: 0,
                  height: 14,
                }}
              />
            ))}
          {(position === 'before' || position === 'after') && (
            <span
              data-insert={position}
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: -5,
                right: -5,
                [position === 'before' ? 'top' : 'bottom']: -10,
                height: 3,
                borderRadius: 2,
                background: '#0d9488',
                boxShadow: '0 0 0 2px var(--surface)',
                pointerEvents: 'none',
              }}
            />
          )}
          {selected && !locked && draft === null && !drag && (
            <>
              {!!path.length && (
                <div
                  style={{
                    ...panel,
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    zIndex: 2,
                  }}
                >
                  <IconButton
                    style={small}
                    label={t('Add sibling')}
                    disabled={total >= maxNodes}
                    onClick={() => add(true)}
                  >
                    <Glyph name="plus" />
                  </IconButton>
                  <IconButton
                    style={{ ...small, color: '#dc5252' }}
                    label={t('Delete branch')}
                    onClick={remove}
                  >
                    <Glyph name="trash" />
                  </IconButton>
                </div>
              )}
              <IconButton
                variant="outline"
                style={{
                  ...small,
                  position: 'absolute',
                  [left ? 'right' : 'left']: node.children.length
                    ? 'calc(100% + 22px)'
                    : 'calc(100% + 7px)',
                  borderRadius: 20,
                  borderColor: color,
                  zIndex: 2,
                }}
                label={t('Add child')}
                disabled={total >= maxNodes || path.length >= maxDepth}
                onClick={() => add(false)}
              >
                <Glyph name="plus" />
              </IconButton>
            </>
          )}
          {!!node.children.length && (
            <Button
              variant="outline"
              tooltip={collapsed ? t('Expand') : t('Collapse')}
              aria-expanded={!collapsed}
              aria-label={
                (collapsed ? t('Expand') : t('Collapse')) + ' ' + node.title
              }
              style={{
                borderRadius: 99,
                position: 'absolute',
                [left ? 'right' : 'left']: 'calc(100% - 8px)',
                zIndex: 1,
                background: 'hsl(var(--background))',
                padding: 0,
                width: 24,
                height: 24,
                borderColor: color,
              }}
              onClick={(event) => {
                const button = event.currentTarget
                foldAnchor.current = {
                  button,
                  rect: button.getBoundingClientRect(),
                }
                if (collapsed) folded.delete(node.children)
                else {
                  folded.add(node.children)
                  if (route.every((v, i) => path[i] === v)) show({ root, path: route })
                }
                redraw((n) => n + 1)
              }}
            >
              <Glyph name={collapsed !== left ? 'expand' : 'collapse'} />
            </Button>
          )}
        </div>
        {children(false)}
      </div>
    )
  }
  const context = {
    item,
    kind: 'mindmap',
    details: { kind: 'mindmap', bytes },
  }
  const tools = (
    <>
      {external ? (
        <Exchange item={item} root={root} convert disabled={noWrite || reading} />
      ) : !readonly && (
        <IconButton
          label={editable ? t('Preview') : t('Edit')}
          disabled={reading}
          onClick={() => {
            if (editable) {
              finish()
              endDrag()
            }
            setEditMode(!editable)
          }}
        >
          <Glyph name={editable ? 'preview' : 'edit'} />
        </IconButton>
      )}
      {menu}
      <Exchange
        item={item}
        root={root}
        disabled={noWrite || dirty || busy || reading || draft !== null}
      />
      <span
        style={{
          height: 18,
          borderLeft: '1px solid hsl(var(--border))',
          marginInline: 4,
        }}
      />
      <IconButton
        label={t('Zoom out')}
        disabled={zoom <= 50}
        onClick={() => scale(zoom - 25)}
      >
        <Glyph name="minus" />
      </IconButton>
      <Button
        tooltip={t('Reset zoom to 100%')}
        style={{ minWidth: 56, fontVariantNumeric: 'tabular-nums' }}
        onClick={() => scale(100)}
      >
        {Math.round(zoom)}%
      </Button>
      <IconButton
        label={t('Zoom in')}
        disabled={zoom >= 200}
        onClick={() => scale(zoom + 25)}
      >
        <Glyph name="plus" />
      </IconButton>
      <span
        style={{
          height: 18,
          borderLeft: '1px solid hsl(var(--border))',
          marginInline: 4,
        }}
      />
      <IconButton label={t('Center map')} onClick={() => recenter((n) => n + 1)}>
        <Glyph name="center" />
      </IconButton>
      <IconButton
        label={t('Refresh')}
        disabled={dirty || busy || reading || draft !== null}
        onClick={refresh}
      >
        <Glyph name="refresh" />
      </IconButton>
    </>
  )
  return (
    <section
      className="column"
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <div
        className="bar"
        style={
          item.toolbarInsets && {
            paddingLeft: item.toolbarInsets.left,
            paddingRight: item.toolbarInsets.right,
          }
        }
      >
        <b className="min-w-0 truncate" title={item.name}>
          {item.name}
        </b>
        <Toolbar
          className="min-w-0 max-w-[80%] shrink-0 overflow-x-auto"
          style={{
            maxWidth: '80%',
            overflowX: 'auto',
            flexShrink: 0,
            padding: '2px',
          }}
        >
          <Controls.Provider value={tools}>
            <Slot name="file.toolbar" {...context} editing={editable} />
          </Controls.Provider>
        </Toolbar>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <div
          role="group"
          aria-label={t('Mind map')}
          ref={board}
          style={{
            height: '100%',
            overflow: 'auto',
            containerType: 'size',
            cursor: 'grab',
            userSelect: 'none',
            backgroundAttachment: 'local',
            overflowAnchor: 'none',
            overscrollBehavior: 'contain',
            backgroundImage: 'radial-gradient(#8884 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
        >
          <div
            style={{
              width: 'max-content',
              padding: 'calc(50cqh + 1024px) calc(50cqw + 1024px)',
            }}
          >
            <div
              ref={content}
              style={{
                position: 'relative',
                width: 'max-content',
                padding: '32px 56px',
                zoom: zoom + '%',
              }}
            >
              <Connections
                line={line}
                layout={layout}
                root={root}
                foldVersion={foldVersion}
                zoom={zoom}
                input={draft !== null}
              />
              {branch(root, [], '#64748b')}
            </div>
          </div>
        </div>
      </div>
      {(error || readError) && (
        <div
          role="alert"
          style={{
            padding: 8,
            overflowWrap: 'anywhere',
            maxHeight: 110,
            overflow: 'auto',
          }}
        >
          <MapError message={error || readError} />
          {error && editable && (
            <Button onClick={() => fail('')}>{t('Retry save')}</Button>
          )}
        </div>
      )}
      <footer
        style={{
          display: 'block',
          padding: '6px 12px',
          fontSize: 12,
          borderTop: '1px solid hsl(var(--border))',
          color: 'hsl(var(--muted-foreground))',
        }}
      >
        <StatusBar>
          <Button
            size="xs"
            title={item.path}
            aria-label={t('Copy relative path') + ' ' + item.path}
            style={{
              minWidth: 0,
              flex: 1,
              justifyContent: 'flex-start',
              fontWeight: 400,
            }}
            onClick={async (event) => {
              const label = event.currentTarget.querySelector('span')
              try {
                await copyText(item.path)
                studio.notice(t('Path copied'), 'success')
              } catch {
                if (!label?.isConnected) return
                const selection = window.getSelection()
                selection?.selectAllChildren(label)
                studio.notice(
                  selection?.toString() === item.path
                    ? t(
                        'Path selected. Press ⌘C or Ctrl+C to copy.',
                      )
                    : t('Copy failed. Check clipboard permissions.'),
                  'warning',
                )
              }
            }}
          >
            <span className="truncate" style={{ userSelect: 'text' }}>
              {item.path}
            </span>
          </Button>
          <Slot name="file.status" {...context} />
          <span>
            {readonly
              ? t('Read only')
              : reading
                ? t('Refreshing…')
                : busy
                  ? t('Saving…')
                  : dirty
                    ? t('Unsaved')
                    : ''}
          </span>
          <span style={{ whiteSpace: 'nowrap' }}>
            {bytes < 1024 ? bytes + ' B' : (bytes / 1024).toFixed(1) + ' KB'}
          </span>
        </StatusBar>
      </footer>
    </section>
  )
}
function MapError({ message }: { message: string }) {
  const t = useLabels()
  return message === invalidMap || message === 'Error: ' + invalidMap
    ? t('Invalid mind map format')
    : message
}
async function readExternal(studio: API, item: Item, signal?: AbortSignal) {
  if (item.blocked || item.guarded || item.sourceBlob) throw Error(invalidMap)
  let data: string | Uint8Array
  let revision: string
  if (item.ext === '.xmind') {
    const file = await readStream(item.path, { signal })
    if (file.size > 32 * 1024 * 1024) {
      await file.stream.cancel()
      throw Error(invalidMap)
    }
    data = new Uint8Array(await new Response(file.stream).arrayBuffer())
    revision = file.revision
  } else {
    const file = await studio.api('read', { path: item.path }, signal)
    if (file.preview || typeof file.text !== 'string') throw Error(invalidMap)
    data = file.text
    revision = file.revision
  }
  return {
    root: decode(item.ext, data, item.name.slice(0, -item.ext.length)),
    revision,
    editableText: false,
    text: '',
    size: typeof data === 'string' ? new TextEncoder().encode(data).length : data.length,
  }
}

async function loadMap(studio: API, item: Item, signal?: AbortSignal) {
  if (!item.dir) return readExternal(studio, item, signal)
  const file = await projectFiles(studio, item.path).read(entry, signal)
  return { ...file, size: undefined, root: parse(file.text) }
}
export default function Project({ item }: { item: Item }) {
  const studio = useStudio()
  const t = useLabels()
  const [attempt, retry] = useState(0)
  const { data, error } = useData(
    async (signal) => {
      const timeout = AbortSignal.timeout(20000)
      try {
        return {
          ...(await loadMap(studio, item, AbortSignal.any([signal, timeout]))),
          path: item.path,
        }
      } catch (e) {
        if (timeout.aborted) throw Error(t('Read timed out'))
        throw e
      }
    },
    [item.path, attempt],
  )
  if (error)
    return (
      <div role="alert">
        <MapError message={error} />
        <Button onClick={() => retry((n) => n + 1)}>{t('Retry')}</Button>
      </div>
    )
  return data?.path === item.path ? (
    <Editor key={item.path} item={item} initial={data} />
  ) : (
    <LoadingState>{t('Reading…')}</LoadingState>
  )
}
