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
  invoke(): Result
  delegate(provider: string, command: string, payload: unknown): Result
}
export interface ServerContext {
  root: string
  home: string
  readonly: boolean
  detached: boolean
  singleFile?: string
}
export type Call = (id: string, payload: unknown, version: number) => Promise<unknown>
export interface Provider {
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
    },
  ): Result
  reconcile?(active: { id: string; generation: string }[]): void
  dispose?(): void
}
export interface ServerModule {
  activate?(context: ServerContext): Result<Provider>
  execute?(command: string, payload: unknown, context: ServiceContext): Result
  verifyInstall?(input: {
    digest: string
    challenge: string
    root: string
    recovery: boolean
    /** Input is hidden by default. Enable echo only for non-sensitive confirmations. */
    prompt: (label: string, options?: { echo?: boolean }) => Promise<string>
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
