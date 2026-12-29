import { createResourceId as generateResourceId } from '../contracts/forms.mjs'
/** Generate a UUID for persisted resource data, without long decimal runs. */
export const createResourceId: () => string = generateResourceId
import { formatResourceRange, filePath, fileUri, parseResource } from '../contracts/uri.mjs'
/** Encode a POSIX absolute path without granting file access. */
export const toFileUri: (path: string) => string = fileUri
/** Decode one file URI, rejecting traversal and encoded separators. */
export const fromFileUri: (uri: string) => string = filePath
/** Return the protocol and the untouched address. */
export const parseStudioUri: (uri: string) => {protocol:string;uri:string} = parseResource
import { passwordTarget } from '../contracts/keybindings.mjs'
import { useExtensionCatalog, type PluginDescriptor } from './catalog'
export * from './catalog'
export * from './queries'
export * from './keybindings'
export {
  useExtensionActions,
  useOverlayLauncher,
  useOverlayForm,
  useExtensionEvent,
  useExtensionEvents,
  useExtensionContext,
  usePublicAction,
} from './capabilities'
import { requestSignal } from './capabilities'
import { LockKeyhole } from 'lucide-react'
import { EmptyState, ErrorState } from '../ui/empty-state'
import { currentText } from './i18n'
import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { matchesCondition, protectedOwner, Registry, type Context, type Contribution } from '../core'
export type { Context, Contribution }
// Internal channel. The receiving frame supplies the source path from its own props.
export const ResourceLink = createContext<((path: string, href: string) => void) | null>(null)
export function useResourceLink() {
  return useContext(ResourceLink) ?? forwardLink
}
function forwardLink(_path: string, href: string) {
  if (window.parent !== window && document.referrer && href && href.length <= 2048)
    window.parent.postMessage({ type: 'resource-link', href }, new URL(document.referrer).origin)
}
// A host may retain a mounted view. A viewer can opt out when its content is sensitive.
export const ViewRetention = createContext<((retain: boolean) => void) | null>(null)
// Every mounted child must agree to retention. Releasing a veto must not
// opt another sensitive child back in.
const retentionVetoes = new Set<symbol>()
export function useViewRetention(eligible: boolean) {
  useEffect(() => {
    if (eligible || window.parent === window || !document.referrer) return
    const origin = new URL(document.referrer).origin
    const veto = Symbol()
    const report = () => window.parent.postMessage(
      { type: 'view-retention', retain: retentionVetoes.size === 0 }, origin,
    )
    retentionVetoes.add(veto)
    if (retentionVetoes.size === 1) report()
    return () => {
      retentionVetoes.delete(veto)
      if (!retentionVetoes.size) report()
    }
  }, [eligible])
}
export type Item = {
  /** Optional heading target for this navigation only. */
  fragment?: string
  /** Transient identifier for repeated jumps to the same heading. */
  navigationId?: string
  name: string
  path: string
  dir: boolean
  ext: string
  /** Optional list metadata. Times are Unix milliseconds and size is in bytes. */
  modified?: number
  created?: number
  size?: number
  blocked?: boolean
  readOnly?: boolean
  projectUri?: boolean
  hostedTree?: boolean
  project?: boolean
  presentation?: 'package' | 'folder'
  projectState?:
    'directory' | 'resolved' | 'conflict' | 'denied' | 'incomplete' | 'unsupported' | 'unavailable'
  projectType?: string
  projectCandidates?: string[]
  projectPreference?: string
  projectReason?: 'preference' | 'manifest' | 'structure' | 'suffix'
  guarded?: boolean
  exportable?: boolean
  viewer?: string
  viewerOwner?: string
  toolbarInsets?: { left: number; right: number }
  sourceBlob?: Blob
  readOnlyReason?: string
}
export type Meta = {
  externalOpen?: {page:string;command:string}
  description?: string
  toolkits?: string[]
  installed?: boolean
  pending?: boolean
  hasGuide?: boolean
  installationScope?: 'global' | 'local' | 'custom'
  distribution?: 'official' | 'local' | 'community'
  shadowedGlobalVersion?: string
  packageName?: string
  tools?: { name: string; available: boolean }[]
  requires?: string[]
  permissions?: string[]
  services?: string[]
  origin?: string
  viewBundle?: string
  layout?: boolean
  id: string
  title: string
  version: string
  generation?: string
  active: boolean
  source?: string
  viewGrants?: string[]
  global?: boolean
  script?: string
  view?: string
  ext?: string
  contributes?: {
    keybindings?: {
      id: string
      title: string
      scope: string
      keys?: string
      primary?: string
      secondary?: string
      when?: string
      publicLauncher?: boolean
      palette?: boolean
    }[]
  }
  commands?: any[]
  contributions?: Contribution[]
}
export type Snapshot = {
  providerBindings?: Record<string,string>
  initialResource?: Item
  availableBindings?: string[]
  root: string
  home: string
  name: string
  version: string
  changed: string[]
  plugins: Meta[]
  canConnect?: boolean
  catalog?: PluginDescriptor[]
  discoveryStamp?: string
  discoveryConnected?: boolean
  askDiscovery?: boolean
  revision: string
  build: number
  devSession?: string
  styles?: number
  state: Context
  config: Context
  readonly: boolean
  debug: boolean
}
export type NoticeTone = 'info' | 'success' | 'warning' | 'error'
export type ShellEvent = { id: number } & (
  | { kind: 'notice'; message: string; tone?: NoticeTone; automatic?: boolean }
  | { kind: 'configSaved' | 'saveFailed'; message?: string }
)
export type API = Snapshot & {
  /** Display hint only. The host verifies callers independently. */
  invokeBinding?: (id: string) => void
  commandBridge?: boolean
  resourceLinks?: boolean
  /** Views granted activity.receive can observe activity signals without input contents. */
  onUserActivity: (listener: () => void) => () => void
  registry: Registry
  api: (op: string, args?: any, signal?: AbortSignal) => Promise<any>
  set: (key: string, v: any) => void
  configure: (key: string, v: any) => void
  navigate: (id: string) => void
  notice: (s: string, tone?: NoticeTone, automatic?: boolean) => void
  reload: (data?: Snapshot) => Promise<void>
  page: string
  run: (id: string, p?: any) => any
}
export function resourceCommands(
  s: API,
  target: Item,
  type: string,
  context: Context = {},
  readField?: (field: string) => Promise<string | undefined>,
) {
  const item = {
    ...target,
    type,
    ext: (target.ext || '').toLowerCase(),
    guarded: !!target.guarded,
    blocked: !!target.blocked,
    readOnly: !!(s.readonly || target.readOnly || target.blocked),
  }
  return s.registry.get(type + '.menu', { ...context, item }).map((row) => ({
    title: row.title,
    disabled: item.blocked || (item.readOnly && !!row.requiresWrite),
    run: () => s.run(row.command, item),
    children: row.actions?.map(
      (child: { title: string; command: string; condition?: Context }) => ({
        title: currentText(child.title).replace('{stem}', () =>
          item.ext ? item.name.slice(0, -item.ext.length) : item.name,
        ),
        disabled: !matchesCondition(child.condition, { ...context, item, readonly: !!s.readonly }),
        run: () => s.run(child.command, item),
      }),
    ),
    submenu: row.choices?.length
      ? {
          choices: row.choices,
          current: row.field && readField ? () => readField(row.field) : undefined,
          select: (value: string) => s.run(row.command, { ...item, value }),
        }
      : undefined,
  }))
}
export const ContextAPI = createContext<API>(null!)
/** Access shared workbench state, preferences and permission-checked operations. Never store secrets in shared state. */
export const useStudio = () => useContext(ContextAPI)
/**
 * Match each rendered contribution by its slot and ID in contributes.slots.
 * @example
 * export default definePlugin([{ slot: 'dashboard.widgets', id: 'outline', view: Card }])
 */
