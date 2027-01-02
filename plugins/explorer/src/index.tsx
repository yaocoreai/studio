import {ResourceProperties, menuGroups, resourceCopyActions} from "@studio/ui"
import { compareEntries, directoryGroups, entryType as type } from './directory-order'
import { HostedTree } from './hosted-tree'
import { BasicFile } from './basic-file'
import { TabStage, eligible as eligibleFile } from './tab-stage'
import { InlineMessage, ResourceLinks, SidebarBackdrop, pickFiles, downloadFile } from '@studio/ui'
import { QuickOpen } from './quick-open'
import { useKeybinding } from '@studio/sdk/react'
import { CreateResource, creatorKey } from './create'
import { Picker, Browser } from './picker'
import { usePublicAction, useExtensionActions } from '@studio/sdk/react'
import { ProjectCard, projectInfo } from './project-card'
import { Recent, Favorites } from './widgets'
import Preferences from './preferences'
import {
  ViewRetention,
  resolveViewer,
  ResourceView,
  copyText, resourceAddress,
  readStream,
  writeStream,
} from '@studio/sdk/react'
import { currentText, watchFiles } from '@studio/sdk/react'
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import {
  definePlugin,
  Slot,
  useStudio,
  useCommand,
  useData,
  fileSystem,
  resourceCommands,
  baseName,
  parent,
  pathJoin,
  resourceKind,
  type Item as ResourceItem,
} from '@studio/sdk/react'
import {
  ActionTooltip,
  Button,
  IconButton,
  MoreMenu,
  Modal,
  GlobalPrompt,
  FileTree, useTreeSelection,
  WindowedItems,
  FileIcon,
  Splitter,
  EmptyState,
  ErrorState,
  LoadingState,
  Toolbar,
  Tabs,
  useLabels,
  type Action,
} from '@studio/ui'
import { GlyphChevronLeft as ChevronLeft, GlyphFolderOpen as FolderOpen, GlyphPlus as Plus, GlyphPanelLeftClose as PanelLeftClose, GlyphPanelLeftOpen as PanelLeftOpen, GlyphChevronRight as ChevronRight, GlyphLayoutGrid as LayoutGrid, GlyphRows3 as Rows3, GlyphArrowUpRight as ArrowUpRight, GlyphArrowUp as ArrowUp, GlyphFileText as FileText, GlyphX as X, GlyphCheck as Check, GlyphHardDrive as HardDrive, GlyphPanelTop as PanelTop, GlyphShapes as Shapes, GlyphFileBox as FileBox, GlyphBox as Box, GlyphFiles as Files, GlyphArrowDownAZ as ArrowDownAZ } from '@studio/ui'
type Item = ResourceItem & { browseFolder?: boolean }
const root: Item = { name: "Explorer", dir: true, path: '', ext: '' }
type Prompt = {
  mode: 'directory' | 'rename' | 'move' | 'copy' | 'delete' | 'compress'
  dir: string
  item?: Item
}
const labels = { tabs: 'Tab mode', difference: 'Difference mode', canvas: 'Canvas mode' }
type Mode = keyof typeof labels
type Desk = {
  selection: ReturnType<typeof useTreeSelection>
  chooseProject: (i: Item, id: string | null) => Promise<void>
  mode: Mode
  modes: Mode[]
  canEnter: (mode: Mode) => boolean
  switchMode: (next: Mode) => void
  tabs: Item[]
  active: Item
  selectedPath: string | null
  tree: Map<string, Item[] | null>
  visible: (item: Item) => boolean
  opened: string[]
  select: (i: Item, source?: 'tab') => void
  isDirty: (tab: Item) => boolean
  close: (p: string) => void
  toggle: (i: Item) => void
  actions: (i: Item, inTree?: boolean) => Action[]
  upload: (files: File[], folder: string) => Promise<void>
  folder: string
  side: boolean
  show: (v: boolean) => void
  refresh: () => void
  epoch: number
}
const ExplorerContext = createContext<Desk>(null!)
const useDesk = () => useContext(ExplorerContext)
const directory = (i: Item) => i.dir && (!i.project || i.browseFolder === true)
function Pane({
  item,
  active,
  dirty,
  visible,
}: {
  item: Item
  active: boolean
  dirty: boolean
  visible: boolean
}) {
  // Pane is keyed by the open tab. Restored, unvisited tabs stay lazy.
  const shown = active || visible
  const eligible = !item.guarded && !item.blocked && !item.sourceBlob
  const [visited, visit] = useState(shown)
  const [allowed, retain] = useState(true)
  useEffect(() => {
    if (shown) visit(true)
    else if (!eligible || !allowed) visit(false)
  }, [shown, eligible, allowed])
  useEffect(() => {
    if (!visited || shown || dirty || item.dir) return
    // Discard a changed background preview even if its plugin has no watcher.
    return watchFiles(events => {
      if (events.some(e => e.type === 'reset' || e.path === item.path || item.path.startsWith(e.path + '/')))
        visit(false)
    })
  }, [visited, shown, dirty, item.path, item.dir])
  return (
    <div
      className="pane"
      data-inline-toolbar={item.toolbarInsets ? true : undefined}
      hidden={!active && !visible}
    >
      {(shown || dirty || (visited && eligible && allowed)) && (
        <ViewRetention.Provider value={eligible ? retain : null}>
          <Slot name="explorer.content" item={item} first />
        </ViewRetention.Provider>
      )}
    </div>
  )
}

function ResourceGuide({item}:{item:Item}) {
  const s=useStudio()
  const t=useLabels()
  const id=resourceAddress(item,s.root)?.uri.split('/')[2]
  const [open,toggle]=useState(false)
  const {data,error}=useData<string>(signal=>open ? s.api('skillText',{id},signal) : Promise.resolve(''),[id,open,s.revision])
  if (!id || !s.plugins.some(p=>p.id===id && p.active && p.hasGuide)) return null
  return <>
    <Button variant="outline" aria-expanded={open} onClick={()=>toggle(!open)}>{t('AI guide')}</Button>
    {open && <pre className="overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3">{error || data}</pre>}
  </>
}

