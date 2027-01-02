import { check } from '../contracts/index.mjs'
import { filePath, fileUri } from '../contracts/uri.mjs'
import { logicalPath } from '../contracts/links.mjs'
import { resolve, relative, sep, extname } from 'node:path'
const mountedPath = (p) => p.startsWith('studio://resource/')
export async function searchResources(
  { files, mounted, root, identify, projectSearch, signal, local },
  query,
  options = {},
) {
  const { kind = '', suffix = '', mode = 'resource', details = false, content = false } = options
  let scope = options.scope ?? ''
  check(
    ['resource', 'filesystem'].includes(mode) &&
      typeof query === 'string' &&
      query.trim() &&
      query.length <= 512 &&
      typeof scope === 'string' &&
      typeof suffix === 'string',
    'INVALID_SEARCH',
  )
  if (scope.startsWith('studio://file/')) scope = filePath(scope)
  if (scope && !mountedPath(scope)) {
    const normalized = relative(root, resolve(root, scope))
    check(normalized !== '..' && !normalized.startsWith('..' + sep), 'OUTSIDE_ROOT')
    scope = normalized
  }
  const term = query.trim().toLowerCase().replaceAll('\\', '/')
  const ext = suffix.toLowerCase().replace(/^\./, '')
  const results = new Map(),
    seen = new Set(),
    queue = []
  let partial = false,
    reads = 0,
    total = 0
  const rank = (i) => (i.name.toLowerCase() === term ? 0 : i.name.toLowerCase().startsWith(term) ? 1 : 2)
  const filtered = (i) =>
    i.blocked || i.guarded || i.sourceBlob || files.indexExcluded(i.name, i.dir, true)
  const decorate = async (i) => mounted.localItem(identify(i))
  const list = async (path) =>
    mountedPath(path)
      ? mounted.call(path, 'list')
      : local
        ? local.list(path)
        : files.list(path, (name, dir) => files.indexExcluded(name, dir, true))
  const stat = async (path) =>
    mountedPath(path)
      ? mounted.call(path, 'stat')
      : decorate(local ? await local.stat(path) : files.entry(path))
  const read = (path) =>
    mountedPath(path) ? mounted.call(path, 'read') : local ? local.read(path) : files.read(path)
  const policy = (i) =>
    i.searchMode && typeof i.searchMode === 'object'
      ? 'delegate'
      : (i.searchMode ??
        (i.project && i.presentation === 'package' && mode === 'resource' ? 'self' : 'traverse'))
  const validateScope = async (dir) => {
    const path = mountedPath(dir) ? logicalPath(dir)[0] : dir
    const { managed } = files.locate(path)
    check(!managed, 'Cannot search environment directories')
    const local = relative(root, resolve(root, path))
    check(!local.startsWith('..' + sep) && local !== '..', 'OUTSIDE_ROOT')
    let cursor = ''
    for (const part of local.split(sep).filter(Boolean)) {
      cursor = cursor ? cursor + '/' + part : part
      const item = await stat(cursor)
      check(!filtered(item) && item.dir && !['deny', 'self'].includes(policy(item)), 'SEARCH_DENIED')
      if (item.mountUri) check(mountedPath(dir), 'SEARCH_DENIED')
      else if (policy(item) === 'delegate') check(cursor === local, 'SEARCH_DENIED')
    }
    if (mountedPath(dir)) {
      const rule = await mounted.call(dir, 'searchPolicy')
      check(rule !== 'delegate' || dir.endsWith('!/'), 'SEARCH_DENIED')
    }
  }
  async function match(item, delegated = false) {
    if (
      filtered(item) ||
      item.searchMode === 'deny' ||
      (ext && item.ext !== '.' + ext) ||
      (kind === 'file' && item.dir) ||
      (kind === 'openable' && item.dir && !item.project) ||
      (kind === 'directory' && (!item.dir || (mode === 'resource' && item.project))) ||
      (kind === 'project' && !item.project)
    )
      return
    const path = item.path
    const uri = item.uri ?? fileUri(resolve(root, path))
    if (seen.has(uri)) return
    seen.add(uri)
    let location
    if (content) {
      if (item.dir || item.size > 1048576 || reads++ >= 512) {
        if (!item.dir) partial = true
        return
      }
      const value = await read(path)
      if (
        value.protectedFields ||
        value.encoding ||
        typeof value.text !== 'string' ||
        value.text.includes('\0')
      )
        return
      const offset = value.text.toLowerCase().indexOf(term)
      if (offset < 0) return
      const before = value.text.slice(0, offset)
      location = { line: before.split('\n').length, column: offset - before.lastIndexOf('\n') }
    } else if (
      !delegated &&
      !path.toLowerCase().includes(term) &&
      !item.name.toLowerCase().includes(term)
    )
      return
    total++
    results.set(uri, { ...item, uri, ...(location ? { location } : {}) })
    if (results.size > 100) {
      const last = [...results.values()].sort((a, b) => rank(a) - rank(b)).at(-1)
      results.delete(last.uri)
    }
  }
  if (scope) await validateScope(scope)
  queue.push({ path: scope, item: scope ? await stat(scope) : undefined })
  const visited = new Set()
  for (let n = 0; n < queue.length; n++) {
    signal?.throwIfAborted()
    const { path, item } = queue[n]
    if (visited.has(path)) continue
    visited.add(path)
    try {
      const remote = mountedPath(path)
      const rule =
        item?.mountUri || (remote && path.endsWith('!/'))
          ? await mounted.call(path, 'searchPolicy')
          : item
            ? policy(item)
            : 'traverse'
      if (rule === 'deny' || rule === 'self') continue
      if (rule === 'delegate' && remote && path.endsWith('!/')) {
        const targets = await mounted.call(path, 'search', { query, content, limit: 100 })
        for (const uri of targets) {
          signal?.throwIfAborted()
          let ancestor = path,
            blocked = false
          for (const name of uri.slice(path.length).split('/').slice(0, -1)) {
            ancestor += name
            const parent = await stat(ancestor)
            if (filtered(parent) || parent.mountUri || policy(parent) !== 'traverse') {
              blocked = true
              break
            }
            ancestor += '/'
          }
          if (blocked) continue
          const found = await stat(uri)
          if (!filtered(found)) await match(found, true)
        }
        continue
      }
      const entries = await list(path)
      let selected
      if (rule === 'delegate' && typeof item?.searchMode === 'object') {
        const extensions = (key) => new Set((item.searchMode[key] ?? []).map((x) => x.toLowerCase()))
        const dirs = extensions('directories'),
          files = extensions('files')
        selected = new Set(
          entries
            .filter((row) => (row.dir ? dirs : files).has(extname(row.name).toLowerCase()))
            .map((row) => row.name),
        )
      } else if (rule === 'delegate') {
        const names = await projectSearch(
          item,
          entries.filter((i) => !filtered(i)).map(({ name, dir }) => ({ name, dir })),
          { query, content },
        )
        check(Array.isArray(names), 'INVALID_OUTPUT')
        selected = new Set(names)
      } else check(rule === 'traverse', 'INVALID_SEARCH_POLICY')
      for (const row of entries) {
        signal?.throwIfAborted()
        if (filtered(row)) continue
        const unmatched = selected && !selected.has(row.name)
        if (unmatched && !(row.dir && item?.searchMode?.projects === true)) continue
        const child = remote ? row : await decorate(row)
        if (unmatched && !(child.project && typeof child.searchMode === 'object' && child.searchMode)) continue
        const decision = policy(child)
        if (decision === 'deny') continue
        if (child.dir && ['traverse', 'delegate'].includes(decision)) {
          if (queue.length >= 1000) partial = true
          else queue.push({ path: child.mountUri ?? child.path, item: child })
        }
        try {
          await match(child)
        } catch {
          partial = true
        }
      }
    } catch (e) {
      signal?.throwIfAborted()
      partial = true
    }
    if (n % 10 === 0) await new Promise((done) => setImmediate(done))
  }
  const items = [...results.values()].sort((a, b) => rank(a) - rank(b))
  return details ? { items, partial, total } : items
}