export const definePlugin = (rows: Contribution[]) => rows
/** Register while mounted. Use a plugin-qualified ID and release the handler on unmount. */
export function useCommand(id: string, fn: (payload: any) => any) {
  const { registry } = useStudio(),
    ref = useRef(fn)
  ref.current = fn
  useEffect(() => registry.command(id, (p) => ref.current(p)), [registry, id])
}
/** Bind a modifier shortcut to an existing command. */
export function useShortcut(key: string, id: string) {
  const { registry, run } = useStudio()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.isTrusted &&
        !e.defaultPrevented &&
        !e.isComposing &&
        !e.altKey &&
        !e.shiftKey &&
        !e.repeat &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === key &&
        !passwordTarget(e) &&
        registry.commands.has(id)
      ) {
        e.preventDefault()
        run(id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [key, id, registry, run])
}
type BoundaryProps = React.PropsWithChildren<{ path?: string; view: React.ElementType }>
class Boundary extends React.Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false }
  // Recover only a failed subtree. Remounting healthy views would discard local drafts.
  componentDidUpdate(previous: BoundaryProps, state: { failed: boolean }) {
    if (state.failed && (previous.path !== this.props.path || previous.view !== this.props.view)) {
      this.setState({ failed: false })
    }
  }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <ErrorState className="h-full" title={currentText("Plugin view failed to load")}>
        {currentText("Reopen this view.")}
      </ErrorState>
    ) : (
      this.props.children
    )
  }
}
/**
 * A single slot mounts one view. Use select and selectOwner to identify a contribution. Pass only public context.
 * @example
 * const s = useStudio()
 * const ctx = { data: { kind: 'outline' } }
 * const { current } = s.registry.resolve('demo.panel', ctx, s.config.slotAssociations)
 * return <Slot name="demo.panel" {...ctx} select={current?.id} selectOwner={current?.owner} />
 */
