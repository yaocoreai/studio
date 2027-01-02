import type { projectFiles } from '@studio/sdk/react'
import { bytes } from './media'
import { serviceBase, type RequestJSON, type Connection, type Source } from './remote'
const textPath = /\.(astro|ts|tsx|js|jsx|mjs|css|json|svg|md|mdx|html|scss|txt|yaml|yml)$/
export const segment = /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,127}$/
type Asset = { base64: string }
export type Sources = Record<string, string | Asset>
export const assetPath =
  /\.(png|jpe?g|gif|webp|avif|ico|bmp|woff2?|ttf|otf|eot|mp4|webm|mp3|wav|ogg|pdf)$/i
export const maxAsset = 8 * 1024 * 1024
export function encode(data: Uint8Array) {
  const parts = []
  for (let i = 0; i < data.length; i += 24576)
    parts.push(btoa(String.fromCharCode(...data.subarray(i, i + 24576))))
  return parts.join('')
}
// The SDK excludes native-source from site-scoped requests. Keep the site explicit
// for every Service read, including version checks and binary downloads.
export function themeReader(
  config: Connection,
  request: RequestJSON,
  themeId: string,
  signal: AbortSignal,
) {
  const base = serviceBase(config)
  async function read(path?: string, revision?: string, binary = false) {
    signal.throwIfAborted()
    const query = new URLSearchParams({ siteId: config.siteId, themeId })
    if (path && revision) {
      query.set('path', path)
      query.set('revision', revision)
      if (!binary) query.set('format', 'text')
    }
    const result = await request(
      {
        base,
        address: base + 'cms-theme/native-source?' + query,
        method: binary ? 'GET_BINARY' : 'GET',
        body: '',
      },
      signal,
    )
    if (result.status === 409) throw Error('stale')
    if (result.status !== 200) throw Error('failed')
    return result.text
  }
  async function json(path?: string, revision?: string) {
    const { data, error } = JSON.parse(await read(path, revision))
    if (
      error ||
      !data ||
      (data.siteId !== undefined && data.siteId !== config.siteId) ||
      (path && (data.path !== path || data.revision !== revision))
    )
      throw Error('stale')
    return data
  }
  return {
    async index(): Promise<Source> {
      const index = await json()
      if (!/^[a-f0-9]{64}$/.test(index.revision) || !Array.isArray(index.files))
        throw Error('invalid')
      return index
    },
    async text(path: string, revision: string): Promise<string> {
      const { text } = await json(path, revision)
      if (typeof text !== 'string') throw Error('invalid')
      return text
    },
    asset: (path: string, revision: string) => read(path, revision, true),
  }
}
export async function readSources(
  project: string,
  files: ReturnType<typeof projectFiles>,
  remote: ReturnType<typeof themeReader> | undefined,
  source: string,
  theme: string,
  signal: AbortSignal,
  assetsOnly = false,
  checkedIndex?: Source,
  revisions?: Map<string, string>,
) {
  const sources: Sources = {}
  let total = 0
  const add = (name: string, text: string | Asset) => {
    signal.throwIfAborted()
    if (!name.split('/').every((s) => segment.test(s)) || Object.keys(sources).length >= 2048)
      throw Error('invalid')
    if (Object.hasOwn(sources, name)) throw Error('invalid')
    if (typeof text !== 'string') {
      const size = atob(text.base64).length
      total += size
      if (!size || size > maxAsset || total > 24 * 1024 * 1024) throw Error('assetLimit')
    }
    sources[name] = text
  }
  if (source === 'remote-themes') {
    if (!remote) throw Error('invalid')
    const index = checkedIndex ?? (await remote.index())
    for (const row of index.files) {
      signal.throwIfAborted()
      if (assetsOnly && (!row.path.startsWith('assets/') || !assetPath.test(row.path))) continue
      if (!row.path.split('/').every((s) => segment.test(s))) throw Error('invalid')
      if ((row.kind === 'text' || row.editable) && textPath.test(row.path))
        add(row.path, await remote.text(row.path, index.revision))
      else if (row.kind === 'asset') {
        if (!assetPath.test(row.path)) throw Error('invalid')
        add(row.path, { base64: await remote.asset(row.path, index.revision) })
      }
    }
    if ((await remote.index()).revision !== index.revision) throw Error('stale')
  } else {
    const visit = async (prefix: string) => {
      const folder = 'themes/' + theme + '/' + prefix
      for (const row of await files.list(folder.slice(0, -1), signal)) {
        if (
          row.name.startsWith('.') ||
          ['node_modules', 'dist', 'benchmarks', 'mocks'].includes(row.name)
        )
          continue
        if (assetsOnly && !prefix && row.name !== 'assets') continue
        if (assetsOnly && !row.dir && !assetPath.test(row.name)) continue
        if (row.blocked || row.guarded || !segment.test(row.name)) throw Error('invalid')
        const name = prefix + row.name
        if (row.dir) await visit(name + '/')
        else if (textPath.test(name)) {
          const doc = await files.read(folder + row.name, signal)
          if (!doc.editableText || ('protectedFields' in doc && doc.protectedFields))
            throw Error('invalid')
          revisions?.set(name, doc.revision)
          add(name, doc.text)
        } else if (assetPath.test(name)) {
          const data = await bytes(project + '/' + folder + row.name, maxAsset, signal)
          add(name, { base64: encode(data) })
        }
      }
    }
    await visit('')
  }
  return sources
}