import { useTrustedText } from '@studio/sdk/react'
function useWorkbenchSettings() {
  const actions = useExtensionActions()
  const { notice } = useStudio()
  if (!actions.list().some(row => row.active && row.id === 'layout.open-settings')) return undefined
  return async (fileRule?: string) => {
    try {
      if (await actions.run('layout.open-settings', fileRule ? { fileRule } : {})) return
    } catch {}
    notice('Unavailable', 'error')
  }
}
function Explorer() {
  const openSettings = useWorkbenchSettings()
  const trusted = useTrustedText()
  const [properties, inspect] = useState<Item>()
  const s = useStudio()
  const [tree, load] = useState<Desk['tree']>(() => new Map()),
    [epoch, refreshNow] = useState(0)
  const [side, show] = useState(() => innerWidth > 720 && s.state.sidebar !== false)
  const t = useLabels()
  const [reveal, locate] = useState(0)
  const savedTabs: Item[] = Array.isArray(s.state.tabs) ? s.state.tabs : s.initialResource ? [s.initialResource] : []
  const [requested, requestMode] = useState<Mode>(() => s.state.explorerMode ?? 'tabs')
  function switchMode(next: Mode) {
    requestMode(next)
    if (next !== requested) s.set('explorerMode', next)
  }
  const modes: Mode[] = ['tabs']
  if (s.registry.get('explorer.difference').some((row) => row.view)) modes.push('difference')
  modes.push('canvas')
  const candidates = savedTabs.filter(eligibleFile)
  function canEnter(view: Mode) {
    if (view === 'canvas') return candidates.length >= 1
    if (view === 'difference') return candidates.length >= 2
    return true
  }
  const mode = modes.includes(requested) && canEnter(requested) ? requested : 'tabs'
  const remaining = requested === 'difference' && candidates.length === 1 ? candidates[0].path : undefined
  useEffect(() => {
    if (remaining && remaining !== s.state.active) s.set('active', remaining)
    if (mode !== requested) switchMode('tabs')
  }, [mode, requested, remaining])
  const customCanvas =
    mode === 'canvas' && s.registry.get('explorer.canvas').some((row) => row.view)
  // Retain permission metadata for open tabs even when their names are hidden.
  const rules = s.config.fileRules
  const visible = React.useMemo(() => {
    const hidden = (text: unknown) => new Set(
      typeof text === 'string' ? text.toLowerCase().split(/[,，]/).map(name => name.trim()) : [],
    )
    const directories = hidden(rules?.hiddenDirectories)
    const files = hidden(rules?.hiddenFiles)
    return (item: Item) => !(item.dir ? directories : files).has(item.name.toLowerCase())
  }, [rules?.hiddenDirectories, rules?.hiddenFiles])
  const [peek, setPeek] = useState<string>()
  const previewItems = peek
    ? (tree.get(parent(peek)) ?? []).filter(
        (i) => visible(i) && !i.dir && !i.blocked && !i.guarded && !i.sourceBlob,
      )
    : []
  const index = previewItems.findIndex((i) => i.path === peek)
  const preview = previewItems[index]
  const [width, resize] = useState(s.state.width || 260)
  const [creating, create] = useState<{ dir: string; type: string; target?: Item } | null>(null)
  function newFile(dir: string, project = false, target?: Item) {
    target ??= folderItem(desk, dir)
    if (s.readonly || creating || target.readOnly || target.blocked) return false
    create({ dir, type: project ? 'project' : 'plain', target })
    return true
  }
  const creators = React.useMemo(
    () =>
      s.registry.items
        .filter((r) => r.slot === 'resource.types' && r.create)
        .flatMap((row) =>
          row.match.extensions.map((ext: string) => {
            const result = s.registry.resolve(
              row.slot,
              { item: { dir: row.match.dir, ext } },
              s.config.slotAssociations,
            )
            const preferred = result.current?.owner === row.owner && result.current?.id === row.id
            return { ...row, ext, preferred, showDefault: preferred && result.choices.length > 1 }
          }),
        )
        .sort(
          (a, b) =>
            a.ext.localeCompare(b.ext) ||
            Number(a.match.dir) - Number(b.match.dir) ||
            Number(b.preferred) - Number(a.preferred),
        ),
    [s.registry, s.revision, s.config.slotAssociations],
  )
  const [prompt, ask] = useState<Prompt | null>(null),
    [error, fail] = useState<string | { detail: string; group: string; field: string }>(''),
    [busy, wait] = useState(false)
  async function chooseProject(i: Item, projectType: string | null) {
    if (isDirty(i.path)) return s.notice("Save changes first", 'warning')
    try {
      const next = await s.api('chooseProject', { path: i.path, projectType })
      focus({ ...next, viewer: undefined, viewerOwner: undefined, browseFolder: false })
      refresh()
    } catch (e) {
      s.notice((e as Error).message, 'warning')
    }
  }
  const detect = useCallback(
    (i: Item) => ({
      ...i,
      project: resourceKind(s, i) === 'project',
    }),
    [s.registry],
  )
  // Index only the listings used for tab lookup. Replacing a listing invalidates its index.
  const tabEntries = useRef(new WeakMap<Item[], Map<string, Item>>())
  function findTab(item: Item) {
    const entries = tree.get(parent(item.path))
    if (!entries) return
    if (entries.length < 256 || savedTabs.length < 4)
      return entries.find(entry => entry.path === item.path)
    let index = tabEntries.current.get(entries)
    if (!index) {
      index = new Map(entries.map(entry => [entry.path, entry]))
      tabEntries.current.set(entries, index)
    }
    return index.get(item.path)
  }
  // A restored tab or favorite can outlive the permissions of its old session.
  // Closed branches have no listing until activated. Never inherit a folder lock
  // from a previous explorer just because it contained its own .studio.
  function restore(item: Item) {
    const current = findTab(item)
    if (current) {
      if (item.dir !== current.dir || item.projectType !== current.projectType)
        return detect(current)
      return detect({
        ...item,
        projectPreference: undefined,
        projectCandidates: undefined,
        projectReason: undefined,
        ...current,
        guarded: current.guarded,
      })
    }
    if (!item.dir || !item.path) return detect(item)
    const managed = item.path.split('/')[0] === '.studio'
    return detect({
      ...item,
      presentation: undefined,
      projectState: 'unavailable',
      projectType: undefined,
      projectCandidates: undefined,
      projectPreference: undefined,
      projectReason: undefined,
      readOnly: !!(s.readonly || managed || item.blocked || item.guarded),
    })
  }
  // Keep a renderable root tab even when the saved tab list is explicitly empty.
  const tabs = savedTabs.length ? savedTabs.map(restore) : [root]
  const active = tabs.find((i) => i.path === (remaining ?? s.state.active)) ?? tabs[tabs.length - 1]
  // Keep paths only, never copy content into shared or persisted state.
  const activePath = useRef(active.path)
  activePath.current = active.path
  function browsingFolder(item: Item) {
    if (!item.dir) return false
    if (directory(item)) return true
    const viewer = resolveViewer(s, item).current
    return viewer?.intents?.includes('browse') === true
  }
  const folder = browsingFolder(active) ? active.path : parent(active.path)
  const opened: string[] = s.state.expanded || []
  const requestedRefresh = useRef(new Set<string>())
  const branches = JSON.stringify([
    ...new Set([
      '',
      ...opened,
      folder,
      parent(active.path),
      ...tabs.filter((i) => i.dir && isDirty(i.path)).map((i) => parent(i.path)),
    ]),
  ])
  const updateTree = useRef<(paths: string[], folder: string) => void>(() => {})
  const requestBranch = useRef<(path: string) => void>(() => {})
  const ruleKey = JSON.stringify([rules?.directories, rules?.files])
  useEffect(() => {
    const controller = new AbortController()
    const pending = new Set<string>()
    const running = new Set<string>()
    let visible = new Set<string>()
    let foreground = ''
    let timer: ReturnType<typeof setTimeout> | undefined

    function pump() {
      if (controller.signal.aborted || document.hidden) return
      const candidates = [foreground, ...pending]
      for (const path of candidates) {
        if (running.size >= 3) break
        if (!pending.has(path) || running.has(path)) continue
        pending.delete(path)
        running.add(path)
        void fetchBranch(path)
      }
    }
    async function fetchBranch(path: string) {
      let rows: Item[] | null = null
      try {
        const items: Item[] = await s.api('list', { path }, controller.signal)
        rows = items.map(detect)
      } catch {
        // A denied or missing branch must replace its previous listing.
      }
      running.delete(path)
      if (controller.signal.aborted) return
      if (!pending.has(path)) {
        if (visible.has(path)) {
          const publish = () => load(old => new Map(old).set(path, rows))
          if (path === activePath.current || !rows) publish()
          else React.startTransition(publish)
        }
        if (requestedRefresh.current.delete(path)) {
          if (rows) s.notice("Refresh successful", 'success')
          else s.notice("Refresh failed", 'error')
        }
      }
      pump()
    }
    updateTree.current = (paths, folder) => {
      foreground = folder
      const next = new Set(paths)
      for (const path of next) if (!visible.has(path)) pending.add(path)
      for (const path of pending)
        if (!next.has(path) && !requestedRefresh.current.has(path)) pending.delete(path)
      visible = next
      load(old => [...old.keys()].some(path => !next.has(path))
        ? new Map([...old].filter(([path]) => next.has(path))) : old)
      for (const path of requestedRefresh.current) pending.add(path)
      pump()
    }
    requestBranch.current = path => {
      pending.add(path)
      pump()
    }
    const unwatch = watchFiles((events) => {
      for (const e of events) {
        const dir = parent(e.path)
        for (const path of visible) {
          if (e.type === 'reset' || path === dir || path === parent(dir) ||
              path === e.path || path.startsWith(e.path + '/')) pending.add(path)
        }
      }
      if (!timer) timer = setTimeout(() => { timer = undefined; pump() }, 40)
    })
    function resume() {
      if (document.hidden) return
      for (const path of visible) pending.add(path)
      pump()
    }
    document.addEventListener('visibilitychange', resume)
    return () => {
      controller.abort()
      clearTimeout(timer)
      unwatch()
      document.removeEventListener('visibilitychange', resume)
    }
  }, [epoch, detect, ruleKey, s.revision])
  useEffect(() => {
    updateTree.current(JSON.parse(branches), folder)
  }, [branches, folder, epoch, detect, ruleKey, s.revision])
  const [destination, navigate] = useState<{ path: string; fragment?: string; navigationId: string; linkedFile?: Item }>()
  const linkSequence = useRef(0)
  function focus({ fragment, navigationId, linkedFile, toolbarInsets, ...i }: Item, source?: 'tab') {
    linkSequence.current++
    // Activating an existing tab does not request a change of viewer.
    const changeViewer = source !== 'tab' && ('viewer' in i || 'view' in i)
    if (i.blocked) {
      s.notice("Protected or external link, name only", 'warning')
      return
    }
    if (changeViewer && isDirty(i.path)) {
      s.notice("Save changes first", 'warning')
      return
    }
    if (mode === 'canvas' && i.path === active.path) locate(v => v + 1)
    if (i.dir || i.guarded || i.sourceBlob || fragment || (mode !== 'canvas' && changeViewer))
      switchMode('tabs')
    navigate(linkedFile || (typeof fragment === 'string' && fragment.length <= 512)
      ? { path: i.path, fragment, linkedFile, navigationId: crypto.randomUUID() }
      : undefined)
    if (!tabs.some((t) => t.path === i.path)) s.set('tabs', [...tabs, i])
    else if (changeViewer)
      s.set(
        'tabs',
        tabs.map((t) => (t.path === i.path ? i : t)),
      )
    s.set('active', i.path)
    if (i.path) {
      const recent: Item[] = s.state.recent || []
      const { viewer, viewerOwner, browseFolder, ...resource } = i
      s.set('recent', [resource, ...recent.filter((r) => r.path !== i.path)].slice(0, 12))
    }
    if (i.path && !i.path.startsWith('studio://')) {
      const expanded = new Set(opened)
      const parts = i.path.split('/')
      const count = i.dir && !i.project ? parts.length : parts.length - 1
      for (let n = 1; n <= count; n++) expanded.add(parts.slice(0, n).join('/'))
      if (expanded.size !== opened.length) s.set('expanded', [...expanded])
    }
    if (innerWidth <= 720) show(false)
  }
  useEffect(() => {
    if (s.state.openRequest) {
      const request = s.state.openRequest
      focus({ ...restore(request), fragment: request.fragment })
      s.set('openRequest', null)
    }
  }, [s.state.openRequest])
  function isDirty(path: string) {
    return Object.keys(s.state).some(
      (k) => s.state[k] && (k === 'dirty:' + path || k.startsWith('dirty:' + path + '/')),
    )
  }
  // Keep recursive checks for destructive operations, but a folder tab owns no child drafts.
  function tabDrafts(tab: Item) {
    const key = 'dirty:' + tab.path
    if (!tab.dir || browsingFolder(tab)) return s.state[key] ? [key] : []
    return Object.keys(s.state).filter(
      (k) => s.state[k] && (k === key || k.startsWith(key + '/')),
    )
  }
  const [discard, confirmClose] = useState<string | null>(null)
  function keepRemainingTabs(next: Item[]) {
    if (!next.length || next.every((tab) => !tab.path)) switchMode('tabs')
    s.set('tabs', next.length ? next : [root])
    if (!next.some((tab) => tab.path === active.path)) s.set('active', next.at(-1)?.path || '')
  }
  function close(path: string, confirmed = false) {
    const tab = tabs.find((item) => item.path === path)
    const owned = tab ? tabDrafts(tab) : []
    if (owned.length && !confirmed) {
      confirmClose(path)
      return
    }
    confirmClose(null)
    for (const key of owned) s.set(key, false)
    keepRemainingTabs(tabs.filter((t) => t.path !== path))
  }
  function toggle(i: Item) {
    s.set(
      'expanded',
      opened.includes(i.path) ? opened.filter((p) => p !== i.path) : [...opened, i.path],
    )
  }
  function refreshFolder(path: string) {
    requestedRefresh.current.add(path)
    requestBranch.current(path)
  }
  function refresh() {
    refreshNow((n) => n + 1)
  }
  const [clipboard, copy] = useState<{ item: Item; move: boolean } | null>(null)
  type Batch = { mode: 'delete' | 'move' | 'copy'; items: Item[]; dir?: string }
  const [batchRequest, request] = useState<Batch>()
  const batchLock = useRef<AbortController | null>(null)
  const [batchClipboard, stage] = useState<Batch>()
  const selection = useTreeSelection(
    '',
    s.readonly
      ? undefined
      : async (paths, target, copyOnly) => {
          try {
            const items = await resolvePaths(paths)
            prepare(items, copyOnly || items.some((i) => i.readOnly) ? 'copy' : 'move', target)
          } catch (e) {
            s.notice((e as Error).message, 'error')
          }
        },
  )
  async function resolvePaths(paths: string[], signal?: AbortSignal) {
    const result: Item[] = []
    for (const dir of new Set(paths.map(parent))) {
      const listing: Item[] = await s.api('list', { path: dir, metadata: true }, signal)
      const rows = new Map(listing.map((i) => [i.path, i]))
      for (const path of paths.filter((p) => parent(p) === dir)) {
        const i = rows.get(path)
        if (!i || !selection.eligible(i)) throw Error(t('Operation failed'))
        result.push(i)
      }
    }
    return result
  }
  function prepare(entries: Item[], mode: Batch['mode'], dir?: string) {
    if (batchLock.current || busy || batchRequest || prompt || s.readonly || !entries.length)
      return false
    const unique = new Map(entries.map((i) => [i.path, i]))
    const items = [...unique.values()].filter((i) => {
      for (let p = parent(i.path); p && p !== parent(p); p = parent(p))
        if (unique.get(p)?.dir) return false
      return true
    })
    if (
      items.some(
        (i) =>
          !selection.eligible(i) ||
          i.path.split('/')[0] === '.studio' ||
          (mode !== 'copy' && i.readOnly) ||
          (dir !== undefined && (dir === i.path || dir.startsWith(i.path + '/'))),
      )
    ) {
      s.notice(t('Invalid or existing destination'), 'warning')
      return false
    }
    const controller = new AbortController()
    batchLock.current = controller
    // Capture file metadata before showing the confirmation, including on pasted paths.
    resolvePaths(
      items.map((i) => i.path),
      controller.signal,
    )
      .then((snapshot) => {
        if (controller.signal.aborted) return
        const original = new Map(items.map((i) => [i.path, i]))
        if (snapshot.some((i) => original.get(i.path)?.dir !== i.dir))
          throw Error(t('Operation failed'))
        request({ items: snapshot, mode, dir })
      })
      .catch((e) => {
        if (controller.signal.aborted) return
        finishBatch(false)
        s.notice(e.message, 'error')
      })
    return true
  }
  const pendingBatch = useRef<((ok: boolean) => void) | null>(null)
  function finishBatch(ok: boolean) {
    batchLock.current?.abort()
    batchLock.current = null
    pendingBatch.current?.(ok)
    pendingBatch.current = null
    request(undefined)
  }
  useEffect(
    () => () => {
      batchLock.current?.abort()
      pendingBatch.current?.(false)
    },
    [],
  )
  usePublicAction(
    'explorer.request-file-operation',
    ({ items, operation, target }, _caller, signal) => {
      if (!items || !['delete', 'move', 'copy'].includes(operation)) return false
      if (signal.aborted || pendingBatch.current || !prepare(items, operation, target)) return false
      return new Promise<boolean>((resolve) => {
        const abort = () => finishBatch(false)
        signal.addEventListener('abort', abort, { once: true })
        pendingBatch.current = (ok) => {
          signal.removeEventListener('abort', abort)
          resolve(ok)
        }
      })
    },
  )
  async function applyBatch({ items, mode, dir = '' }: Batch) {
    if (busy || s.readonly || !batchLock.current) return
    const signal = batchLock.current.signal
    wait(true)
    const done = new Map<string, string>()
    try {
      const sources = await resolvePaths(
        items.map((i) => i.path),
        batchLock.current?.signal,
      )
      const original = new Map(items.map((i) => [i.path, i]))
      const names = new Set(
        mode === 'delete' ? [] : (await fileSystem(s).list(dir)).map((i) => i.name),
      )
      for (const i of sources) {
        if (isDirty(i.path)) throw Error(t('Save changes first'))
        if (
          mode !== 'delete' &&
          (names.has(i.name) || dir === i.path || dir.startsWith(i.path + '/'))
        )
          throw Error(i.name + ' · ' + t('Invalid or existing destination'))
        if (mode !== 'delete') names.add(i.name)
        const before = original.get(i.path)
        if (
          !before ||
          i.dir !== before.dir ||
          i.created !== before.created ||
          i.modified !== before.modified ||
          i.size !== before.size ||
          (mode !== 'copy' && i.readOnly)
        )
          throw Error(i.path + ' · ' + t('Operation failed'))
      }
      for (const i of sources) {
        signal.throwIfAborted()
        const target = pathJoin(dir, i.name)
        if (mode === 'delete') await s.api('remove', { path: i.path, directory: !!i.dir })
        else await fileSystem(s).transfer(i.path, target, mode === 'move')
        done.set(i.path, target)
      }
    } catch (e) {
      s.notice(done.size + '/' + items.length + ' · ' + (e as Error).message, 'error')
    } finally {
      if (done.size && mode !== 'copy') {
        function update(path: string) {
          for (const [from, to] of done)
            if (path === from || path.startsWith(from + '/'))
              return mode === 'delete' ? null : to + path.slice(from.length)
          return path
        }
        const remap = (entries: Item[]) =>
          entries.flatMap((i) => {
            const path = update(i.path)
            return path === null ? [] : [{ ...i, path }]
          })
        if (mode === 'delete') keepRemainingTabs(remap(tabs))
        else {
          s.set('tabs', remap(tabs))
          s.set('active', update(active.path))
        }
        for (const key of ['recent', 'favorites']) s.set(key, remap(s.state[key] || []))
        s.set(
          'expanded',
          opened.map(update).filter((p) => p !== null),
        )
        stage(undefined)
        copy(null)
      }
      selection.clear()
      refresh()
      finishBatch(done.size === items.length)
      wait(false)
    }
  }
  function stageBatch(items: Item[], move: boolean) {
    copy(null)
    stage({ items, mode: move ? 'move' : 'copy' })
  }
  async function upload(files: File[], folder: string) {
    if (s.readonly || !files.length) return
    let done = 0
    try {
      for (const file of files) {
        const parts = (file.webkitRelativePath || file.name).split('/')
        const name = parts.pop()!
        let dir = folder
        for (const part of parts) {
          const listing: Item[] = await s.api('list', { path: dir })
          dir = pathJoin(dir, part)
          const found = listing.find((f) => f.path === dir)
          if (!found) await s.api('save', { path: dir, text: '', directory: true })
          else if (!found.dir || found.readOnly) throw Error("Folder is not writable")
        }
        await writeStream(pathJoin(dir, name), file)
        done++
      }
      s.notice("Imported " + done + " files", 'success')
    } catch (e: any) {
      s.notice("Imported " + done + " files. Import stopped · " + e.message, 'error')
    } finally {
      refresh()
    }
  }
  function pick(directory: boolean, target = folder) {
    pickFiles(directory, files => upload(files, target))
  }
  async function download(i: Item) {
    try {
      const response = new Response((await readStream(i.path, { guarded: i.guarded })).stream)
      downloadFile(await response.blob(), i.name)
    } catch (e: any) {
      s.notice(e.message, 'error')
    }
  }
  function paste(dir: string) {
    if (batchClipboard) return prepare(batchClipboard.items,batchClipboard.mode,dir)
    if (clipboard)
      ask({
        mode: clipboard.move ? 'move' : 'copy',
        dir,
        item: clipboard.item,
      })
  }
  const projectTypes = (item: Item) =>
    s.registry.get('project.templates', { item }).filter((row) => row.suffix)
  const options = creating
    ? [
        ...creators,
        ...projectTypes(creating.target ?? root)
          .filter(
            (p) =>
              !creators.some(
                (r) => r.owner === p.owner && r.id === p.id && r.match.dir && r.ext === p.suffix,
              ),
          )
          .map((p) => ({ ...p, ext: p.suffix, match: { dir: true }, showDefault: false })),
      ]
    : []
  function actions(i: Item, inTree = false) {
    const picked = selection.selected
    const managed = i.path.split('/')[0] === '.studio'
    const target = managed ? { ...i, readOnly: true } : i
    const list: Action[] = []
    const destructive: Action[] = []
    const contributed: Action[] = resourceCommands(
      s,
      target,
      type(i),
      {
        canArchive: !managed && !i.blocked && (!i.readOnly || s.readonly),
        hasTemplates: directory(i) && projectTypes(i).length > 0,
      },
      i.project
        ? async (field) => {
            const data = await projectInfo(s, i)
            return data?.[field]
          }
        : undefined,
    )
    if (directory(i) && !i.blocked)
      list.unshift({ title: "Refresh folder", run: () => refreshFolder(i.path) })
    if (directory(i) && !managed && !i.blocked) {
      if ((clipboard || batchClipboard) && !i.readOnly && !s.readonly)
        list.push({ title: "Paste here", run: () => paste(i.path) })
    }
    const opening: Action[] = [{ title: "Open", run: () => focus(i), disabled: i.blocked }]
    if (!i.blocked && !i.guarded && !i.sourceBlob && !directory(i)) {
      const {choices,label} = resolveViewer(s,i)
      if (choices.length > 1) opening.push({title:'Open with',run(){},children:choices.map(row=>({
        title:label(row),run:()=>focus({...i,viewer:row.id,viewerOwner:row.owner})
      }))})
    }
    if (directory(i) && !target.readOnly && !i.blocked && !s.readonly && projectTypes(i).length)
      list.unshift({title:'New project',run:()=>newFile(i.path,true,i)})
    const batch = inTree && picked.size > 1 && picked.has(i.path)
      ? [...picked.values()].flatMap(entry => resourceAddress(entry, s.root)?.uri ?? [])
      : undefined
    const copyActions = resourceCopyActions(i,s.root,value=>copyText(value).then(
      ()=>s.notice(t('Copied'),'success'),e=>s.notice(e.message,'error')),batch)
    if (batch) {
      const items = [...picked.values()]
      const files = items.filter(eligibleFile)
      const disabled =
        s.readonly || items.some((row) => row.readOnly || row.path.split('/')[0] === '.studio')
      const open = async (canvas: boolean) => {
        const rows = canvas ? files : items
        if (rows.some((row) => isDirty(row.path)))
          return s.notice(t('Save changes first'), 'warning')
        if (receipt.current || !rows.length) return
        selection.clear()
        // Canvas mode requires at least one tab in the acknowledged host state.
        if (!canvas) switchMode('tabs')
        const answers = await s.run('explorer.openBatch', rows)
        if (canvas && Array.isArray(answers)) switchMode('canvas')
      }
      return menuGroups(
        [
          { title: t('Selected') + ' · ' + items.length, disabled: true, run() {} },
          { title: 'Open', run: () => open(false) },
          { title: 'Add to canvas', disabled: !files.length, run: () => open(true) },
        ],
        [
          { title: 'Cut', disabled, run: () => stageBatch(items, true) },
          { title: 'Copy', disabled: s.readonly, run: () => stageBatch(items, false) },
          {
            title: 'Copy relative path',
            run: () =>
              copyText(items.map((i) => i.path).join('\n')).catch((e) =>
                s.notice(e.message, 'error'),
              ),
          },
          ...copyActions,
        ],
        [
          { title: 'Move to', disabled, run: () => prepare(items, 'move') },
          { title: 'Copy to', disabled: s.readonly, run: () => prepare(items, 'copy') },
          {
            title: 'Favorites',
            disabled: s.readonly,
            run: () =>
              s.set('favorites', [
                ...items,
                ...(s.state.favorites || []).filter((f: Item) => !picked.has(f.path)),
              ]),
          },
        ],
        [{ title: 'Delete', disabled, run: () => prepare(items, 'delete') }],
      )
    }
    if (i.path && !i.blocked && !i.guarded) {
      if (i.project && i.dir && !i.sourceBlob)
        opening.push({
          title: currentText("Open as folder"),
          run: () => focus({ ...i, viewer: undefined, viewerOwner: undefined, browseFolder: true }),
        })
      if (i.projectPreference && !s.readonly)
        list.push({
          title: currentText("Reset project type"),
          run: () => {
            void chooseProject(i, null)
          },
        })
    }
    if (!i.blocked) {
      const favorites: Item[] = s.state.favorites || []
      const saved = favorites.some((f) => f.path === i.path)
      list.push({
        title: saved ? "Remove favorite" : "Favorites",
        run: () => toggleFavorite(i),
      })
    }
    if (!target.readOnly && !s.readonly && i.path)
      list.push({
        title: "Rename",
        run: () => ask({ mode: 'rename', dir: parent(i.path), item: i }),
      })
    if (!i.blocked && !i.dir && (!i.guarded || i.exportable))
      list.push({ title: "Download", run: () => download(i) })
    if (!target.readOnly && !s.readonly) {
      if (i.path)
        list.push(
          { title: "Copy", run: () => {stage(undefined); copy({ item: i, move: false })} },
          { title: "Cut", run: () => {stage(undefined); copy({ item: i, move: true })} },
        )
      if (i.path) destructive.push(
          {
            title: "Delete",
            run: () => ask({ mode: 'delete', item: i, dir: parent(i.path) }),
          },
        )
      if (i.project && (clipboard || batchClipboard)) list.push({ title: "Paste here", run: () => paste(i.path) })
    }
    return menuGroups(opening, copyActions, list, contributed,
      !i.blocked && !i.sourceBlob ? [{title:'Properties',run:()=>inspect(i)}] : [],
      destructive)
  }
  function toggleFavorite(i: Item) {
    const favorites: Item[] = s.state.favorites || []
    const saved = favorites.some((f) => f.path === i.path)
    s.set('favorites', saved ? favorites.filter((f) => f.path !== i.path) : [i, ...favorites])
  }
  usePublicAction('explorer.open-with', ({ item, owner, id }) => {
    if (!item || isDirty(item.path)) return false
    const i = detect(item)
    if (!resolveViewer(s, i).choices.some((r) => r.owner === owner && r.id === id)) return false
    focus({ ...i, viewer: id, viewerOwner: owner, intent:undefined, browseFolder: false })
  })
  usePublicAction('explorer.reveal-resource', ({ item }) => {
    if (!item) return false
    const dirs = new Set<string>(opened)
    let path = parent(item.path)
    while (path && path !== parent(path) && !path.startsWith('studio://')) {
      dirs.add(path)
      path = parent(path)
    }
    s.set('expanded', [...dirs])
    focus(detect(item))
    show(true)
  })
  usePublicAction('explorer.open-resources', ({ items,intent }) => {
    if(intent){
      if(!['open','browse','edit','preview','compare'].includes(intent))return false
      items=items?.map((i:Item)=>({...i,intent,browseFolder:intent==='browse'}))
      if(intent!=='open'&&items?.some((i:Item)=>!resolveViewer(s,detect(i)).choices.length))return false
    }
    if (receipt.current || !items?.length || items.some((i: Item) => isDirty(i.path))) return false
    return s.registry.run('explorer.openBatch', items)
  })
  usePublicAction('explorer.open-archive', ({ item }) => {
    if (!item?.dir || s.readonly || item.readOnly) return false
    ask({ mode: 'compress', dir: item.path, item })
  })
  usePublicAction('explorer.open-resource', ({ item }) => {
    if (!item) return false
    focus(detect(item))
  })
  usePublicAction('explorer.focus-tab', ({ path }) => {
    const item = tabs.find((i) => i.path === path)
    if (!item) return false
    focus(item)
  })
  usePublicAction('explorer.close-tab', ({ path }) => {
    if (!tabs.some((i) => i.path === path)) return false
    close(path)
  })
  usePublicAction('explorer.add-favorites', ({ items }) => {
    if (s.readonly || !items?.length) return false
    const paths = new Set(items.map((i: Item) => i.path))
    s.set('favorites', [
      ...items,
      ...(s.state.favorites || []).filter((i: Item) => !paths.has(i.path)),
    ])
  })
  usePublicAction('explorer.add-favorite', ({ item }) => {
    if (s.readonly || !item) return false
    if (!s.state.favorites?.some((f: Item) => f.path === item.path)) toggleFavorite(item)
  })
  usePublicAction('explorer.remove-favorite', ({ path }) => {
    if (s.readonly) return false
    const item = s.state.favorites?.find((f: Item) => f.path === path)
    if (item) toggleFavorite(item)
  })
  usePublicAction('explorer.refresh', () => refresh())
  usePublicAction('explorer.request-create', ({ type }) => {
    const row = creators.find((r) => r.owner + ':' + r.id === type)
    if (s.readonly || folderItem(desk, folder).readOnly || !row || creating) return false
    create({ dir: folder, type: creatorKey(row) })
    return true
  })
  usePublicAction('explorer.create-file', () => newFile(folder))
  usePublicAction(
    'explorer.create-folder',
    () => !s.readonly && !folderItem(desk, folder).readOnly && ask({ mode: 'directory', dir: folder }),
  )
  usePublicAction('explorer.create-project', () => newFile(folder, true, active))
  useKeybinding('explorer.newFile', () => newFile(folder, false, folderItem(desk, folder)))
  useKeybinding('explorer.refresh', () => refreshFolder(folder))
  useKeybinding(
    'explorer.newFolder',
    () =>
      !s.readonly && !folderItem(desk, folder).readOnly && ask({ mode: 'directory', dir: folder }),
  )
  useKeybinding('explorer.up', () => focus(folderItem(desk, parent(folder))))
  function treeAction(action: 'rename' | 'delete' | 'copy' | 'cut' | 'paste') {
    const path = document.activeElement?.getAttribute('data-tree-path')
    if (!path || s.readonly || path.split('/')[0] === '.studio') return
    const item = tree.get(parent(path))?.find((i) => i.path === path)
    if (!item || item.blocked || (item.readOnly && action !== 'copy')) return
    if (action === 'paste') return paste(directory(item) ? item.path : parent(item.path))
    const items = selection.targets(item)
    if (items.length > 1) {
      if (action === 'delete') return prepare(items, 'delete')
      if (action === 'cut' || action === 'copy') stageBatch(items, action === 'cut')
      return
    }
    stage(undefined)
    if (action === 'copy' || action === 'cut') return copy({ item, move: action === 'cut' })
    ask({ mode: action, item, dir: parent(path) })
  }
  useKeybinding('explorer.selectAll', selection.selectAll)
  useKeybinding('explorer.rename', () => treeAction('rename'))
  useKeybinding('explorer.delete', () => treeAction('delete'))
  useKeybinding('explorer.cut', () => treeAction('cut'))
  useKeybinding('explorer.copy', () => treeAction('copy'))
  useKeybinding('explorer.paste', () => treeAction('paste'))
  useCommand('explorer.favorite', toggleFavorite)
  useCommand('explorer.importFiles', (i?: Item) => pick(false, i?.path ?? folder))
  useCommand('explorer.importFolder', (i?: Item) => pick(true, i?.path ?? folder))
  useCommand('explorer.compress', (item: Item) => ask({ mode: 'compress', dir: item.path, item }))
  async function extract(item: Item, action: 'extract' | 'extractFolder') {
    try {
      await s.api('archive', { action, path: item.path })
      refresh()
      s.notice("Extraction complete", 'success')
    } catch (e: any) {
      s.notice(e.message, 'error')
    }
  }
  useCommand('explorer.extract', (item: Item) => extract(item, 'extract'))
  useCommand('explorer.extractFolder', (item: Item) => extract(item, 'extractFolder'))
  useCommand('explorer.paste', () => paste(folder))
  useCommand('explorer.refresh', () => refreshFolder(folder))
  useEffect(() => () => { linkSequence.current++ }, [])
  async function openTab(file: Item) {
    const current = ++linkSequence.current
    if (file.navigationId && !file.dir && !file.path.startsWith('/')) {
      try {
        for (let path = parent(file.path); path && path !== parent(path); path = parent(path)) {
          const name = path.split('/').at(-1)!
          const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')).toLowerCase() : ''
          const item = { path, name, ext, dir: true }
          if (!s.registry.get('project.types', { item }).some(row => row.linkFiles)) continue
          const siblings: Item[] = await s.api('list', { path: parent(path) })
          if (current !== linkSequence.current) return
          const project = siblings.find(entry => entry.path === path && entry.dir)
          if (!project || project.guarded || project.blocked) throw Error()
          if (s.registry.get('project.types', { item: project }).some(row =>
            row.linkFiles && row.owner + ':' + row.id === project.projectType)) {
            file = { ...detect(project), linkedFile: file }
            break
          }
        }
      } catch {
        if (current === linkSequence.current) s.notice('Cannot open project file', 'warning')
        return
      }
    }
    setPeek(undefined)
    switchMode('tabs')
    focus(file.dir ? detect(file) : file)
  }
  useCommand('explorer.open', openTab)
  // Confirm only after the host has returned the merged tab state to this view.
  const receipt = useRef<{ paths: string[]; confirm: () => void } | null>(null)
  useEffect(() => {
    const request = receipt.current
    if (
      request &&
      active.path === request.paths.at(-1) &&
      request.paths.every((path) => tabs.some((t) => t.path === path))
    ) {
      receipt.current = null
      request.confirm()
    }
  })
  useCommand('explorer.openBatch', (items: Item[]) => {
    const targets: Item[] = []
    const paths: string[] = []
    const expanded = new Set(opened)
    const next = [...tabs]
    const answers = items.map(detect).map((i) => {
      if (isDirty(i.path)) return 'conflict'
      targets.push(i)
      paths.push(i.path)
      const parts = i.path.startsWith('studio://') ? [] : i.path.split('/')
      if (!directory(i)) parts.pop()
      while (parts.length) {
        expanded.add(parts.join('/'))
        parts.pop()
      }
      const index=next.findIndex(t=>t.path===i.path)
      if(index>=0){if(i.intent)next[index]=i;return 'focused'}
      next.push(i)
      return 'opened'
    })
    if (!paths.length) return answers
    return new Promise((resolve) => {
      receipt.current = { paths, confirm: () => resolve(answers) }
      s.set('expanded', [...expanded])
      s.set(
        'recent',
        [
          ...targets.slice().reverse(),
          ...(s.state.recent || []).filter((i: Item) => !paths.includes(i.path)),
        ].slice(0, 12),
      )
      s.set('tabs', next)
      s.set('active', paths.at(-1))
      if (innerWidth <= 720) show(false)
    })
  })
  useCommand('explorer.encrypted', ({ previous, ref }) => {
    if (isDirty(previous)) {
      s.notice("Original path encrypted. Draft kept.", 'warning')
      return
    }
    if (previous === ref.path) {
      s.set('resourceRevision:' + previous, crypto.randomUUID())
      s.set(
        'tabs',
        tabs.map((t) => (t.path === previous ? ref : t)),
      )
    } else {
      s.set('tabs', [...tabs.filter((t) => t.path !== previous && t.path !== ref.path), ref])
      s.set('active', ref.path)
    }
    s.set('recent', [ref, ...(s.state.recent || []).filter((t: Item) => t.path !== previous)])
    s.set(
      'favorites',
      (s.state.favorites || []).map((t: Item) => (t.path === previous ? ref : t)),
    )
    refresh()
  })
  useCommand('explorer.newFile', (i?: Item) => newFile(i?.path ?? folder, false, i))
  useCommand('explorer.newFolder', (i?: Item) => {
    const target = i ?? folderItem(desk, folder)
    if (!s.readonly && !target.readOnly && !target.blocked)
      ask({ mode: 'directory', dir: target.path })
  })
  async function submit({ value }: { value: string; choice: string }) {
    if (!prompt || busy) return
    wait(true)
    try {
      if (prompt.mode === 'delete') {
        const item = prompt.item
        if (!item?.path || isDirty(item.path)) throw Error("Save changes first")
        const keep = (path: string) => path !== item.path && !path.startsWith(item.path + '/')
        await s.api('remove', { path: item.path, directory: !!item.dir })
        keepRemainingTabs(tabs.filter((t) => keep(t.path)))
        s.set('expanded', opened.filter(keep))
        for (const key of ['recent', 'favorites'])
          s.set(
            key,
            (s.state[key] || []).filter((i: Item) => keep(i.path)),
          )
        if (clipboard && !keep(clipboard.item.path)) copy(null)
        refresh()
        ask(null)
        fail('')
        return
      }
      const base = await s.api('execute', {
        id: 'explorer',
        command: 'name',
        payload: value,
      })
      if (prompt.mode === 'compress') {
        const name = /\.zip$/i.test(base) ? base : base + '.zip'
        await s.api('archive', { action: 'compress', path: prompt.dir, name })
        refresh()
        ask(null)
        fail('')
        s.notice("Compression complete", 'success')
        return
      }
      const name = base
      const dir = prompt.dir,
        path = pathJoin(dir, name),
        old = prompt.item
      if (old) {
        if (isDirty(old.path)) throw Error("Save changes first")
        if (prompt.mode === 'rename') await s.api('rename', { path: old.path, name })
        else {
          await s.api('transfer', {
            path: old.path,
            target: path,
            move: prompt.mode !== 'copy',
          })
          if (prompt.mode === 'copy') {
            refresh()
            ask(null)
            fail('')
            return
          }
          if (prompt.mode === 'move') copy(null)
        }
        const move = (p: string) =>
          p === old.path || p.startsWith(old.path + '/') ? path + p.slice(old.path.length) : p
        s.set(
          'tabs',
          tabs.map((t) => ({
            ...t,
            path: move(t.path),
            name: baseName(move(t.path)) || root.name,
            ext: extension(move(t.path)),
          })),
        )
        for (const key of ['recent', 'favorites']) {
          const items: Item[] = s.state[key] || []
          s.set(
            key,
            items.map((i) => ({
              ...i,
              path: move(i.path),
              name: baseName(move(i.path)),
              ext: extension(move(i.path)),
            })),
          )
        }
        s.set('active', move(active.path))
        s.set('expanded', opened.map(move))
      } else {
        const item = { name, path, dir: true, ext: extension(name) }
        await s.api('save', { path, directory: true, text: '' })
        s.notice("Folder created", 'success')
        const created = detect(
          (await s.api('list', { path: parent(path) })).find((r: Item) => r.path === path) ?? item,
        )
        focus(created.project ? { ...created, browseFolder: true } : created)
      }
      refresh()
      ask(null)
      fail('')
    } catch (e: any) {
      const message = e.message || "Operation failed"
      const rules = [
        ['Deletion protected: ', 'Deletion protection', 'deletionDirectories'],
        ['Deletion protected file: ', 'Deletion protection', 'deletionFiles'],
        ['Read-only protected: ', 'Read-only protection', 'directories'],
        ['Read-only protected file: ', 'Read-only protection', 'files'],
        ['Folder contains protected files: ', '', ''],
      ]
      const [prefix, groupKey, field] = rules.find(([key]) => message.startsWith(key)) ?? []
      let detail = message
      if (prefix) {
        const path = message.slice(prefix.length)
        const group = currentText(groupKey)
        const text = prefix === 'Folder contains protected files: '
          ? currentText('“{path}” is protected by Studio. File rules cannot override this restriction.')
          : currentText('To unlock “{path}”, open Settings → General → File rules → {group}, remove “{name}” and save.')
        const values: Record<string, string> = { path, group, name: baseName(path) }
        detail = text.replace(/\{(path|group|name)\}/g, (_, key) => values[key])
        if (field && openSettings) {
          fail({ detail, group, field })
          return
        }
      }
      fail(detail)
      s.notice(detail, 'error')
    } finally {
      wait(false)
    }
  }
  const desk = {
    selection, mode, modes, canEnter, switchMode,
    selectedPath: mode === 'tabs' ? active.path : null,
    tabs,
    active,
    tree,
    visible,
    opened,
    select: focus,
    chooseProject,
    close,
    isDirty: (tab: Item) => tabDrafts(tab).length > 0,
    toggle,
    actions,
    upload,
    folder,
    side,
    show: (v: boolean) => {
      show(v)
      s.set('sidebar', v)
    },
    refresh,
    epoch,
  }
  return (
    <ExplorerContext.Provider value={desk}>
      {properties && <ResourceProperties item={properties} close={()=>inspect(undefined)}>
        <ResourceGuide item={properties}/>
        <Slot name="resource.properties" item={properties}/>
      </ResourceProperties>}
      <ResourceLinks open={openTab}>
        <div
          className="explorer relative flex min-h-0 flex-1 overflow-hidden"
          onKeyDownCapture={(event) => {
            // Portaled menus and dialogs own their Escape and Space keys.
            if (
              !event.currentTarget.contains(event.target as Node) ||
              event.defaultPrevented ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey ||
              event.shiftKey
            )
              return
            if (event.key === 'Escape' && mode !== 'tabs' && !peek) {
              switchMode('tabs')
              return
            }
            if (event.code !== 'Space' || event.repeat) return
            const path = (event.target as HTMLElement).closest<HTMLElement>('[data-tree-path]')
              ?.dataset.treePath
            if (!path) return
            const item = tree.get(parent(path))?.find((i) => i.path === path)
            if (!item || item.dir || item.blocked || item.guarded || item.sourceBlob) return
            event.preventDefault()
            setPeek(path)
          }}
        >
          {preview && (
            <Modal
              wide
              open
              title={preview.path}
              onOpenChange={(open) => {
                if (!open) setPeek(undefined)
              }}
            >
              <div
                className="flex min-h-0 flex-1 flex-col"
                tabIndex={0}
                data-autofocus
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return
                  const dir = ['ArrowLeft', 'ArrowUp'].includes(event.key)
                    ? -1
                    : ['ArrowRight', 'ArrowDown'].includes(event.key)
                      ? 1
                      : 0
                  if (dir && previewItems[index + dir]) {
                    event.preventDefault()
                    setPeek(previewItems[index + dir].path)
                  }
                  if (event.code === 'Space') {
                    event.preventDefault()
                    setPeek(undefined)
                  }
                }}
              >
                <div className="bar">
                  <IconButton
                    label={t('Previous file')}
                    disabled={!index}
                    onClick={() => setPeek(previewItems[index - 1].path)}
                  >
                    <ChevronLeft />
                  </IconButton>
                  <span>
                    {index + 1} / {previewItems.length}
                  </span>
                  <IconButton
                    label={t('Next file')}
                    disabled={index === previewItems.length - 1}
                    onClick={() => setPeek(previewItems[index + 1].path)}
                  >
                    <ChevronRight />
                  </IconButton>
                  <Button
                    onClick={() => {
                      focus(preview)
                      setPeek(undefined)
                    }}
                  >
                    {t('Open')}
                  </Button>
                </div>
                <ResourceView key={preview.path} item={{ ...preview, readOnly: true }}>
                  <EmptyState>{preview.name}</EmptyState>
                </ResourceView>
              </div>
            </Modal>
          )}
          {creating && (
            <CreateResource
              {...creating}
              initial={creating.type}
              rows={options}
              close={() => create(null)}
              done={async (path, open) => {
                create(null)
                refresh()
                if (open) {
                  const item = (await s.api('list', { path: parent(path) })).find(
                    (r: Item) => r.path === path,
                  )
                  if (item) focus(detect(item))
                }
              }}
            />
          )}
          {side && (
            <>
              <SidebarBackdrop onDismiss={() => show(false)} />
              <aside className="side" style={{ width }}>
                <Slot name="explorer.sidebar" first />
                <Splitter
                  value={width}
                  label={'Resize sidebar'}
                  set={(v) => {
                    resize(v)
                    s.set('width', v)
                  }}
                />
              </aside>
            </>
          )}
          <section className="desk">
            <Slot name="explorer.tabs" first />
            {customCanvas && <Slot name="explorer.canvas" first />}
            {mode === 'difference' && (
              <div className="pane" data-difference>
                <Slot name="explorer.difference" first />
              </div>
            )}
            <TabStage
              tabs={tabs}
              active={active.path}
              reveal={reveal}
              openDropped={(paths) => {
                const files = paths.flatMap(path=>{
                  const file = tree.get(parent(path))?.find(row=>row.path === path)
                  return file && eligibleFile(file) ? [file] : []
                })
                if (!files.length) return []
                if (files.length === 1) focus(files[0])
                else {
                  const openedPaths = new Set(tabs.map(tab=>tab.path))
                  s.set('tabs',[...tabs,...files.filter(file=>!openedPaths.has(file.path))])
                  s.set('active',files.at(-1)!.path)
                  locate(v=>v+1)
                }
                return files.map(file=>file.path)
              }}
              close={close}
              canvas={mode === 'canvas' && !customCanvas}
              hidden={customCanvas || mode === 'difference'}
              render={(t, visible) => (
                <Pane
                  item={
                    destination?.path === t.path && destination
                      ? {
                          ...t,
                          linkedFile: destination.linkedFile,
                          fragment: destination.fragment,
                          navigationId: destination.navigationId,
                        }
                      : t
                  }
                  active={t.path === active.path}
                  visible={visible}
                  dirty={tabDrafts(t).length > 0}
                />
              )}
            />
            <Slot name="explorer.status" />
          </section>
          {discard !== null && (
            <GlobalPrompt
              destructive
              title={'Discard unsaved changes?'}
              message={discard}
              confirm={'Discard and close'}
              onCancel={() => confirmClose(null)}
              onConfirm={() => close(discard, true)}
            />
          )}
          {batchRequest && (
            batchRequest.dir === undefined && batchRequest.mode !== 'delete' ? (
              <Browser choice={{
                folder: true,
                caller: t(batchRequest.mode === 'move' ? 'Move to' : 'Copy to'),
                finish: dir => dir === undefined ? finishBatch(false) : request({...batchRequest, dir}),
              }} />
            ) : (
              <GlobalPrompt
                title={trusted(batchRequest.mode === 'delete' ? 'Delete permanently?' :
                  batchRequest.mode === 'move' ? 'Move to' : 'Copy to') + ' · ' + batchRequest.items.length}
                message={batchRequest.mode === 'delete'
                  ? trusted('Permanently delete “{path}” and all its contents? This cannot be undone.')
                      .replace('{path}', () => batchRequest.items.map(i => i.path).join(', '))
                  : batchRequest.items.map(i => i.path).join(', ') + ' → ' + (batchRequest.dir || '/')}
                destructive={batchRequest.mode === 'delete'}
                confirm={batchRequest.mode === 'delete' ? 'Delete permanently' : 'Confirm'}
                busy={busy}
                onCancel={() => finishBatch(false)}
                onConfirm={() => applyBatch(batchRequest)}
              />
            )
          )}
          {prompt && (typeof error !== 'string' ? (
            <GlobalPrompt
              key="protection"
              title={error.group}
              message={error.detail}
              confirm="Go to settings"
              onCancel={() => {
                ask(null)
                fail('')
              }}
              onConfirm={() => {
                ask(null)
                fail('')
                void openSettings?.(error.field)
              }}
            />
          ) : (
            <GlobalPrompt
              destructive={prompt.mode === 'delete'}
              title={
                prompt.mode === 'compress'
                  ? 'Compress folder'
                  : prompt?.mode === 'delete'
                    ? 'Delete permanently?'
                    : prompt?.mode === 'move'
                      ? 'Move to ' + (prompt.dir || 'Root folder')
                      : prompt?.mode === 'copy'
                        ? 'Copy to ' + (prompt.dir || 'Root folder')
                        : prompt.mode === 'rename'
                          ? 'Rename'
                          : 'New folder'
              }
              confirm={
                prompt.mode === 'compress'
                  ? 'Confirm compression'
                  : prompt.mode === 'delete'
                    ? 'Delete permanently'
                    : 'Confirm'
              }
              message={
                prompt.mode === 'delete'
                  ? currentText(
                      prompt.item?.dir
                        ? 'Permanently delete “{path}” and all its contents? This cannot be undone.'
                        : 'Permanently delete “{path}”? This cannot be undone.',
                    ).replace('{path}', () => prompt.item?.path || '')
                  : undefined
              }
              busy={busy}
              error={error}
              input={
                prompt.mode === 'delete'
                  ? undefined
                  : {
                      label: 'Name',
                      placeholder: 'Enter name',
                      value:
                        prompt.mode === 'compress'
                          ? (prompt.dir ? prompt.item?.name : s.name) + '.zip'
                          : prompt.item?.name,
                    }
              }
              onConfirm={submit}
              onCancel={() => {
                ask(null)
                fail('')
              }}
            />
          ))}
        </div>
      </ResourceLinks>
    </ExplorerContext.Provider>
  )
}
function extension(name: string) {
  return name.match(/\.[^./]+$/)?.[0].toLowerCase() || ''
}
function folderItem(d: Desk, path: string) {
  if (!path) return root
  const name = baseName(path)
  return (
    d.tree.get(parent(path))?.find((i) => i.path === path) ?? {
      ...root,
      path,
      name,
      ext: extension(name),
      readOnly: path.split('/')[0] === '.studio',
    }
  )
}
function FolderActions({ item, readOnly }: { item: Item; readOnly: boolean }) {
  const d = useDesk()
  const t = useLabels()
  const items = d.actions(item)
  return (
    <MoreMenu
      items={items}
      trigger={
        <Button variant={readOnly ? 'outline' : 'primary'}>
          {!readOnly && <Plus />}
          {readOnly ? t('Folder actions') : t('New')}
        </Button>
      }
    />
  )
}
function Sidebar() {
  const studio = useStudio()
  const d = useDesk()
  return (
    <>
      <div className="bar">
        <div className="flex h-8 min-w-0 flex-1 items-center">
          <Slot name="explorer.sidebarTitle" first>
            <ActionTooltip label={studio.root}>
              <span className="truncate font-semibold">{studio.name}</span>
            </ActionTooltip>
          </Slot>
        </div>
        <Toolbar>
          <Slot name="explorer.toolbar" />
          <IconButton label={"Collapse sidebar"} onClick={() => d.show(false)}>
            <PanelLeftClose />
          </IconButton>
        </Toolbar>
      </div>
      <MoreMenu context items={() => d.actions(root)} trigger={
        <div className="scroll tree-wrap" tabIndex={0}>
          <Slot name="explorer.tree" first />
        </div>
      } />
    </>
  )
}
function Tree() {
  const d = useDesk()
  const [virtual, setVirtual] = useState<string[]>([])
  const studio = useStudio()
  const filtered = React.useMemo(() => {
    const cache = new WeakMap<Item[], Item[]>()
    return (items: Item[]) => {
      const previous = cache.get(items)
      if (previous) return previous
      const next = items.filter(d.visible).sort(compareEntries)
      cache.set(items, next)
      return next
    }
  }, [d.visible])
  const items = d.tree.get('')
  if (!items) return <DirectoryStatus rows={items} compact />
  return (
    <FileTree
      items={filtered(items)}
      renderBranch={(item, depth) => (
        <HostedTree
          key={JSON.stringify([item.path, item.projectType, studio.revision, d.epoch])}
          target={item.mountUri ? {uri:item.mountUri} : {project:item.path}}
          projectLeaves={studio.registry.get('project.types', { item }).some(row =>
            row.owner + ':' + row.id === item.projectType && row.treeLeaves === 'project'
          )}
          project={studio.registry.get('project.types', { item }).some(row =>
            row.owner + ':' + row.id === item.projectType && row.treeFolders === 'project'
          ) ? item : undefined}
          depth={depth}
          select={d.select}
        />
      )}
      expanded={Object.fromEntries(
        [...d.opened, ...virtual].map((path) => {
          const rows = d.tree.get(path)
          return [path, rows ? filtered(rows) : []]
        }),
      )}
      active={d.selectedPath ?? ''}
      select={(item) => {
        if ((directory(item) || item.presentation === 'folder') && item.path === d.selectedPath)
          d.toggle(item)
        else d.select(item)
      }}
      selection={d.selection}
      toggle={(item) =>
        item.hostedTree
          ? setVirtual((paths) =>
              paths.includes(item.path)
                ? paths.filter((p) => p !== item.path)
                : [...paths, item.path],
            )
          : d.toggle(item)
      }
      actions={(item) => () => d.actions(item,true)}
    />
  )
}
// State messages clone item objects. Compare their fields and keep callbacks current
// without rebuilding the tooltip and close control for every inactive tab.
function createTabLabel() {
  return React.memo(
    function TabLabel({
      item,
      selected,
      dirty,
      activeRef,
      events,
    }: {
      item: Item
      selected: boolean
      dirty: boolean
      activeRef?: React.RefObject<HTMLDivElement | null>
      events: React.RefObject<Pick<Desk, 'select' | 'close'>>
    }) {
      const t = useLabels()
      const name = item.path ? item.name : t('Explorer')
      return (
        <div ref={activeRef} data-active={selected} className="tab">
          <Button
            variant="unstyled"
            role="tab"
            aria-selected={selected}
            onClick={() => events.current.select(item, 'tab')}
            tooltip={item.path || 'Explorer'}
          >
            <FileIcon item={item} size={14} />
            <span className="truncate">{name}</span>
            {dirty ? ' •' : ''}
          </Button>
          <IconButton label={t('Close ') + name} onClick={() => events.current.close(item.path)}>
            <X size={14} />
          </IconButton>
        </div>
      )
    },
    (a, b) =>
      a.selected === b.selected &&
      a.dirty === b.dirty &&
      a.activeRef === b.activeRef &&
      a.events === b.events &&
      Object.keys(a.item).length === Object.keys(b.item).length &&
      Object.entries(a.item).every(
        ([key, value]) => Object.hasOwn(b.item, key) && b.item[key as keyof Item] === value,
      ),
  )
}