export function Slot({
  name,
  first = false,
  select,
  selectOwner,
  children,
  ...ctx
}: {
  name: string
  first?: boolean
  select?: string
  selectOwner?: string
  children?: React.ReactNode
  [k: string]: any
}) {
  const { registry, config } = useStudio()
  // A filtered content source can provide a read-only Blob to the final viewer.
  if (name === 'resource.views' && ctx.item && !ctx.item.dir && !ctx.item.sourceBlob) {
    const filter = registry.get('file.afterRead', ctx).find((row) => row.view && row[protectedOwner])
    if (filter) {
      const Transform = filter.view
      return (
        <Boundary key={filter.id + ':' + ctx.item.path} view={Transform}>
          <Transform {...ctx} requestedViewer={select} />
        </Boundary>
      )
    }
    if (ctx.item.guarded)
      return (
        <EmptyState icon={<LockKeyhole />}>
          {currentText("Encrypted · Enable the required access plugin")}
        </EmptyState>
      )
  }
  const single = registry.policies.get(name)?.mode === 'single'
  const chosen =
    single && !select && !ctx.item?.sourceBlob
      ? registry.resolve(name, ctx, config.slotAssociations).current
      : undefined
  const rows = (
    single && !select && !ctx.item?.sourceBlob ? (chosen ? [chosen] : []) : registry.get(name, ctx)
  ).filter(
    (x) =>
      x.view &&
      (!select || (x.id === select && (!selectOwner || x.owner === selectOwner))) &&
      (!ctx.item?.sourceBlob || (x[protectedOwner] && x[protectedOwner] === x.owner)),
  )
  if (!rows.length) return <>{children}</>
  return (
    <>
      {(first || single ? rows.slice(0, 1) : rows).map(({ view: View, id, owner }) => (
        <Boundary key={owner + ':' + id} path={ctx.item?.path} view={View}>
          <View {...ctx} />
        </Boundary>
      ))}
    </>
  )
}
/** Load asynchronous data. Forward the abort signal to cancel a superseded request. */
export function useData<T>(load: (signal: AbortSignal) => Promise<T>, deps: any[]) {
  const [data, setData] = useState<T>(),
    [error, fail] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    let live = true
    fail('')
    load(controller.signal).then(
      (v) => {
        if (live) setData(v)
      },
      (e) => {
        if (live) fail(e.message)
      },
    )
    return () => {
      live = false
      controller.abort()
    }
  }, deps)
  return { data, error }
}
export const baseName = (p: string) => p.split('/').pop()!
export const parent = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) || '/' : '')
export const pathJoin = (p: string, n: string) => (n.startsWith('/') || !p ? n : p.replace(/\/$/, '') + '/' + n)

