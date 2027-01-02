// Public publisher API. Service calls and private endpoints receive different file capabilities.
type Data = Record<string, unknown>
type Result<T = unknown> = T | Promise<T>
export type Entry = Data & { path: string; name: string; dir: boolean }
export interface DocumentData {
  text: string
  revision: string
  editableText: boolean
  protectedFields?: boolean
}
export interface WriteRequest {
  path: string
  text?: string
  revision?: string
  directory?: boolean
  template?: Data
  returnRead?: boolean
}
export interface Files {
  list(path?: string): Entry[]
  stamp(path: string): string
  read(path: string): DocumentData
  save(data: WriteRequest): unknown
  overview(foldersOnly?: boolean): Promise<unknown>
}
export interface ProviderFiles extends Files {
  locate(
    path: string,
    write?: boolean,
    allowGuarded?: boolean,
  ): { p: string; managed: boolean; guard: unknown; protectedPath: unknown }
  snapshot(
    path: string,
    limit: number,
    guarded?: boolean,
    write?: boolean,
  ): {
    bytes: Uint8Array
    revision: string
    guard: unknown
    replace(bytes: Uint8Array, verify?: (staged: Uint8Array) => void): void
  }
  readPreview(path: string, step: number, expected?: string): Promise<DocumentData>
  createExclusive(path: string, bytes?: Uint8Array): void
  filter<T>(slot: Filter['slot'], path: string, value: T, context?: unknown): T
  applies(slot: string, path: string): boolean
  exportChunks(path: string): (bytes: Uint8Array) => Uint8Array
  search(
    q: string,
    options?: {
      scope?: string
      kind?: string
      suffix?: string
      details?: boolean
      mode?: 'resource' | 'filesystem'
    },
  ): Promise<unknown>
  rename(input: { path: string; name: string }): unknown
  transfer(input: { path: string; target: string; move?: boolean }): unknown
  remove(input: { path: string; directory: boolean }): unknown
  reference(path: string, write?: boolean): string
  publicView(path: string): unknown
  publish(args: Data): unknown
  removeReference(path: string, id: string): void
}
export type Reference = { id: string; preview?: string }
export type Filter = { match(path: string): boolean; order?: number } & (
  | {
      slot: 'file.reference'
      suffix: string
      limit: number
      encode(ref: Reference): string
      decode(value: unknown): Reference
    }
  | {
      slot:
        | 'file.guard'
        | 'file.afterRead'
        | 'file.beforeWrite'
        | 'file.beforeImport'
        | 'file.beforeExport'
      apply(path: string, value: unknown, context: unknown): unknown
      partial?: boolean
      guardsPartial?: boolean
      chunkSafe?: boolean
      /** Validate the entire UTF-8 stream without transforming it. Return true for each chunk and the final flush. */
      createRangeGuard?(path:string): (text:string, final:boolean)=>boolean
      createSavedGuard?(path:string): (text:string, final:boolean)=>boolean
    }
)
export interface ServiceContext {
  caller: string
  name: string
  readonly: boolean
  config: Data
  state: Data
  plugins: { id: string; title: string }[]
  files: Files & {
    importData(path: string, binary?: boolean): unknown
    exportData(path: string, body: string | Uint8Array, binary?: boolean): unknown
    checkNew(path: string): void
  }
  entries(slot: string): Data[]
  identify(item: Entry): unknown
  projectAt(path: string): unknown
  isProject(item: Entry): boolean
  setting(key: string): unknown
  invoke(options?: { resource: true }): Result
  delegate(provider: string, command: string, payload: unknown): Result
}
export interface ServerContext {
  pluginConfig?: Record<string,unknown>
  root: string
  home: string
  readonly: boolean
  detached: boolean
  singleFile?: string
}
export type Call = (id: string|{contract:string;version:number}, payload: unknown, version: number, expectedProvider?:string) => Promise<{provider:string;value:unknown}>
export interface FileSystemPort extends Files {
 entry(path:string):Entry
 listAsync(path:string,metadata?:boolean):Promise<Entry[]>
 readPreview(path:string,step:number,version?:string):DocumentData
 rename(options:Data):unknown
 transfer(options:Data):unknown
}
export interface FileSystemProvider {
 stat(path:string):Result<Entry>
 list(path:string,options?:{metadata?:boolean}):Result<Entry[]>
 read(path:string,options?:{previewStep?:number;version?:string}):Result<DocumentData>
 write(path:string,options:WriteRequest):Result
 rename(options:Data):Result
 transfer(options:Data):Result
}
export interface OriginLease {
  readonly origin: string
  mount(path:string, handler:(request:unknown,response:unknown,head?:Uint8Array)=>Result<void>):()=>void
  dispose():void
}
export interface RouteContext {
  readonly files:ProviderFiles
  origin(id:string):OriginLease
  ancestors():string[]
  provide(name:string, binding?:string, version?:number):((...args:any[])=>any)|undefined
  contract(id:string,version?:number):((payload:Data)=>Promise<unknown>)|undefined
}
export interface WorkerFiles extends Pick<ProviderFiles,'list'|'read'|'filter'> {
  locate(path:string): {p:string;managed:boolean}
  snapshot(path:string,limit:number): {bytes:Uint8Array;revision:string}
}
export interface WorkerContext extends Omit<RouteContext,'files'> {
  readonly files:WorkerFiles
}
/** The host supplies the validated command, payload and resource channel. */
export interface WorkerRequest {
  readonly kind: 'service-call'
  readonly command: string
  readonly payload: unknown
  readonly resourceChannel?: 'cli' | 'mcp'
}
export type WorkerMount = (input: {config: Data; sourceUri: string}) => Result<{
  identity: string
  list(path: string): Result<{name: string; dir: boolean; readOnly?: boolean; blocked?: boolean}[]>
  read(path: string): Result<{text: string; revision: string}>
  search?(path: string, options: Data): Result<string[]>
  write?(path: string, text: string, options: {revision: string}): Result
  dispose?(): Result<void>
}>
export interface WorkerProgress {
  signal?: AbortSignal
  onProgress?(progress: {index: number; bytes: number; size: number}): void
}
/** Request-scoped services check the owner, grants, effect and current project revision. */
export interface WorkerRequestContext {
  readonly root: string
  readonly signal: AbortSignal
  readonly tasks: {
    start(name: string, executable: string, args?: string[], cwd?: string): Promise<string>
    list(): string[]
    stop(name: string): boolean
  }
  readonly services: {
    call(id: string | {contract: string; version: number}, payload?: unknown, options?: WorkerProgress & {version?: number}): Promise<unknown>
  }
  readonly resources: {
    read(path: string): Promise<Pick<DocumentData, 'text' | 'revision'>>
    list(path: string): Promise<{name: string; dir: boolean}[]>
    previewFile(path: string): Promise<Pick<DocumentData, 'text' | 'revision'>>
    previewText(path: string, text: string): Promise<string>
    savedBytes(paths: string[], options?: WorkerProgress): Promise<({revision:string; executable:boolean; base64?:string; streamed?:boolean; stamp?:string} | null)[]>
    verifySaved(entries: {path:string;revision:string;stamp?:string}[], options?: WorkerProgress): Promise<boolean>
    checkWrites(paths: {path:string; remove:boolean}[]): Promise<boolean>
    exportTexts(paths: string[]): Promise<Pick<DocumentData, 'text' | 'revision'>[]>
  }
  readonly project: {
    list(base: string, folder?: string): Promise<{name:string; dir:boolean}[]>
    text(base: string, options?: {create?: boolean}): Promise<unknown>
    binary(base: string, save?: Data): Promise<unknown>
    verify(base: string, name: string, revision: string, text?: string): Promise<true | string>
  }
}
/** Return execute for scoped resources and invoke for explicit server services. */
export interface ServerWorker {
  execute?(request: WorkerRequest, context: WorkerRequestContext): Result
  invoke?:Provider['invoke']
  reconcile?(active:{id:string;generation:string}[]):Result<void>
  handle?(files:WorkerFiles,body:Uint8Array,upload:string|undefined,call:Call):Result
  host?:Omit<HostExtension,'bind'> & {bind?(context:WorkerContext):Result<void>}
  dispose?():Result<void>
}
export type ActivateWorker = (options:{root:string;pluginConfig:Data})=>Result<ServerWorker>
export interface HostExtension {
  bind?(context:RouteContext):Result<void>
  exports?:Record<string,(...args:any[])=>unknown>
  manage?(action:string,args:string[]):Result
  close?():void
}
export type StoragePort = ProviderFiles & FileSystemPort & {
 readonly driver?:object
 range(request:Data):Promise<unknown>
 metadata(path:string):{modified:number;size?:number}
 previewFile(path:string):{text:string;revision:string}
 previewText(path:string,text:string):string
 indexExcluded(name:string,directory:boolean,search?:boolean):boolean
 indexRulesKey():string
 writeTarget(path:string,directory?:boolean):string
 checkWrites(rows:{path:string;remove:boolean}[]):boolean
 savedBytes(paths:string[],options?:Data):Promise<unknown[]>
 verifySaved(entries:Data[],options?:Data):Promise<boolean>
}
export interface StorageContext {
 root:string
 readonly:boolean
 filters:Filter[]
 local(driver?:object):StoragePort
}
export interface FileMiddleware {
 operations:(keyof FileSystemProvider)[]
 order?:number
 before?(operation:keyof FileSystemProvider,args:unknown[]):Result<void>
 after?(operation:keyof FileSystemProvider,value:unknown,args:unknown[]):Result
}
export interface Provider {
 storage?(context:StorageContext):StoragePort
 middleware?:FileMiddleware[]
 filesystem?(port:FileSystemPort):FileSystemProvider
 host?:HostExtension
 search?(item:Entry,entries:Array<Pick<Entry,'name'|'dir'>>,request:{query:string;content:boolean}):Result<string[]>
  endpoint?: string
  requestLimit?: number
  uploadHeader?: string
  uploadLimit?: number
  filters?: Filter[]
  handle?(files: ProviderFiles, body: Uint8Array, upload: string | undefined, call: Call): Result
  invoke?(
    command: string,
    payload: unknown,
    caller: {
      id: string
      generation: string
      source: string
      namespace: string
      permissions: string[]
      consumes: string[]
      authorizations: {id: string; title: string}[]
    },
  ): Result
  reconcile?(active: { id: string; generation: string }[]): void
  dispose?(): void
}
export interface VerificationCapabilities {
 method:string
 interaction:'prompt'|'system'|'external'
 available:boolean
 methods:{id:string;title:string;available:boolean}[]
 revision?:string
}
export interface ServerModule {
  prepareHost?(): Result
  activate?(context: ServerContext): Result<Provider>
  execute?(command: string, payload: unknown, context: ServiceContext): Result
  capabilities?(options:{forVerification:boolean}):Result<VerificationCapabilities>
  verify?(input: {
    action:string
    details:string
    scope:string
    method?:string
    permissions:string[]
    capability:VerificationCapabilities
    valid():void
    signal?:AbortSignal
    digest: string
    challenge: string
    root: string
    recovery?: boolean
    /** Input is hidden by default. Enable echo only for non-sensitive confirmations. */
    prompt: (label: string, options?: { echo?: boolean; repeat?:string }) => Promise<string>
  }): Result<{ digest: string; challenge: string }>
}
export function defineServer<T extends ServerModule>(module: ServerModule & T): T
export function check(value: unknown, message?: string): asserts value
export function hash(data: string | Uint8Array): string
export function inside(base: string, path: string): boolean
export function userStudioHome(base?: string): string
/** UUID for generated resource data, without long runs of decimal digits. */
export function createResourceId(): string
export function formValues(
  schema: Data,
  uiSchema?: Data,
  input?: Data,
  name?: string,
  validate?: boolean,
): unknown
export function matchesResourceViewer(row: Data, context: Data, types: Data[]): boolean
export function keychain(
  id: string,
  slot: string,
  key?: string,
): { id: string; kind: 'keychain'; key: string }
export function privateStorage(
  roots: string[],
  directories?: string[],
): {
  exists(p: string): boolean
  json(p: string): unknown
  atomic(p: string, data: unknown): void
  stat(p: string): { size: number; isDirectory(): boolean; isFile(): boolean }
  canonical(p: string): string
  list(p: string): string[]
  mkdir(p: string): void
  create(p: string, bytes: Uint8Array): void
  read(p: string): Uint8Array
  append(p: string, bytes: Uint8Array): void
  remove(p: string): void
  rmdir(p: string): void
  commit(p: string, target: string): void
  reader(p: string): { read(buf: Uint8Array, offset: number): number; close(): void }
}

export { parseResourceRange, formatResourceRange, readTextRange, replaceTextRange } from '../contracts/uri.mjs'
export type { ResourceRange } from '../contracts/uri.mjs'

export const hostReader: Readonly<{
 realpathSync(path:string):string
 statSync(path:string):{isFile():boolean;isDirectory():boolean;size:number}
 readFileSync(path:string):Uint8Array
 readFileSync(path:string,encoding:'utf8'):string
 createReadStream(path:string):AsyncIterable<Uint8Array>
}>
export const idPattern: RegExp
export type SearchPolicy = 'deny'|'self'|'traverse'|'delegate'
export interface MountProvider {
 identity:string
 list(path:string):Promise<{name:string;dir:boolean;readOnly?:boolean;blocked?:boolean}[]>
 read(path:string):Promise<{text:string;revision:string}>
 write?(path:string,text:string,options:{revision:string}):Promise<void>
 search?(path:string,options:{query:string;content:boolean;limit:number}):Promise<string[]>
}

/** Return the standalone browser runtime for an application-owned script or nonce-authorized inline entry. */
export declare function embedRuntimeScript(): string
