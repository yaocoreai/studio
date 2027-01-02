export { resolveReference } from '../contracts/links.mjs'
import { createResourceId as generateResourceId } from '../contracts/forms.mjs'
/** Generate a UUID for persisted resource data, without long decimal runs. */
export const createResourceId: () => string = generateResourceId
import { formatResourceRange, filePath, fileUri, parseResource } from '../contracts/uri.mjs'
/** Encode a POSIX absolute path without granting file access. */
export const toFileUri: (path: string) => string = fileUri
/** Decode one file URI, rejecting traversal and encoded separators. */
export const fromFileUri: (uri: string) => string = filePath
/** Return the protocol and the untouched address. */
export const parseStudioUri: (uri: string) => { protocol: string; uri: string } = parseResource
export * from './files'
export { subscribe } from './subscriptions'
export { whileVisible } from './visibility'
export type Service = string | { contract: string; version: number }
export async function request<T = unknown>(
  op: string,
  args: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const token = document.querySelector<HTMLMetaElement>('meta[name=studio]')?.content
  if (!token) throw Error('Missing Studio frame')
  const response = await fetch('/api', {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: { 'X-Studio': token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, args }),
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error)
  return result.value
}
export function call<T = unknown>(id: Service, payload: unknown = {}, signal?: AbortSignal) {
  return request<T>('callService', { id, payload }, signal)
}

export interface AddressItem {
  path: string
  blocked?: boolean
  guarded?: boolean
  sourceBlob?: Blob
  mountUri?: string
  projectType?: string
  hostedTree?: boolean
  projectUri?: boolean
}
/** Resolve copy targets without reading file contents. Providers may supply their own URI. */
export function resourceAddress(item: AddressItem, root: string) {
  if (item.blocked || item.guarded || item.sourceBlob) return
  if (item.mountUri) return { uri: item.mountUri }
  if (item.path.startsWith('studio://')) return { uri: parseStudioUri(item.path).uri }
  const base = root.replace(/\/$/, '')
  const absolute = item.path.startsWith('/')
    ? item.path
    : item.path && item.path !== '.'
      ? base + '/' + item.path
      : root
  if (!absolute || (!root && !item.path.startsWith('/'))) return
  const relative = !root
    ? undefined
    : absolute === root
      ? '.'
      : absolute.startsWith(base + '/')
        ? absolute.slice(base.length + 1)
        : undefined
  let local: string
  try {
    local = toFileUri(absolute)
  } catch {
    return
  }
  const owner = item.projectType?.split(':')[0]
  const uri =
    owner && (item.hostedTree || item.projectUri)
      ? local.replace('studio://file/', 'studio://' + owner + '/')
      : local
  return { uri, absolute, relative }
}

/** Copy addresses only. Read the current workbench guide once per batch. */
export function aiInstructions(...uris: string[]) {
  if (!uris.length) throw Error('INVALID_URI')
  return [
    ...new Set(uris.map((uri) => parseStudioUri(uri).uri)),
    'studio extension skill studio',
  ].join('\n')
}

/** Editor offsets are UTF-16 and end-exclusive. Line numbers are one-based. */
export function fileSelection(uri: string, text: string, start: number, end: number) {
  fromFileUri(uri)
  const source = text.replace(/\r\n?/g, '\n')
  const point = (offset: number) => {
    const before = source.slice(0, offset)
    return { line: before.split('\n').length, column: offset - before.lastIndexOf('\n') }
  }
  const { line, column } = point(start)
  const last = point(end)
  const whole =
    start === end ||
    (column === 1 && (last.column === 1 || end === source.length || source[end] === '\n'))
  const endLine = whole && end > start && last.column === 1 ? last.line - 1 : last.line
  const range = whole
    ? { startLine: line, endLine }
    : { startLine: line, startColumn: column, endLine, endColumn: last.column }
  return { line, column, endLine, length: end - start, uri: formatResourceRange(uri, range) }
}

export {
  parseResourceRange,
  formatResourceRange,
  readTextRange,
  replaceTextRange,
} from '../contracts/uri.mjs'
export type { ResourceRange } from '../contracts/uri.mjs'