export * from './files'
export * from './storage'
export * from './privacy'
export * from './project'
export * from './editor'
export * from './text-preview'

/** Resolve a contribution against the current resource and dispatch its declared command. */
export function useResourceActions(item: Item) {
  const studio = useStudio()
  const type = item.project ? 'project' : item.dir ? 'folder' : 'file'
  return studio.registry.get(type + '.menu', { item }).map((row) => ({
    title: row.title,
    icon: row.icon,
    run: () => studio.run(row.command, item),
    disabled: !!row.disabled,
  }))
}
/**
 * List matches before selection. Use resolveViewer to find the current viewer.
 * @example
 * const providers = useResourceProviders(item)
 */
export function useResourceProviders(item: Item) {
  return useStudio().registry.get('resource.views', { item })
}
/**
 * Classify a resource by its physical kind and active project declarations. No file contents are read.
 * @example
 * const kind = resourceKind(useStudio(), item)
 * // list returns item.projectState, item.projectType and item.projectCandidates.
 */
export function resourceKind(s: Pick<API, 'registry'>, item: Pick<Item, 'dir' | 'ext'>) {
  if (!item.dir) return 'file'
  return s.registry.get('project.types', { item }).length ? 'project' : 'directory'
}
// Tabs and embedded windows use the same viewer selection and privacy pipeline.
/**
 * Localized viewer capabilities. The declaration never grants file permissions.
 * @example
 * const summary = viewerSummary(resolveViewer(useStudio(),item).current)
 */
export function viewerSummary(row?: { [key: string]: any }) {
  const c = row?.viewerCapabilities
  if (!c) return ''
  return [
    c.preview && currentText("Preview"),
    c.edit && currentText("Edit"),
    c.convert && currentText("Convert a copy"),
    c.export && currentText("Export file"),
  ]
    .filter(Boolean)
    .join(' / ')
}
export const ViewerSelection = createContext<((owner: string, id: string) => void) | null>(null)
/**
 * Return the current viewer and choices. A temporary choice takes precedence over the default. Protected resources offer no switch.
 * @example
 * const { current, choices, label } = resolveViewer(useStudio(), item)
 * const names = choices.map(label)
 */
export function resolveViewer(s: API, item: Item) {
  const result = s.registry.resolve('resource.views', { item }, s.config.slotAssociations, {
    id: item.viewer,
    owner: item.viewerOwner,
  })
  if (
    item.guarded ||
    item.sourceBlob ||
    item.blocked ||
    s.registry.get('file.afterRead', { item }).some((r) => r.view && r[protectedOwner])
  )
    return {
      ...result,
      choices: [],
      reason: 'unavailable',
      diagnostics: ['protected'],
      current: undefined,
      preferred: undefined,
      automatic: undefined,
    }
  if (item.projectState === 'conflict')
    return { ...result, reason: 'conflict', diagnostics: ['projectConflict'] }
  return result
}
/**
 * Request a view change on a user gesture. The parent checks focus, eligible viewers and unsaved edits.
 * @example
 * const { choices } = resolveViewer(useStudio(), item)
 * return choices.map(({ owner, id }) => (
 *   <Button key={owner + ':' + id} onClick={() => requestViewer(owner, id)}>{id}</Button>
 * ))
 */
export function requestViewer(owner: string, id: string) {
  if (window.parent !== window && document.referrer)
    window.parent.postMessage(
      { type: 'choose-viewer', owner, id },
      new URL(document.referrer).origin,
    )
}
/**
 * Tabs and embedded windows share filtering and viewer selection. Without onViewerChange, switching stays local.
 * @example
 * return <ResourceView key={item.path} item={item} onViewerChange={setItem} />
 */