function TabBar() {
  const [TabLabel] = useState(createTabLabel)
  const d = useDesk(),
    s = useStudio()
  const current = useRef<HTMLDivElement>(null)
  const events = useRef({ select: d.select, close: d.close })
  React.useLayoutEffect(() => {
    events.current = { select: d.select, close: d.close }
  })
  useEffect(() => {
    const tab = current.current
    const list = tab?.parentElement
    if (!tab || !list) return
    // Only scroll the strip. scrollIntoView can move the whole explorer or its host frame.
    function reveal() {
      if (!tab || !list || !list.clientWidth) return
      const bounds = list.getBoundingClientRect()
      const active = tab.getBoundingClientRect()
      if (active.left < bounds.left) list.scrollLeft += active.left - bounds.left - 3
      else if (active.right > bounds.right) list.scrollLeft += active.right - bounds.right + 3
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(list)
    return () => observer.disconnect()
  }, [d.active.path, d.tabs.length, d.mode])
  const tabActions: Action[] =
    d.selectedPath === null
      ? []
      : [
          {
            title: 'Close other tabs',
            run: () => {
              if (d.tabs.every((t) => t.path === d.active.path || !d.isDirty(t)))
                s.set('tabs', [d.active])
              else s.notice('Save changes first', 'warning')
            },
          },
          ...s.registry.get('tab.menu', { item: d.active }).map((r) => ({
            title: r.title,
            run: () => s.run(r.command, d.active),
          })),
        ]
  return (
    <div className="bar tabbar">
      {!d.side && (
        <IconButton label={'Expand sidebar'} onClick={() => d.show(true)}>
          <PanelLeftOpen />
        </IconButton>
      )}
      <div
        role="tablist"
        className="tabs"
        style={{ '--tab-count': d.tabs.length } as React.CSSProperties}
      >
        {d.tabs.map((item) => (
          <TabLabel
            key={item.path}
            item={item}
            events={events}
            selected={item.path === d.selectedPath}
            dirty={d.isDirty(item)}
            activeRef={item.path === d.active.path ? current : undefined}
          />
        ))}
      </div>
      <MoreMenu
        label="Tab actions"
        items={[
          ...d.modes.map((mode) => ({
            title: labels[mode],
            checked: d.mode === mode,
            disabled: !d.canEnter(mode),
            run: () => d.switchMode(mode),
          })),
          { title: 'Open root folder', run: () => d.select(root) },
          ...tabActions,
        ]}
      />
    </div>
  )
}
function DirectoryStatus({ rows, compact }: { rows: null | undefined; compact?: boolean }) {
  const { refresh } = useDesk()
  const t = useLabels()
  if (rows === undefined) return <LoadingState compact={compact}>Reading…</LoadingState>
  return (
    <ErrorState
      compact={compact}
      action={
        !compact && (
          <Button variant="outline" onClick={refresh}>
            {t('Retry')}
          </Button>
        )
      }
    >
      {t(
        'Cannot read this folder. Check that it exists and you have access.',
      )}
    </ErrorState>
  )
}
// Embedded resource views may run in a separate frame without the explorer tree.
function FolderBrowser({ item }: { item: Item }) {
  return useDesk() ? <Gallery item={item} /> : <EmbeddedFolder key={item.path} item={item} />
}

function EmbeddedFolder({ item }: { item: Item }) {
  const s = useStudio()
  const { data, error } = useData(
    (signal) => fileSystem(s).list(item.path, signal),
    [item.path],
  )
  if (error) return <ErrorState>{error}</ErrorState>
  if (!data) return <LoadingState>Loading…</LoadingState>
  return (
    <div className="scroll">
      {data.slice().sort(compareEntries).map((entry) => (
        <Button key={entry.path} className="w-full min-w-0 justify-start" disabled={entry.blocked}
          onClick={() => {
            s.set('openRequest', entry)
            s.navigate('explorer')
          }}
        >
          <FileIcon item={entry} />
          <span className="truncate">{entry.name}</span>
        </Button>
      ))}
    </div>
  )
}

function Gallery({ item }: { item: Item }) {
  const d = useDesk(),
    s = useStudio(),
    entries = d.tree.get(item.path),
    rows = entries && entries.filter(d.visible)
  const t = useLabels()
  const grid = s.config.grid ?? true
  const [order, sort] = useState(false)
  const settings = useWorkbenchSettings()
  const readOnly = !!(s.readonly || item.readOnly || item.path.split('/')[0] === '.studio')
  const parts = item.path ? item.path.split('/') : []
  return (
    <div
      className="scroll shelf"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!readOnly) d.upload(Array.from(e.dataTransfer.files), item.path)
      }}
    >
      <div className="crumbs">
        <Button variant="unstyled" onClick={() => d.select(root)}>
          <HardDrive />
          {s.name}
        </Button>
        {parts.map((n, i) => (
          <React.Fragment key={i}>
            <ChevronRight />
            <Button
              variant="unstyled"
              onClick={() => d.select(folderItem(d, parts.slice(0, i + 1).join('/')))}
            >
              {n}
            </Button>
          </React.Fragment>
        ))}
      </div>
      {item.projectState && !['directory', 'resolved'].includes(item.projectState) && (
        <InlineMessage
          className="flex flex-wrap items-center gap-2 p-2 text-sm"
          as="div"
          kind="status"
        >
          {currentText(
            (
              {
                denied: 'Project entry restricted',
                unsupported: 'Unsupported project manifest',
                incomplete: 'Incomplete project structure',
                conflict: 'Choose a project type',
                unavailable: 'Project type unavailable',
              } as Record<string, string>
            )[item.projectState],
          )}
          {!s.readonly &&
            item.projectState === 'conflict' &&
            item.projectCandidates?.map((id) => (
              <Button variant="outline" wrap key={id} onClick={() => d.chooseProject(item, id)}>
                {id}
              </Button>
            ))}
          {!s.readonly && item.projectPreference && (
            <Button variant="outline" wrap onClick={() => d.chooseProject(item, null)}>
              {currentText('Reset project type')}
            </Button>
          )}
        </InlineMessage>
      )}
      <div className="heading">
        <h1>{item.path ? item.name : currentText('Explorer')}</h1>
        <div className="grow" />
        <Toolbar>
          {item.project && item.browseFolder && !item.guarded && !item.blocked && (
            <Button
              onClick={() =>
                d.select({
                  ...item,
                  browseFolder: false,
                  viewer: undefined,
                  viewerOwner: undefined,
                })
              }
            >
              Return to project view
            </Button>
          )}
          <IconButton label={'Change sort order'} aria-pressed={order} onClick={() => sort(!order)}>
            <ArrowDownAZ />
          </IconButton>
          <Tabs.Root
            value={grid ? 'grid' : 'list'}
            onValueChange={(value) => s.configure('grid', value === 'grid')}
          >
            <Tabs.List className="topnav" aria-label={t('Directory view')}>
              <Tabs.Trigger value="grid" aria-label={t('Grid view')}>
                <LayoutGrid />
              </Tabs.Trigger>
              <Tabs.Trigger value="list" aria-label={t('List view')}>
                <Rows3 />
              </Tabs.Trigger>
            </Tabs.List>
          </Tabs.Root>
          <FolderActions item={item} readOnly={readOnly} />
        </Toolbar>
      </div>
      {!rows ? (
        <DirectoryStatus rows={rows} />
      ) : (
        !rows.length && (
          <EmptyState
            className="min-h-64 h-[70%]"
            icon={<FolderOpen />}
            title={entries?.length ? t('All items are hidden by file rules') : t('Empty folder')}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {!!entries?.length && settings && !s.readonly && (
                  <Button variant="outline" onClick={() => settings(entries[0].dir ? 'hiddenDirectories' : 'hiddenFiles')}>
                    {t('Go to settings')}
                  </Button>
                )}
                <Button variant="outline" onClick={d.refresh}>{t('Refresh folder')}</Button>
              </div>
            }
          >
            {readOnly ? t('Read only') : t('Create files or folders here')}
          </EmptyState>
        )
      )}
      {directoryGroups.map((k) => {
        const group = (rows ?? []).filter((i) => type(i) === k)
        if (!group.length) return null
        if (order) group.reverse()
        return (
          <section key={k}>
            <h2>
              {currentText({ folder: 'Folder', project: 'Project', file: 'Files' }[k])}{' '}
              <small>{group.length}</small>
            </h2>
            <WindowedItems className={grid ? 'grid-items' : 'line-items'} count={group.length}>
              {(index) => {
                const i = group[index]
                return (
                  <div key={i.path} className={'resource ' + k}>
                    <MoreMenu
                      context
                      items={() => d.actions(i)}
                      trigger={
                        <Button
                          variant="unstyled"
                          data-tree-path={i.path}
                          tooltip={i.name}
                          onClick={() => d.select(i)}
                        >
                          {k === 'project' && grid ? (
                            <ProjectCard item={i} />
                          ) : (
                            <>
                              <FileIcon item={i} size={grid ? 25 : 19} />
                              <span
                                className={
                                  grid
                                    ? 'min-w-0 whitespace-normal [overflow-wrap:anywhere]'
                                    : 'truncate'
                                }
                              >
                                {i.name}
                              </span>
                            </>
                          )}
                        </Button>
                      }
                    />
                    <MoreMenu label={i.name + ' More'} items={() => d.actions(i)} />
                  </div>
                )
              }}
            </WindowedItems>
          </section>
        )
      })}
    </div>
  )
}
function Content({ item }: { item: Item }) {
  const { select } = useDesk()
  const openSettings = useWorkbenchSettings()
  const target = item.dir && item.browseFolder ? { ...item, intent:'browse' as const } : item
  return (
    <ResourceView item={target} onViewerChange={select}>
      {item.dir && !item.blocked && !item.guarded ? <Gallery item={item} /> : <EmptyState
        icon={<FileIcon item={item} size={32} />}
        title={item.name}
        action={
          openSettings && (
            <Button variant="outline" onClick={() => void openSettings()}>
              Manage extensions
            </Button>
          )
        }
      >
        No available content extension
      </EmptyState>}
    </ResourceView>
  )
}
export default definePlugin([
  { slot: 'layout.overlay', id: 'quick-open', surface: 'overlay', view: QuickOpen },
  { slot: 'layout.overlay', id: 'explorer-picker', surface: 'overlay', view: Picker },
  ...[
    ['newFile', "New file"],
    ['newFolder', "New folder"],
    ['importFiles', "Import files"],
    ['importFolder', "Import folder"],
  ].map(([key, title], index) => ({
    slot: 'folder.menu',
    id: 'explorer.' + key,
    command: 'explorer.' + key,
    title,
    order: -70 + index * 10,
    requiresWrite: true,
  })),
  {
    slot: 'folder.menu',
    id: 'explorer.compress',
    command: 'explorer.compress',
    title: "Compress",
    requiresWrite: true,
    order: -11,
    condition: { canArchive: true },
  },

  {
    slot: 'dashboard.widgets',
    id: 'recent',
    title: "Recent items",
    span: 6,
    order: 30,
    view: Recent,
  },
  {
    slot: 'dashboard.widgets',
    id: 'favorites',
    title: "Favorites",
    span: 12,
    order: 25,
    view: Favorites,
  },
  {
    slot: 'settings.content',
    id: 'explorer',
    surface: 'settings',
    view: Preferences,
  },
  {
    slot: 'layout.navigation',
    id: 'explorer',
    cache: true,
    acceptsResources: true,
    glyph: 'Shapes',
    icon: <Shapes />,
    title: "Explorer",
    order: 0,
  },
  { slot: 'layout.content', id: 'explorer', view: Explorer },
  { slot: 'explorer.sidebar', id: 'explorer.sidebar', view: Sidebar },
  { slot: 'explorer.tree', id: 'explorer.tree', view: Tree },
  { slot: 'explorer.tabs', id: 'explorer.tabs', view: TabBar },
  { slot: 'explorer.content', id: 'explorer.content', view: Content },
  {
    slot: 'resource.views',
    id: 'folder-browser',
    intents:['open','browse','preview','edit'],
    title: 'Folder view',
    condition: { 'item.dir': true },
    role: 'fallback',
    viewerCapabilities: { preview: true, edit: true },
    view: FolderBrowser,
  },
  {
    slot: 'resource.views',
    id: 'basic-file',
    title: 'Basic text editor',
    condition: { 'item.dir': false },
    role: 'fallback',
    viewerCapabilities: { preview: true, edit: true },
    view: ({ item }: { item: Item }) => <BasicFile key={item.path} item={item} />,
  },
  {
    slot: 'settings.fields',
    id: 'grid',
    category: 'explorer',
    title: "Default folder view",
    default: true,
  },
])
