import { basename, dirname, extname, resolve } from 'node:path'
import { check } from '../contracts/index.mjs'
import { logicalPath, resourceUri, encodeName } from '../contracts/links.mjs'
import { hash } from './files.mjs'
import { identifyProject } from './project-types.mjs'

const validName = (n) =>
  typeof n === 'string' && !!n && !['.', '..'].includes(n) && !/[\/\\\x00-\x1f]/.test(n)
const child = (path, name) => (path === '/' ? '' : path) + '/' + name
const member = (rows, name) => rows.find((x) => x.name === name && !x.guarded && !x.blocked)
export function mounts({ root, files, providers, plugins, readonly = false, idle = 120000 }) {
  const cache = new Map()
  const local = { list: (path) => files.list(path), read: (path) => files.read(path) }
  function choose(name) {
    const matches = providers().filter((p) => p.extension === extname(name).toLowerCase())
    check(matches.length < 2, 'AMBIGUOUS_PROVIDER')
    return matches[0]
  }
  async function config(parent, path, p) {
    check(validName(p.config), 'INVALID_DESCRIPTOR')
    const item = member(await parent.list(path), p.config)
    if (!item || item.dir) return
    const data = await parent.read(child(path, p.config))
    check(
      !data.protectedFields &&
        !data.encoding &&
        typeof data.text === 'string' &&
        data.text.length <= 65536,
      'PROTECTED_RESOURCE',
    )
    let value
    try {
      value = JSON.parse(data.text)
    } catch {
      return
    }
    if (!value || Array.isArray(value) || typeof value !== 'object' || value.version !== p.version)
      return
    if (!p.required?.every((k) => Object.hasOwn(value, k)) && p.required) return
    return { value, stamp: hash(data.text) }
  }
  function drop(key) {
    for (const [k, v] of [...cache].reverse())
      if (k === key || k.startsWith(key + '/')) {
        cache.delete(k)
        clearTimeout(v.timer)
        v.controller.abort()
        v.ready.then((x) => x.dispose?.()).catch(() => {})
      }
  }
  function touch(key, v) {
    clearTimeout(v.timer)
    v.timer = setTimeout(() => drop(key), idle)
    v.timer.unref()
  }
  async function walk(parent, path, rootEntry) {
    let current = rootEntry
    let prefix = '/'
    for (const part of path.split('/').filter(Boolean)) {
      check(current.dir, 'NOT_DIRECTORY')
      const next = member(await parent.list(prefix), part)
      check(next, 'NOT_FOUND')
      current = current.readOnly ? { ...next, readOnly: true } : next
      prefix = child(prefix, part)
    }
    return current
  }
  async function lookup(uri,searching=false) {
    const parts = logicalPath(uri)
    check(parts.length > 1, 'MOUNT_REQUIRED')
    let parent = local
    const ancestors = new Set()
    const trace = []
    for (let i = 0; i < parts.length - 1; i++) {
      const path = parts[i]
      const p = choose(path)
      check(p, 'PROVIDER_UNAVAILABLE')
      if(searching)check(['traverse','delegate'].includes(p.search),'SEARCH_DENIED')
      const entry =
        parent === local
          ? member(await parent.list(dirname(path)), basename(path))
          : await walk(parent, path, { dir: true, readOnly: !parent.writable })
      check(entry?.dir && !entry.readOnlyReason, 'INVALID_SOURCE')
      const descriptor = await config(parent, path, p)
      check(descriptor, 'INVALID_DESCRIPTOR')
      const key = resourceUri(parts.slice(0, i + 1)) + '!'
      let v = cache.get(key)
      if (v && (v.stamp !== descriptor.stamp || v.provider !== p)) {
        drop(key)
        v = null
      }
      if (!v) {
        const controller = new AbortController()
        const input = {
          config: descriptor.value,
          sourceUri: key.slice(0, -1),
          signal: controller.signal,
        }
        const ready = Promise.resolve().then(() => p.mount(input))
        v = { controller, ready, provider: p, stamp: descriptor.stamp }
        cache.set(key, v)
      }
      touch(key, v)
      let instance
      try {
        instance = await v.ready
      } catch (e) {
        drop(key)
        throw e
      }
      check(cache.get(key) === v && providers().includes(p), 'PROVIDER_UNAVAILABLE')
      check(typeof instance.identity === 'string' && instance.identity, 'MISSING_IDENTITY')
      const identity = p.id + ':' + instance.identity
      if (ancestors.has(identity)) {
        drop(key)
        throw Error('MOUNT_CYCLE')
      }
      ancestors.add(identity)
      trace.push({ provider: p.id, source: key.slice(0, -1) })
      const active = () =>
        check(!v.controller.signal.aborted && providers().includes(p), 'PROVIDER_UNAVAILABLE')
      const writable = !readonly && !entry.readOnly && !!p.write && !!instance.write
      parent = {
        id: p.id,
        searchMode:p.search??'self',
        async search(path,opts){
          active()
          check(p.search==='delegate'&&instance.search,'SEARCH_UNAVAILABLE')
          const hits=await instance.search(path,opts)
          active()
          check(Array.isArray(hits)&&hits.length<=100,'INVALID_OUTPUT')
          return hits.map(hit=>{
            const names=hit.split('/')
            check(names.length<=32&&names.every(validName),'INVALID_OUTPUT')
            return key+'/'+names.map(encodeName).join('/')
          })
        },
        writable,
        async list(dir) {
          active()
          const rows = await instance.list(dir)
          active()
          const seen = new Set()
          check(Array.isArray(rows) && rows.length <= 10000, 'INVALID_OUTPUT')
          return rows.map((r) => {
            check(validName(r.name) && !seen.has(r.name) && typeof r.dir === 'boolean', 'INVALID_OUTPUT')
            seen.add(r.name)
            return {
              name: r.name,
              dir: r.dir,
              readOnly: !writable || !!r.readOnly,
              guarded: !!r.guarded,
              blocked: !!r.blocked,
            }
          })
        },
        async read(path) {
          active()
          const result = await instance.read(path)
          active()
          check(
            (result.encoding === undefined || result.encoding === 'base64') &&
              typeof result.text === 'string' &&
              result.text.length <= 8388608 &&
              typeof result.revision === 'string' &&
              result.revision,
            'INVALID_OUTPUT',
          )
          const filtered = files.filter('file.afterRead', key + path, {
            text: result.text,
            editableText: writable,
            revision: result.revision,
          })
          if (result.encoding === 'base64') {
            const bytes = Buffer.from(result.text, 'base64')
            check(
              !filtered.protectedFields &&
                filtered.text === result.text &&
                bytes.toString('base64') === result.text &&
                files.filter('file.beforeExport', key + path, bytes).equals(bytes),
              'PROTECTED_RESOURCE',
            )
            return { ...filtered, encoding: 'base64', editableText: false }
          }
          return filtered
        },
        async write(path, body) {
          active()
          check(writable, 'READ_ONLY')
          check(
            typeof body.text === 'string' &&
              body.text.length <= 4194304 &&
              files.filter('file.beforeWrite', uri, body.text) === body.text,
            'FILTER_CHANGED',
          )
          const current = await this.read(path)
          check(
            !current.protectedFields && current.editableText && current.revision === body.revision,
            'VERSION_CONFLICT',
          )
          active()
          await instance.write(path, body.text, { revision: body.revision })
          return this.read(path)
        },
      }
    }
    return { parent, path: parts.at(-1), trace }
  }
  async function decorate(parent, row, path, uri) {
    const item = { ...row, ext: extname(row.name).toLowerCase(), path: uri, uri, provider: parent.id }
    const p = row.dir && !row.blocked && !row.guarded && choose(row.name)
    if (p && (await config(parent, path, p)))
      return {
        ...item,
        hostedTree: true,
        mountUri: uri + '!/',
        searchMode:p.search??'self',
        project: true,
        projectType: p.id + ':mount',
        presentation: 'package',
      }
    if (parent === local) return item
    return identifyProject(
      plugins()
        .filter((p) => p.active)
        .map((p) => ({ ...p, contributions: p.contributions?.filter((c) => !c.identify) })),
      {},
      item,
    )
  }
  return {
    async localItem(item) {
      if (!item.dir || item.guarded || item.blocked || !choose(item.name)) return item
      const path = resolve(root, item.path)
      try {
        const info = await decorate(local, item, path, resourceUri([path]))
        return info.mountUri ? { ...info, uri:info.mountUri, path: item.path } : item
      } catch (e) {
        return { ...item, mountError: e.message }
      }
    },
    async call(uri, operation, payload = {}) {
      const { parent, path, trace } = await lookup(uri,operation==='search'||operation==='searchPolicy')
      if(operation==='searchPolicy')return parent.searchMode
      if(operation==='search'){
        check(path==='/','INVALID_SCOPE')
        return parent.search(path,payload)
      }
      const current = await walk(parent, path, {
        name: basename(trace.at(-1).source),
        dir: true,
        readOnly: !parent.writable,
      })
      if (operation === 'stat' || operation === 'open') {
        const item = await decorate(parent, current, path, uri)
        return { ...item, ...(payload.trace ? { trace } : {}) }
      }
      if (operation === 'list') {
        check(current.dir, 'NOT_DIRECTORY')
        const rows = await parent.list(path)
        const entries = []
        for (const row of rows)
          entries.push(
            await decorate(
              parent,
              current.readOnly ? { ...row, readOnly: true } : row,
              child(path, row.name),
              uri.replace(/\/$/, '') + '/' + encodeName(row.name),
            ),
          )
        return entries
      }
      check(!current.dir, 'IS_DIRECTORY')
      if (operation === 'read') {
        const result = await parent.read(path)
        return current.readOnly ? { ...result, editableText: false } : result
      }
      check(operation === 'write' && !current.readOnly, 'READ_ONLY')
      return parent.write(path, payload)
    },
    reconcile() {
      const active = new Set(providers())
      for (const [key, entry] of cache) if (!active.has(entry.provider)) drop(key)
    },
    close() {
      for (const key of cache.keys()) drop(key)
    },
  }
}