export function ResourceView({
  item,
  children,
  onViewerChange,
}: React.PropsWithChildren<{ item: Item; onViewerChange?: (next: Item) => void }>) {
  const s = useStudio()
  const [local, set] = useState<Item>()
  const target =
    local?.path === item.path && local.dir === item.dir && local.projectType === item.projectType
      ? { ...item, viewer: local.viewer, viewerOwner: local.viewerOwner }
      : item
  const pinned = useRef<Item | undefined>(undefined)
  const dirty = Object.keys(s.state).some(
    (k) => s.state[k] && (k === 'dirty:' + item.path || k.startsWith('dirty:' + item.path + '/')),
  )
  const { choices, current } = resolveViewer(
    s,
    dirty && pinned.current?.path === item.path
      ? { ...target, viewer: pinned.current.viewer, viewerOwner: pinned.current.viewerOwner }
      : target,
  )
  const active = current ? { ...item, viewer: current.id, viewerOwner: current.owner } : item
  useEffect(() => {
    pinned.current = active
  }, [item.path, current?.id, current?.owner])
  function change(owner: string, id: string) {
    if (!choices.some((r) => r.owner === owner && r.id === id)) return
    if (dirty) return s.notice("Save changes first", 'warning')
    const next = { ...item, viewer: id, viewerOwner: owner }
    if (onViewerChange) onViewerChange(next)
    else set(next)
  }
  if (item.blocked) return <>{children}</>
  return (
    <ViewerSelection.Provider value={change}>
      <Slot
        name="resource.views"
        first
        item={active}
        select={current?.id}
        selectOwner={current?.owner}
      >
        {children}
      </Slot>
    </ViewerSelection.Provider>
  )
}
/** Write text with browser clipboard permission and a user gesture. Handle denial. */
export async function copyText(text: string) {
  await navigator.clipboard.writeText(text)
}
// Ask the embedding resource host to copy its own path. No text crosses this channel.
export async function copyResourcePath(): Promise<void> {
  if (window.parent === window || !document.referrer || !navigator.userActivation?.isActive)
    throw Error('Resource copy unavailable')
  const origin = new URL(document.referrer).origin
  const { port1, port2 } = new MessageChannel()
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(Error('Resource copy timed out')), 2000)
      port1.onmessage = (e) => {
        clearTimeout(timeout)
        if (e.data === true) resolve()
        else reject(Error('Resource copy denied'))
      }
      window.parent.postMessage({ type: 'copy-resource-path' }, origin, [port2])
    })
  } finally {
    port1.close()
  }
}
export function confirmAction(message: string) {
  return window.confirm(message)
}

type ServiceResult<K extends string> = K extends keyof StudioServices
  ? StudioServices[K]['output']
  : unknown
type ServiceArgs<K extends string> = K extends keyof StudioServices
  ? [payload: StudioServices[K]['input'], options?: CallOptions]
  : [payload?: unknown, options?: CallOptions]
type CallOptions = { signal?: AbortSignal; timeout?: number; version?: number }
/**
 * Call a declared service via the host. Check canCall before optional operations.
 * @example
 * const services = useExtensionServices()
 * const checkName = (name: string) => services.call('demo.validate-name', name)
 */
export function useExtensionServices() {
  const catalog = useExtensionCatalog()
  const { api } = useStudio()
  return {
    describe: (id: string) => catalog.services().find((s) => s.id === id),
    list: () => api('services'),
    callContract: (contract: string, version: number, payload: unknown, signal?: AbortSignal): Promise<unknown> =>
      api('callService', {id: {contract, version}, payload}, signal),
    has: (id: string) => catalog.services().some((r) => r.id === id && r.active),
    canCall: (id: string, version?: number) => api('canCall', { id, version }) as Promise<boolean>,
    call: async <K extends string>(id: K, ...args: ServiceArgs<K>): Promise<ServiceResult<K>> => {
      const [payload, options = {}] = args
      const controlled = options.timeout === 0 && !!options.signal
      const signal = controlled ? options.signal! : requestSignal(options)
      try {
        return (await api(
          'callService',
          { id, payload, version: options.version, ...(controlled ? { controlled: true } : {}) },
          signal,
        )) as ServiceResult<K>
      } catch (e) {
        if (signal.aborted)
          throw Error(signal.reason?.name === 'TimeoutError' ? 'TIMEOUT' : 'ABORTED')
        throw e
      }
    },
  }
}

