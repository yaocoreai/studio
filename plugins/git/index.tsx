import { Tail, VirtualRows, type PageInfo } from './virtual'
import { Diff, type Preview } from './diff'
import { useEffect, useRef, useState } from 'react'
import {
  copyText,
  parent,
  watchFiles,
  watchSubtree,
  watchDirectoryChanges,
  useStudio,
  useQueryClient,
  useViewLifecycle,
  useViewRetention,
  useExtensionServices,
  useExtensionEvents,
  type Item,
} from '@studio/sdk'
import {
  Copy,
  X,
  TriangleAlert,
  Pencil,
  Trash2,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  GitMerge,
  Archive,
  CheckCircle2,
  Files,
  GitBranch,
  GitCommitHorizontal,
  History as Clock,
  RefreshCw,
  Tag,
  Plus,
  Minus,
  FileDiff,
  Cloud,
} from 'lucide-react'
import { History, Path, Stats, type Decorations } from './history'
import { styles } from './styles'
import {
  ActionTooltip,
  Button,
  Checkbox,
  ConfirmDialog,
  Input,
  InlineMessage,
  LoadingState,
  Progress,
} from '@studio/ui'
import { messages, type Label } from './languages/messages'
import manifest from './plugin.json'

const warnings = new Set<Label>([
  'busy',
  'stale',
  'dirty',
  'diverged',
  'noRemote',
  'noUpstream',
  'notMerged',
  'pushCancelled',
])
const fileTones: Record<string, string> = {
  A: 'success',
  '?': 'success',
  M: 'warning',
  D: 'error',
  R: 'accent',
  C: 'info',
  T: 'accent',
  U: 'error',
}
const pages = ['changes', 'history', 'refs', 'stash'] as const
type RefAction = 'branch' | 'tag' | 'rename' | 'deleteRef'
type RefEdit = { action: RefAction; target: string; name: string }
type Page = (typeof pages)[number]
const loadingLabels: Record<Page, Label> = {
  changes: 'loadingChanges',
  history: 'loadingHistory',
  refs: 'loadingRefs',
  stash: 'loadingStash',
}
type FileRow = { file: string; x: string; y: string; conflict?: boolean }
type OperationStatus = {
  phase:
    | 'loadingHistory'
    | 'loadingCommit'
    | 'loadingDiff'
    | 'loadingRefs'
    | 'loadingStash'
    | 'loadingChanges'
    | 'loadingIndex'
    | 'preparing'
    | 'reading'
    | 'hashing'
    | 'verifying'
    | 'writing'
    | 'push'
    | 'pull'
    | 'fetch'
    | 'counting'
    | 'compressing'
    | 'sending'
    | 'receiving'
    | 'resolving'
    | 'checkingRemote'
    | 'updatingFiles'
    | 'updatingRef'
    | 'buildingTree'
    | 'creatingCommit'
    | 'checkingFiles'
    | 'checkingRepo'
    | 'checkingMerge'
  total?: number
  done?: number
  amount?: string
  rate?: string
  file?: string
  bytes?: number
  size?: number
}
type Stream = 'list' | 'files' | 'message' | 'diff'
type State = {
  scope?: string
  selection?: string
  comparison?: string
  diffVersion?: string
  name: string
  headers: Record<string, string>
  files: FileRow[]
  fileCount: number
  conflictCount: number
  stagedCount: number
  workingCount: number
  listInfo?: PageInfo
  diffInfo?: PageInfo
  totals?: number[]
  filesInfo?: PageInfo
  messageInfo?: PageInfo
  tracked?: string[]
  revision?: string
  destination?: { remote: string; ref: string; tracking: boolean }
  version: string
  working?: string[][]
  staged?: string[][]
  summary?: string[][]
  preview?: Preview
  message?: string
  decorations?: Decorations
  history?: string[][]
  refs?: string[][]
  stash?: string[][]
}
function sourcePage(info: PageInfo | undefined, index = -1) {
  return info?.size && index >= 0 ? Math.floor(index / info.size) : 0
}
function merge(old: State | undefined, value: State, stream?: Stream): State {
  if (!old || old.scope !== value.scope || old.version !== value.version) return value
  if (stream === 'list') {
    const result = { ...old, listInfo: value.listInfo, files: old.files.concat(value.files) }
    for (const key of ['history', 'refs', 'stash', 'working', 'staged'] as const)
      if (value[key]) result[key] = (old[key] ?? []).concat(value[key])
    if (value.decorations) result.decorations = { ...old.decorations, ...value.decorations }
    if (value.tracked) result.tracked = (old.tracked ?? []).concat(value.tracked)
    return result
  }
  if (stream === 'files')
    return { ...old, summary: old.summary?.concat(value.summary ?? []), filesInfo: value.filesInfo }
  if (stream === 'message')
    return {
      ...old,
      message: (old.message ?? '') + (value.message ?? ''),
      messageInfo: value.messageInfo,
    }
  if (stream === 'diff')
    return {
      ...old,
      preview: value.preview && old.preview?.concat(value.preview),
      diffInfo: value.diffInfo,
    }
  // A refresh or a selection reads one source batch. Keep the other loaded ranges.
  if (old.listInfo?.index) {
    for (const key of ['history', 'refs', 'stash', 'working', 'staged'] as const)
      value[key] = old[key]
    Object.assign(value, {
      files: old.files,
      decorations: old.decorations,
      tracked: old.tracked,
      listInfo: old.listInfo,
    })
  }
  if (old.selection === value.selection) {
    if (old.filesInfo?.index && value.summary)
      Object.assign(value, { summary: old.summary, filesInfo: old.filesInfo })
    if (
      old.messageInfo?.index &&
      old.message?.startsWith(value.message ?? '') &&
      value.messageInfo?.more
    )
      Object.assign(value, { message: old.message, messageInfo: old.messageInfo })
  }
  if (
    value.diffVersion &&
    old.comparison === value.comparison &&
    old.diffVersion === value.diffVersion &&
    old.diffInfo?.index
  )
    Object.assign(value, { preview: old.preview, diffInfo: old.diffInfo })
  return value
}
const icons = {
  changes: Files,
  history: Clock,
  refs: GitBranch,
  stash: Archive,
}
function Workspace({ project }: { project: string }) {
  const api = useExtensionServices()
  const events = useExtensionEvents()
  const announce = () => void events.emit('git.repository-changed', { project }).catch(() => {})
  const locale = String(useStudio().config.language)
  const t = messages(locale)
  const [reference, filter] = useState('')
  const [listPage, listTo] = useState(0)
  const [filesPage, filesTo] = useState(0)
  const request = useRef<((stream: Stream, index: number) => void) | null>(null)
  const [reading, setReading] = useState(false)
  function resetDetail() {
    openFile('')
    show('')
    filesTo(0)
  }
  function goList(index: number) {
    listTo(index)
    resetDetail()
  }
  function search(value: string) {
    filter(value)
    listTo(0)
    filesTo(0)
    openFile('')
  }
  const [page, select] = useState<Page>('changes')
  const [side, setSide] = useState('working')
  const [file, openFile] = useState('')
  const [detail, show] = useState('')
  const [data, set] = useState<State>()
  const snapshot = useRef(data)
  snapshot.current = data
  const [loaded, markLoaded] = useState<Page>()
  const [message, edit] = useState('')
  const [picked, pick] = useState({ working: new Set<string>(), staged: new Set<string>() })
  const anchor = useRef({ working: '', staged: '' })
  const shift = useRef(false)
  const [dialog, promptRef] = useState<RefEdit>()
  const [blocked, block] = useState('')
  const studio = useStudio()
  async function copy(value: string) {
    try {
      await copyText(value)
      studio.notice(t('copied'), 'success')
    } catch {
      studio.notice(t('denied'), 'error')
    }
  }
  useEffect(() => {
    pick({ working: new Set(), staged: new Set() })
    anchor.current = { working: '', staged: '' }
  }, [data?.version])
  const [branch, nameBranch] = useState('')
  const [changing, lock] = useState(false)
  const [updating, waitForSnapshot] = useState(false)
  const busy = changing || updating
  const [error, fail] = useState<Label>()
  const [tick, refresh] = useState(0)
  const container = useRef<HTMLElement>(null)
  const [query, setQuery] = useState<OperationStatus>()
  const [paused, setPaused] = useState(false)
  const readController = useRef<AbortController | null>(null)
  const invalidate = useRef<(() => void) | null>(null)
  const visible = useViewLifecycle()
  const cache = useQueryClient()
  useViewRetention(true)
  const [connected, setConnected] = useState(false)
  const opened = useRef(false)
  if (visible) opened.current = true
  const retained = opened.current
  useEffect(() => {
    if (!retained) return
    // Keep only a change signal across tab switches. No Git work while hidden.
    const dirty = () => {
      cache.invalidate(['git', project])
      invalidate.current?.()
    }
    let live = false
    const stop = watchSubtree(parent(project), dirty, next => {
      if (live && !next) dirty()
      live = next
      setConnected(next)
    })
    return () => {
      stop()
      cache.invalidate(['git', project], true)
    }
  }, [retained, project, cache])
  useEffect(() => {
    if (!visible) {
      if (!connected) cache.invalidate(['git', project])
      set(old => old && { ...old, preview: undefined, message: undefined, summary: undefined, revision: undefined })
    }
  }, [visible, cache, project, connected])
  useEffect(() => {
    if (!visible || paused || changing) return
    const cwd = parent(project)
    const changed = (discard = false) => {
      cache.invalidate(['git', project], discard)
      invalidate.current?.()
    }
    let first = true
    const unwatch = watchFiles((events) => {
      // The initial reset establishes the stream baseline. Opening the view
      // already requests a snapshot. Later resets can indicate lost events.
      const baseline = first
      first = false
      if (
        events.some((e) =>
          e.type === 'reset' ? !baseline : !cwd || e.path === cwd || e.path.startsWith(cwd + '/'),
        )
      )
        changed(events.some(e => e.type === 'reset'))
    })
    const metadata = connected ? undefined : watchDirectoryChanges(
      [project, project + '/refs', project + '/refs/heads', project + '/refs/tags'],
      changed,
    )
    return () => {
      unwatch()
      metadata?.()
    }
  }, [project, visible, paused, changing, cache, connected])
  function cancelRead() {
    readController.current?.abort()
    setQuery(undefined)
    setPaused(true)
    waitForSnapshot(false)
  }
  useEffect(() => {
    setQuery(undefined)
    if (changing || !visible) return
    setPaused(false)
    const controller = new AbortController()
    const { signal } = controller
    readController.current = controller
    const stop = () => controller.abort()
    window.addEventListener('pagehide', stop)
    let timer: number | undefined
    let running = false
    let pending = false
    function schedule() {
      if (signal.aborted || timer !== undefined) return
      if (running) {
        pending = true
        return
      }
      timer = window.setTimeout(() => {
        timer = undefined
        if (running) pending = true
        else {
          announce()
          void read()
        }
      }, 150)
    }
    invalidate.current = schedule
    request.current = (stream, index) => {
      if (!running) void read(stream, index)
    }
    async function read(stream?: Stream, index = 0) {
      if (signal.aborted) return
      if (container.current?.getClientRects().length && !document.hidden) {
        running = true
        if (!stream) {
          clearTimeout(timer)
          timer = undefined
          pending = false
        }
        setReading(true)
        const operation = crypto.randomUUID()
        const monitor = new AbortController()
        signal.addEventListener('abort', () => monitor.abort(), {
          once: true,
          signal: monitor.signal,
        })
        let pollTimer: number
        async function poll() {
          if (monitor.signal.aborted) return
          try {
            const response = await api.call(
              'git.query-progress',
              { project, operation },
              { signal: monitor.signal, timeout: 0 },
            )
            const next = JSON.parse(String(response))
            if (!monitor.signal.aborted && next?.phase) setQuery(next)
          } catch {
            // The main request owns errors and completion.
          }
          if (!monitor.signal.aborted) pollTimer = window.setTimeout(poll, 300)
        }
        // Avoid flashing the progress row on fast background refreshes.
        pollTimer = window.setTimeout(() => {
          if (monitor.signal.aborted) return
          setQuery({ phase: 'preparing' })
          void poll()
        }, 300)
        try {
          const input = {
            project, page, detail: stream === 'list' ? '' : detail, side,
            file: stream && stream !== 'diff' ? '' : file,
            listPage: stream === 'list' ? index : listPage,
            filesPage: stream === 'files' ? index : filesPage,
            diffPage: stream === 'diff' ? index : 0,
            messagePage: stream === 'message' ? index : 0,
            search: reference,
          }
          const key = ['git', project, page, JSON.stringify(input)]
          const inspect = async (requestSignal: AbortSignal) => {
            const saved = cache.peek<string>(key).data
            const prior = saved && JSON.parse(saved)
            const knownList = prior?.listToken
            const raw = String(await api.call('git.inspect', { ...input, operation, knownList }, {
              signal: requestSignal, timeout: 0,
            }))
            if (!knownList) return raw
            const response = JSON.parse(raw)
            return response.unchanged && response.listToken === knownList
              ? JSON.stringify({ ...prior, ...response })
              : raw
          }
          // Keep immutable page responses. Selection data and filtered diffs are transient.
          const cached = !input.detail && !input.file
          const release = cached ? cache.subscribe(key, () => {}) : undefined
          if (release) signal.addEventListener('abort', release, { once: true })
          const value = JSON.parse(await (cached ? cache.fetch(key, inspect) : inspect(signal)).finally(() => {
            if (release) {
              signal.removeEventListener('abort', release)
              release()
            }
          }))
          if (signal.aborted) return
          if (value.error) {
            cache.invalidate(key, true)
            fail(value.error)
            set(undefined)
            return
          }
          markLoaded(page)
          value.scope = JSON.stringify([project, page, reference])
          value.selection = detail
          value.comparison = JSON.stringify([detail, side, file])
          const prior = snapshot.current
          if (
            (stream || listPage || filesPage) &&
            (prior?.version !== value.version ||
              prior?.scope !== value.scope ||
              (stream === 'diff' && prior?.diffVersion !== value.diffVersion))
          ) {
            goList(0)
            set(undefined)
            refresh((n) => n + 1)
            return
          }
          set((old) => merge(old, value, stream))
        } catch (error) {
          if (!signal.aborted && !(error instanceof Error && error.name === 'AbortError')) {
            const denied = error instanceof Error && error.message.startsWith('NATIVE_')
            if (denied) set(undefined)
            fail(denied ? 'authorization' : 'failed')
          }
          return
        } finally {
          running = false
          if (pending) schedule()
          if (!signal.aborted) setReading(false)
          monitor.abort()
          clearTimeout(pollTimer)
          if (!signal.aborted) {
            setQuery(undefined)
            // An invalidated read still owes the writer a fresh snapshot.
            if (!pending) waitForSnapshot(false)
          }
        }
      }
    }
    void read()
    return () => {
      window.removeEventListener('pagehide', stop)
      controller.abort()
      invalidate.current = null
      request.current = null
      readController.current = null
      clearTimeout(timer)
    }
  }, [project, page, detail, side, file, tick, changing, listPage, filesPage, reference, visible, cache])
  const [progress, report] = useState<Label>()
  useEffect(() => {
    if (!progress || busy) return
    const timer = window.setTimeout(() => report(undefined), 3000)
    return () => clearTimeout(timer)
  }, [progress, busy])
  const [writeStatus, setStatus] = useState<OperationStatus>()
  const status = writeStatus ?? (dialog ? undefined : query)
  const [cancelling, setCancelling] = useState(false)
  const active = useRef<{ operation: string; controller: AbortController } | null>(null)
  useEffect(() => {
    const stop = () => active.current?.controller.abort()
    window.addEventListener('pagehide', stop)
    return () => {
      window.removeEventListener('pagehide', stop)
      stop()
    }
  }, [project])
  const operation = active.current?.operation
  useEffect(() => {
    if (!operation) return
    const controller = new AbortController()
    const { signal } = controller
    // A final control reply may arrive after the change resolves but before effect cleanup.
    const current = () => !signal.aborted && active.current?.operation === operation
    let timer: number
    async function poll() {
      try {
        const response = await api.call(
          'git.control',
          { project, operation, cancel: cancelling },
          { signal },
        )
        const next = JSON.parse(String(response))
        if (current() && next?.phase) setStatus(next)
      } catch {
        // The change request owns the final result. Retry transient progress failures.
      }
      if (current()) timer = window.setTimeout(poll, 250)
    }
    if (cancelling) void poll()
    else timer = window.setTimeout(poll, 120)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [project, operation, cancelling])
  function navigate(id: Page) {
    if (page === id) return
    goList(0)
    select(id)
    fail(undefined)
    filter('')
    if (data) set({ ...data, summary: undefined, preview: undefined, revision: undefined })
  }
  async function change(
    action:
      'commit' | 'stage' | 'unstage' | RefAction | 'switch' | 'merge' | 'pull' | 'push' | 'fetch',
    file = '',
    paths?: string[],
    target?: string,
    all = false,
  ) {
    if (!data || busy) return
    cache.invalidate(['git', project], true)
    report(action === 'branch' ? 'newBranch' : action === 'tag' ? 'newTag' : action)
    const task = { operation: crypto.randomUUID(), controller: new AbortController() }
    active.current = task
    setStatus(
      action === 'stage' || action === 'unstage'
        ? {
            phase: 'preparing',
            done: 0,
            total: all
              ? action === 'stage'
                ? data.workingCount
                : data.stagedCount
              : (paths?.length ?? 1),
          }
        : { phase: 'preparing' },
    )
    block('')
    lock(true)
    fail(undefined)
    try {
      const result = JSON.parse(
        String(
          await api.call(
            'git.change',
            {
              project,
              version: data.version,
              operation: task.operation,
              ...(all ? { all: true } : paths ? { paths } : {}),
              ...(target ? { target } : {}),
              revision: file === detail ? (data.revision ?? '') : '',
              action,
              file,
              message: action === 'commit' ? message : '',
            },
            { signal: task.controller.signal, timeout: 0 },
          ),
        ),
      )
      if (result.error) {
        report(undefined)
        block(result.file ?? '')
        if (result.error === 'cancelled') report('cancelled')
        else fail(result.error)
      } else {
        announce()
        promptRef(undefined)
        if (action === 'commit') edit('')
        else if (action === 'branch') nameBranch('')
        if (paths || all) {
          goList(0)
          pick({ working: new Set(), staged: new Set() })
        }
      }
    } catch {
      report(undefined)
      fail('failed')
    } finally {
      active.current = null
      setStatus(undefined)
      setCancelling(false)
      waitForSnapshot(true)
      lock(false)
    }
  }
  const finishing =
    status?.phase === 'updatingRef' ||
    status?.phase === 'writing' ||
    status?.phase === 'updatingFiles'
  const files = data?.files ?? []
  const conflicts = files.filter((r) => r.conflict)
  const staged = files.filter((r) => !r.conflict && r.x !== '.')
  const working = files.filter((r) => !r.conflict && r.y !== '.')
  function group(title: 'conflict' | 'staged' | 'working', rows: FileRow[]) {
    if (!rows.length) return null
    const index = title === 'staged'
    const sideKey = index ? 'staged' : 'working'
    const available = rows
      .filter((r) => !r.conflict && (index || ['M', '?', 'D'].includes(r.y)))
      .map((r) => r.file)
    const selected = [...picked[sideKey]]
    const selectedHere = available.filter((path) => picked[sideKey].has(path)).length
    const total =
      title === 'conflict' ? data?.conflictCount : index ? data?.stagedCount : data?.workingCount
    const canSelect = !data?.conflictCount && !!available.length
    function choose(path: string, checked: boolean) {
      const start = anchor.current[sideKey]
      const from = shift.current ? available.indexOf(start) : -1
      const to = available.indexOf(path)
      const range = from < 0 ? [path] : available.slice(Math.min(from, to), Math.max(from, to) + 1)
      const next = new Set(picked[sideKey])
      for (const item of range)
        if (checked) next.add(item)
        else next.delete(item)
      pick({ ...picked, [sideKey]: next })
      anchor.current[sideKey] = path
      shift.current = false
    }
    const stats = new Map(
      (title === 'conflict' ? [] : (data?.[title] ?? [])).map(([file, a, d]) => [file, [a, d]]),
    )
    return (
      <section>
        <div
          className="git-section git-bulk"
          data-git-tone={title === 'conflict' ? 'error' : undefined}
        >
          {canSelect && (
            <Checkbox
              label=""
              aria-label={t('selectAll') + ' ' + t(title)}
              disabled={busy}
              checked={
                selectedHere === available.length ? true : selectedHere ? 'indeterminate' : false
              }
              onCheckedChange={(value) => {
                const next = new Set(selected)
                for (const path of available)
                  if (value === true) next.add(path)
                  else next.delete(path)
                pick({ ...picked, [sideKey]: next })
                anchor.current[sideKey] = ''
              }}
            />
          )}
          {title === 'conflict' && <TriangleAlert size={15} />}
          {t(title)} <span className="git-count">{total}</span>
          {canSelect && (
            <Button
              size="xs"
              className="git-push"
              disabled={busy}
              onClick={() =>
                change(
                  index ? 'unstage' : 'stage',
                  detail,
                  selected.length ? selected : undefined,
                  undefined,
                  !selected.length,
                )
              }
            >
              {index ? <Minus /> : <Plus />}
              {selected.length ? (
                <>
                  {t(index ? 'unstageSelected' : 'stageSelected')} ({selected.length})
                </>
              ) : (
                t(index ? 'unstageAll' : 'stageAll')
              )}
            </Button>
          )}
        </div>
        <VirtualRows rows={rows} pin={rows.findIndex((r) => r.file === detail)}>
          {(r) => {
            const stat = stats.get(r.file)
            const action = index ? 'unstage' : 'stage'
            const preview = !r.conflict && (index || ['M', '?', 'D'].includes(r.y))
            const expanded = side === title && detail === r.file
            const status = r.conflict ? r.x + r.y : index ? r.x : r.y
            return (
              <div key={r.file}>
                <div
                  className="git-row"
                  data-conflict={r.conflict}
                  data-picked={picked[sideKey].has(r.file)}
                >
                  {canSelect && preview && (
                    <Checkbox
                      label=""
                      aria-label={t(title) + ' ' + r.file}
                      disabled={busy}
                      checked={picked[sideKey].has(r.file)}
                      onClickCapture={(e) => {
                        shift.current = e.shiftKey
                      }}
                      onCheckedChange={(v) => choose(r.file, v === true)}
                    />
                  )}
                  <code
                    className="git-status"
                    data-git-tone={r.conflict ? 'error' : (fileTones[status] ?? 'neutral')}
                  >
                    {r.conflict && <TriangleAlert size={14} aria-label={t('conflict')} />}
                    {status}
                  </code>
                  <Path file={r.file} />
                  {stat && <Stats counts={stat} />}
                  {preview && (
                    <Button
                      size="icon-xs"
                      aria-label={t('preview')}
                      tooltip={t('preview')}
                      aria-expanded={expanded}
                      disabled={busy}
                      onClick={() => {
                        listTo(sourcePage(data?.listInfo, data?.files.indexOf(r)))
                        setSide(title)
                        show(expanded ? '' : r.file)
                        set({
                          ...data!,
                          revision: undefined,
                          preview: undefined,
                        })
                      }}
                    >
                      <FileDiff />
                    </Button>
                  )}
                  {!data?.conflictCount && (index || ['M', '?', 'D'].includes(r.y)) && (
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={busy || (preview && expanded && data?.preview === undefined)}
                      onClick={() => change(action, r.file)}
                    >
                      {index ? <Minus /> : <Plus />}
                      {t(action)}
                    </Button>
                  )}
                </div>
                {preview && expanded && (!paused || data?.preview !== undefined) && (
                  <Diff lines={data?.preview} t={t} pager={diffPager} />
                )}
              </div>
            )
          }}
        </VirtualRows>
      </section>
    )
  }
  const headers = data?.headers
  const refs = data?.refs
  function tail(stream: Stream, info?: PageInfo) {
    return info?.more && !busy && !paused && !reading && !error ? (
      <Tail key={info.index} load={() => request.current?.(stream, info.index + 1)} />
    ) : null
  }
  const pager = tail('list', data?.listInfo)
  const diffPager = tail('diff', data?.diffInfo)
  const ready = loaded === page
  const dest = data?.destination
  const target = dest ? dest.remote + '/' + dest.ref.slice(11) : t('noRemote')
  const publish = dest && !dest.tracking
  const detached = headers?.head === '(detached)'
  const [ahead, behind] = (headers?.ab ?? '').split(' ').map((v) => Math.abs(Number(v)))
  const issueTone = error && warnings.has(error) ? 'warning' : 'error'
  function reload() {
    cache.invalidate(['git', project], true)
    fail(undefined)
    block('')
    refresh((n) => n + 1)
  }
  if (!visible) return null
  return (
    <main ref={container} className="git-workspace">
      <style>{styles}</style>
      <header>
        <div className="git-title">
          <GitCommitHorizontal size={20} />
          <span className="git-clip">{data?.name ?? t('title')}</span>
        </div>
        {headers?.head && (
          <Button
            size="sm"
            className="git-bar git-branch"
            disabled={busy}
            onClick={() => navigate('refs')}
          >
            <GitBranch size={14} data-git-tone={detached ? 'warning' : 'success'} />
            <bdi className="git-clip">{detached ? t('detached') : headers.head}</bdi>
            <ChevronDown size={12} />
          </Button>
        )}
        {headers?.upstream && (
          <span className="secondary-text git-clip git-upstream">{headers.upstream}</span>
        )}
        {headers?.ab ? (
          ahead || behind ? (
            <code data-git-tone={ahead && behind ? 'warning' : ahead ? 'success' : 'info'}>
              {ahead > 0 && (
                <ActionTooltip label={t('outgoing')}>
                  <span>↑{ahead}</span>
                </ActionTooltip>
              )}{' '}
              {behind > 0 && (
                <ActionTooltip label={t('incoming')}>
                  <span>↓{behind}</span>
                </ActionTooltip>
              )}
            </code>
          ) : (
            <CheckCircle2 data-git-tone="success" size={15} aria-label={t('synced')} />
          )
        ) : (
          headers?.head &&
          !detached && (
            <span
              className="secondary-text git-upstream"
              data-git-tone={headers.upstream ? 'warning' : 'neutral'}
            >
              {t(headers.upstream ? 'upstreamGone' : 'unpublished')}
            </span>
          )
        )}
        {!!data?.conflictCount && (
          <Button
            size="xs"
            data-git-tone="error"
            disabled={busy}
            onClick={() => navigate('changes')}
          >
            <TriangleAlert />
            {t('conflict')} {data.conflictCount}
          </Button>
        )}
        <div className="git-bar git-push git-sync">
          <Button
            size="sm"
            disabled={busy || !dest?.tracking}
            tooltip={publish ? t('noUpstream') : target}
            onClick={() => change('pull')}
          >
            <ArrowDown size={15} />
            {t('pull')}
          </Button>
          <Button
            size="sm"
            disabled={busy || !dest}
            tooltip={target}
            onClick={() => change('push')}
          >
            <ArrowUp size={15} />
            <span className="git-clip">
              {publish ? t('publish') + ' ' + dest.remote : t('push')}
            </span>
          </Button>
          <Button size="sm" aria-label={t('refresh')} disabled={busy} onClick={reload}>
            <RefreshCw size={15} />
            <span className="refresh-text">{t('refresh')}</span>
          </Button>
        </div>
      </header>
      <nav>
        {pages.map((id) => {
          const Icon = icons[id]
          return (
            <Button
              key={id}
              size="sm"
              aria-label={t(id)}
              aria-pressed={page === id}
              disabled={busy}
              onClick={() => navigate(id)}
            >
              <Icon size={15} />
              {t(id)}
              {id === 'changes' && !!data?.fileCount && (
                <span className="git-count">{data.fileCount}</span>
              )}
            </Button>
          )
        })}
      </nav>
      {status && !dialog && (
        <InlineMessage kind="status" tone="pending" className="git-progress">
          <div className="git-operation">
            <div>
              {query && !writeStatus && <>{t(page)} · </>}
              {writeStatus && progress && progress !== status.phase && <>{t(progress)} · </>}
              {t(cancelling && !finishing ? 'cancelling' : status.phase)}
              {status.total && status.done !== undefined ? (
                <>
                  {' '}
                  · {status.done}/{status.total}
                </>
              ) : (
                '…'
              )}
              {status.amount && <> · {status.amount}</>}
              {status.rate && <> · {status.rate}</>}
              {status.file && (
                <>
                  {' '}
                  · <bdi>{status.file}</bdi>
                </>
              )}
              {status.size && status.bytes !== undefined && status.size > 4194304 ? (
                <>
                  {' '}
                  · {(status.bytes / 1048576).toFixed(1)} / {(status.size / 1048576).toFixed(1)} MiB
                </>
              ) : null}
              {status.total && status.done !== undefined && (
                <Progress
                  label={t(status.phase)}
                  value={
                    status.size && status.bytes !== undefined && status.size > 4194304
                      ? (100 * status.bytes) / status.size
                      : (100 * status.done) / status.total
                  }
                />
              )}
            </div>
            <Button
              size="xs"
              disabled={cancelling || finishing}
              onClick={writeStatus ? () => setCancelling(true) : cancelRead}
            >
              {t('cancel')}
            </Button>
          </div>
        </InlineMessage>
      )}
      {paused && !changing && (
        <InlineMessage kind="status" tone="paused" className="git-progress">
          <span>{t('paused')}</span>
          <Button size="xs" className="git-push" onClick={reload}>
            {t('resume')}
          </Button>
        </InlineMessage>
      )}
      {!paused && !status && progress && !error && (
        <InlineMessage
          kind="status"
          tone={progress === 'cancelled' ? 'cancelled' : busy ? 'pending' : 'success'}
          className="git-progress"
        >
          <span>
            {t(progress)} {progress === 'cancelled' ? '' : busy ? '…' : ' · ' + t('done')}
          </span>
        </InlineMessage>
      )}
      {error && !dialog && (
        <InlineMessage kind="alert" tone={issueTone} className="git-progress">
          <span>
            {t(error)} {blocked && <bdi>{blocked}</bdi>}
          </span>
          <div className="git-bar git-push">
            {(!data || error === 'stale' || error === 'busy') && (
              <Button size="xs" disabled={busy} onClick={reload}>
                {t('reload')}
              </Button>
            )}
            {data && (
              <Button size="icon-xs" aria-label={t('dismiss')} onClick={() => fail(undefined)}>
                <X />
              </Button>
            )}
          </div>
        </InlineMessage>
      )}
      {dialog && (
        <ConfirmDialog
          title={t(
            dialog.action === 'branch'
              ? 'newBranch'
              : dialog.action === 'tag'
                ? 'newTag'
                : dialog.action === 'rename'
                  ? 'rename'
                  : 'removeWarning',
          )}
          busy={busy && (!status || cancelling || finishing)}
          destructive={dialog.action === 'deleteRef'}
          disabled={busy || !dialog.name.trim()}
          confirm={t(
            dialog.action === 'deleteRef'
              ? 'deleteRef'
              : dialog.action === 'rename'
                ? 'rename'
                : 'create',
          )}
          onCancel={() => {
            if (status) return setCancelling(true)
            fail(undefined)
            promptRef(undefined)
          }}
          onConfirm={() => change(dialog.action, dialog.name.trim(), undefined, dialog.target)}
        >
          {error && (
            <InlineMessage kind="alert" tone={issueTone}>
              {t(error)}
            </InlineMessage>
          )}
          {status && (
            <InlineMessage kind="status" tone="pending">
              {t(cancelling && !finishing ? 'cancelling' : status.phase)}…
            </InlineMessage>
          )}
          <code className="block break-all">
            {dialog.action === 'deleteRef' ? dialog.name : dialog.target}
          </code>
          {dialog.action !== 'deleteRef' && (
            <Input
              autoFocus

              value={dialog.name}
              disabled={busy}
              placeholder={t(dialog.action === 'tag' ? 'tagName' : 'name')}
              aria-label={t(dialog.action === 'tag' ? 'tagName' : 'name')}
              onChange={(e) => promptRef({ ...dialog, name: e.target.value })}
            />
          )}
        </ConfirmDialog>
      )}
      {(!data || !ready) && !error && !paused && !query && (
        <LoadingState compact>{t(loadingLabels[page])}</LoadingState>
      )}
      {data && ready && page === 'changes' && (
        <>
          {!files.length ? (
            <div className="git-clean">
              <CheckCircle2 size={28} />
              {t('clean')}
            </div>
          ) : (
            <div className="git-scroll">
              {group('conflict', conflicts)}
              {group('staged', staged)}
              {group('working', working)}
              {pager}
            </div>
          )}
          {!!data.stagedCount && !data.conflictCount && (
            <div className="git-compose">
              <Input
                aria-label={t('message')}
                placeholder={t('message')}

                disabled={busy}
                value={message}
                onChange={(e) => edit(e.target.value)}
              />
              <Button
                variant="primary"
                disabled={busy || !message.trim()}
                onClick={() => change('commit')}
              >
                <GitCommitHorizontal />
                {t('commit')}
              </Button>
            </div>
          )}
        </>
      )}
      {data && ready && page === 'history' && (
        <History
          paused={paused}
          pager={pager}
          query={reference}
          search={search}
          diffPager={diffPager}
          filesPager={tail('files', data.filesInfo)}
          totals={data.totals ?? [0, 0]}
          filesCount={data.filesInfo?.total}
          messagePager={tail('message', data.messageInfo)}
          tools={(id) => (
            <div className="git-bar">
              <Button size="xs" onClick={() => copy(id)}>
                <Copy />
                {t('copyId')}
              </Button>
              <Button
                size="xs"
                disabled={busy}
                onClick={() => {
                  fail(undefined)
                  promptRef({ action: 'branch', name: '', target: id })
                }}
              >
                <GitBranch />
                {t('newBranch')}
              </Button>
              <Button
                size="xs"
                disabled={busy}
                onClick={() => {
                  fail(undefined)
                  promptRef({ action: 'tag', name: '', target: id })
                }}
              >
                <Tag />
                {t('newTag')}
              </Button>
            </div>
          )}
          message={data.message}
          file={file}
          preview={data.preview}
          open={(path) => {
            filesTo(
              sourcePage(
                data.filesInfo,
                data.summary?.findIndex(([name]) => name === path),
              ),
            )
            openFile(path)
            set({ ...data, preview: undefined })
          }}
          decorations={data.decorations}
          rows={data.history ?? []}
          selected={detail}
          head={data.headers.oid}
          locale={locale}
          t={t}
          summary={data.summary}
          choose={(id) => {
            if (detail === id) return
            resetDetail()
            listTo(
              sourcePage(
                data.listInfo,
                data.history?.findIndex(([oid]) => oid === id),
              ),
            )
            show(id)
            set({ ...data, message: undefined, summary: undefined })
          }}
        />
      )}
      {data && ready && page === 'refs' && (
        <>
          <div className="git-filter git-bar">
            <Input
              type="search"
              aria-label={t('findRef')}
              placeholder={t('findRef')}
              value={reference}
              onChange={(e) => search(e.target.value)}
            />
            <span className="git-count">{data.listInfo?.total ?? 0}</span>
            {dest && (
              <Button
                size="sm"
                disabled={busy}
                tooltip={dest.remote}
                onClick={() => change('fetch')}
              >
                <ArrowDown />
                {t('fetch')}
              </Button>
            )}
          </div>
          <div className="git-scroll">
            {(['heads', 'remotes', 'tags'] as const).map((key) => {
              const prefix = 'refs/' + key + '/'
              const list = refs?.filter(([, name]) => name.startsWith(prefix))
              const Icon = key === 'tags' ? Tag : key === 'heads' ? GitBranch : Cloud
              return list?.length ? (
                <section key={key}>
                  <div className="git-section">
                    {t(key)} <span className="git-count">{list.length}</span>
                  </div>
                  <VirtualRows rows={list}>
                    {([oid, name]) => (
                      <div key={name} className="git-row git-wrap">
                        <Icon
                          size={15}
                          data-git-tone={
                            key === 'tags'
                              ? 'accent'
                              : key === 'remotes'
                                ? 'info'
                                : name === 'refs/heads/' + data.headers.head
                                  ? 'success'
                                  : undefined
                          }
                        />
                        <bdi>{name.slice(prefix.length)}</bdi>
                        {name === 'refs/heads/' + data.headers.head && (
                          <span className="git-head">HEAD</span>
                        )}
                        <ActionTooltip label={oid}>
                          <code className="git-push secondary-text">{oid.slice(0, 9)}</code>
                        </ActionTooltip>
                        <Button
                          size="icon-xs"
                          aria-label={t('copyName')}
                          tooltip={t('copyName')}
                          onClick={() => copy(name.slice(prefix.length))}
                        >
                          <Copy />
                        </Button>
                        {key === 'heads' && (
                          <Button
                            size="icon-xs"
                            disabled={busy}
                            aria-label={t('rename')}
                            tooltip={t('rename')}
                            onClick={() => {
                              fail(undefined)
                              promptRef({
                                action: 'rename',
                                name: name.slice(prefix.length),
                                target: name,
                              })
                            }}
                          >
                            <Pencil />
                          </Button>
                        )}
                        {key !== 'remotes' && name !== 'refs/heads/' + data.headers.head && (
                          <Button
                            size="icon-xs"
                            disabled={busy}
                            aria-label={t('deleteRef')}
                            tooltip={t('deleteRef')}
                            onClick={() => {
                              fail(undefined)
                              promptRef({ action: 'deleteRef', name, target: oid })
                            }}
                          >
                            <Trash2 />
                          </Button>
                        )}
                        {key !== 'tags' &&
                          name !== 'refs/heads/' + data.headers.head &&
                          !name.endsWith('/HEAD') && (
                            <>
                              {(key === 'heads' || !data.tracked?.includes(name)) && (
                                <Button
                                  size="xs"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => change('switch', name)}
                                >
                                  {t('switch')}
                                </Button>
                              )}
                              {data.headers.head !== '(detached)' && oid !== data.headers.oid && (
                                <Button
                                  size="xs"
                                  tooltip={t('mergingInto') + ' ' + data.headers.head}
                                  disabled={busy}
                                  onClick={() => change('merge', name)}
                                >
                                  <GitMerge size={14} />
                                  {t('merge')}
                                </Button>
                              )}
                            </>
                          )}
                      </div>
                    )}
                  </VirtualRows>
                </section>
              ) : null
            })}
            {!refs?.length && <p className="git-notice">{t(reference ? 'noMatch' : 'empty')}</p>}
            {pager}
          </div>
          {data.headers.oid !== '(initial)' && (
            <div className="git-compose">
              <Input
                aria-label={t('name')}
                placeholder={t('name')}
                value={branch}

                disabled={busy}
                onChange={(e) => nameBranch(e.target.value)}
              />
              <Button
                variant="primary"
                disabled={busy || !branch.trim()}
                onClick={() => change('branch', branch.trim())}
              >
                <Plus />
                {t('branch')}
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  fail(undefined)
                  promptRef({ action: 'tag', target: data.headers.oid, name: '' })
                }}
              >
                <Tag />
                {t('newTag')}
              </Button>
            </div>
          )}
        </>
      )}
      {data && ready && page === 'stash' && (
        <div className="git-scroll">
          <div className="git-section">
            {t('stash')} <span className="git-count">{data.stash?.length ?? 0}</span>
          </div>
          <VirtualRows rows={data.stash ?? []}>
            {([oid, date], i) => (
              <div className="git-row git-wrap" key={oid + i}>
                <Archive size={15} />
                <code>{'stash@{' + i + '}'}</code>
                <ActionTooltip label={oid}>
                  <code className="secondary-text">{oid.slice(0, 9)}</code>
                </ActionTooltip>
                <time className="git-push">
                  {new Date(Number(date) * 1000).toLocaleString(locale)}
                </time>
              </div>
            )}
          </VirtualRows>
          {pager}
          {!data.stash?.length && <p className="git-notice">{t('empty')}</p>}
        </div>
      )}
    </main>
  )
}
function Project({ item }: { item: Item }) {
  return <Workspace key={item.path} project={item.path} />
}
export default manifest.contributes.slots.map((row) =>
  row.slot === 'resource.views' ? { ...row, view: Project } : row,
)
