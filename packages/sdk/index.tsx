import {fromFileUri} from './core'
export * from './core'
import { passwordTarget } from '../contracts/keybindings.mjs'
import { usePluginSettings,useExtensionCatalog, type PluginDescriptor } from './catalog'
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
import { useExtensionActions,useExtensionEvents,requestSignal } from './capabilities'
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
export type ResourceIntent='open'|'preview'|'browse'|'edit'|'compare'|'reveal'
export type ResourcePresentation = {
  resource: string
  title: string
  instanceId: string
  mode: 'page' | 'embed' | 'preview'
  selector?: {
    label: string
    value: string
    options: { value: string; label: string }[]
  }
}

export type Item = {
  presentationContext?: ResourcePresentation
  presentationChain?: string[]

  intent?:ResourceIntent
  searchMode?:'deny'|'self'|'traverse'|'delegate'|{files?:string[];directories?:string[];projects?:true}
  location?:{line:number;column:number}
  /** Optional heading target for this navigation only. */
  fragment?: string
  /** Transient identifier for repeated jumps to the same heading. */
  navigationId?: string
  /** Transient file to reveal in a project viewer that declares linkFiles. */
  linkedFile?: Item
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
  resourceCapabilities?: Record<string, { version: number; options: Record<string, unknown> }>
  projectUri?: boolean
  hostedTree?: boolean
  mountUri?: string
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
  runtime?: 'server' | 'host' | 'isolated'
  externalOpen?: {page:string;command:string}
  description?: string
  toolkits?: string[]
  installed?: boolean
  pending?: boolean
  /** Single-purpose declarations from the installed manifest, independent of activation. */
  declarationGroup?: {
    kind: 'contracts' | 'ui.languages' | 'ui.themes' | 'ui.icons' | 'ui.fonts'
    count: number
  }
  hasGuide?: boolean
  guidePaths?: string[]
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
  id: string
  title: string
  version: string
  generation?: string
  active: boolean
  source?: string
  trustedCatalog?: boolean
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
  contractCatalog?: {
    contract: string; version: number; kind: string; selection?: string; group?: string
    providers: string[]; consumers: string[]; optional?: boolean; active?: string[]; error?: string
  }[]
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
  iconPaths?: Record<string,string>
  trustedText?: (text: string) => string
  /** Display hint only. The host verifies callers independently. */
  invokeBinding?: (id: string) => void
  /** Owner of the selected shell.root view. Does not grant access to actions. */
  shellOwner?: string
  resourceLinks?: boolean
  /** Active views can observe activity signals without input contents. */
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
  return s.registry.get(type + '.menu', { ...context, item }).filter(row =>
    !row.requiresProvider || s.contractCatalog?.some(d => d.contract === row.requiresProvider.contract &&
      d.version === row.requiresProvider.version && d.active?.includes(row.owner))
  ).map((row) => ({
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
export const parent = (p: string) => {
  const prefix=p.includes('/') ? p.slice(0,p.lastIndexOf('/')) || '/' : ''
  return p.startsWith('studio://resource/') && prefix.endsWith('!') ? prefix+'/' : prefix
}
export const pathJoin = (p: string, n: string) => (n.startsWith('/') || !p ? n : p.replace(/\/$/, '') + '/' + n)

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
export function canEmbedResource(studio: API, item: Item) {
  if (item.blocked || item.guarded || item.sourceBlob) return false
  const row = resolveViewer(studio, item).current
  return !!row && (row.viewerCapabilities?.embed ?? !item.dir)
}

// A result is scoped to this mounted view. The parent validates the selected value.
export function returnViewResult(value: unknown) {
  if (window.parent !== window && document.referrer) {
    window.parent.postMessage({ type: 'studio-view-result', value }, new URL(document.referrer).origin)
  }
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
  container,
  presentation,
  onSelectOption,
  children,
  onViewerChange,
}: React.PropsWithChildren<{
  item: Item
  container?: Item
  presentation?: ResourcePresentation
  onSelectOption?: (value: string) => void
  onViewerChange?: (next: Item) => void
}>) {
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
  const navigate = useResourceLink()
  // Keep link resolution relative to the real file even when its host displays a folder.
  const relay = (source: string, href: string) => {
    if (!container || !presentation || source !== item.path || !item.path.startsWith(container.path + '/') ||
        /^(?:[a-z]+:|\/|#)/i.test(href)) return navigate(source,href)
    const prefix = item.path.slice(container.path.lastIndexOf('/') + 1,item.path.lastIndexOf('/') + 1)
    navigate(container.path, prefix.split('/').map(encodeURIComponent).join('/') + href)
  }
  const chain = container ? [...(container.presentationChain ?? []), container.path] : item.presentationChain ?? []
  const active = {
    ...item,
    ...(current && { viewer: current.id, viewerOwner: current.owner }),
    presentationChain: chain,
    presentationContext: item.sourceBlob || item.guarded ? undefined : presentation ?? item.presentationContext,
  }
  const selectOption = (value: unknown) => {
    if (typeof value === 'string' && active.presentationContext?.selector?.options.some(o => o.value === value))
      onSelectOption?.(value)
  }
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
  if (item.blocked || chain.length > 8 || chain.includes(item.path)) return <>{children}</>
  return (
    <ResourceLink.Provider value={presentation ? relay : navigate}>
    <ViewerSelection.Provider value={change}>
      <Slot
        name="resource.views"
        first
        item={active}
        onViewResult={onSelectOption ? selectOption : undefined}
        select={current?.id}
        selectOwner={current?.owner}
      >
        {children}
      </Slot>
    </ViewerSelection.Provider>
    </ResourceLink.Provider>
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
    canCall: (id: string | { contract: string; version: number }, version?: number) => api('canCall', { id, version }) as Promise<boolean>,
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
// Project dictionaries must not change the meaning of a host approval.
export function TrustedText({children}: { children: React.ReactNode }) {
  const trusted = useStudio()?.trustedText
  return trusted ? <TranslationContext.Provider value={trusted}>{children}</TranslationContext.Provider> : <>{children}</>
}
export function useTrustedText() {
  const api = useStudio()
  const current = useTranslation()
  return api?.trustedText ?? current
}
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
export function useCapabilities(owner:string){
  const methods=useExtensionServices(),actions=useExtensionActions(),events=useExtensionEvents()
  const state=usePluginSettings(owner)
  const {registry}=useStudio()
  return {methods,actions,state,events,contributions:(slot:string,context:Context={})=>registry.get(slot,context)}
}
export function useResources(){
  const {api,root}=useStudio()
  const actions=useExtensionActions()
  return {
    search:(query:string,options:{scope?:string;content?:boolean}={},signal?:AbortSignal):Promise<Item[]>=>api('search',{query,...options},signal),
    open:(uri:string,intent:ResourceIntent='open')=>{
      const file=uri.startsWith('studio://file/')?fromFileUri(uri):uri
      const path=file.startsWith(root+'/')?file.slice(root.length+1):file
      return intent==='reveal'?actions.run({contract:'resource.reveal',version:1},{path}):actions.run({contract:'resource.open',version:1},{paths:[path],intent})
    },
    initialUri:(signal?:AbortSignal):Promise<string|null> => api('initialUri',{},signal),
    list:(target:{uri:string}|{project:string},cursor?:string,signal?:AbortSignal):Promise<ResourcePage> =>
      api('resource',{operation:'list',...target,payload:cursor?{cursor}:{}},signal),
    call:(operation:'stat'|'read'|'write'|'open',uri:string,payload:Record<string,unknown>={},signal?:AbortSignal):Promise<unknown> =>
      api('resource',{operation,uri,payload},signal),
  }
}
export {connectStudio,bindStudioEmbed,type EmbedCapability} from './overlay'
export {StudioEmbed,useEmbedRuntime,usePreviewChannel} from './embed'
export {usePopoverAnchor,useWorkbenchPopover} from './anchors'

export { getEmbedRuntime, installEmbedRuntime, type EmbedRuntime, type EmbedState } from './embed-runtime'