export { defaultLanguages } from './i18n'
import { TranslationContext } from './translation-context'
/**
 * Resolve a message using the active language dictionary.
 * @example
 * const t = useTranslation()
 */
export function useTranslation() {
  return useContext(TranslationContext)
}

export { currentText, setCurrentLanguage } from './i18n'


export type ResourceNode = {
  id:string
  label:string
  uri:string
  expandable:boolean
  openable:boolean
}
export type ResourcePage = {items:ResourceNode[];nextCursor?:string}
/** Access the active resource provider with the current view's grants. */
export function useResources(){
  const {api}=useStudio()
  return {
    initialUri:(signal?:AbortSignal):Promise<string|null> => api('initialUri',{},signal),
    list:(target:{uri:string}|{project:string},cursor?:string,signal?:AbortSignal):Promise<ResourcePage> =>
      api('resource',{operation:'list',...target,payload:cursor?{cursor}:{}},signal),
    call:(operation:'stat'|'read'|'write'|'open',uri:string,payload:Record<string,unknown>={},signal?:AbortSignal):Promise<unknown> =>
      api('resource',{operation,uri,payload},signal),
  }
}

/** Resolve copy targets without reading file contents. Providers may supply their own URI. */
export function resourceAddress(item: Item, root: string) {
  if (item.blocked || item.guarded || item.sourceBlob) return
  if (item.path.startsWith('studio://')) return { uri: parseStudioUri(item.path).uri }
  const base = root.replace(/\/$/, '')
  const absolute = item.path.startsWith('/') ? item.path : item.path && item.path !== '.' ? base + '/' + item.path : root
  if (!absolute || (!root && !item.path.startsWith('/'))) return
  const relative = !root ? undefined : absolute === root ? '.' : absolute.startsWith(base + '/') ? absolute.slice(base.length + 1) : undefined
  let local: string
  try { local = toFileUri(absolute) } catch { return }
  const owner = item.projectType?.split(':')[0]
  const uri = owner && (item.hostedTree || item.projectUri) ? local.replace('studio://file/', 'studio://' + owner + '/') : local
  return { uri, absolute, relative }
}

/** Copy addresses only. Read the current workbench guide once per batch. */
export function aiInstructions(...uris: string[]) {
  if (!uris.length) throw Error('INVALID_URI')
  return [...new Set(uris.map(uri => parseStudioUri(uri).uri)), 'studio extension skill studio'].join('\n')
}

/** Editor offsets are UTF-16 and end-exclusive. Line numbers are one-based. */
export function fileSelection(uri: string, text: string, start: number, end: number) {
  fromFileUri(uri)
  const source = text.replace(/\r\n?/g, '\n')
  const point = (offset:number) => {
    const before=source.slice(0,offset)
    return {line:before.split('\n').length,column:offset-before.lastIndexOf('\n')}
  }
  const {line,column}=point(start)
  const last=point(end)
  const whole = start === end || (column===1 && (last.column===1 || end===source.length || source[end]==='\n'))
  const endLine = whole && end>start && last.column===1 ? last.line-1 : last.line
  const range = whole ? {startLine:line,endLine} : {startLine:line,startColumn:column,endLine,endColumn:last.column}
  return {line,column,endLine,length:end-start,uri:formatResourceRange(uri,range)}
}

export { parseResourceRange, formatResourceRange, readTextRange, replaceTextRange } from '../contracts/uri.mjs'
export type { ResourceRange } from '../contracts/uri.mjs'
