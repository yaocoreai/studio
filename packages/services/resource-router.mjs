import { check } from '../contracts/index.mjs'
import { filesystem } from './files.mjs'

// A storage provider supplies the complete synchronous port used by filters,
// CLI, previews, ranges and internal lookups. Views may add async middleware.
export function resourceRouter(providers, options, live = true) {
  const owners = [...providers.modules.values()].filter((p) => p.scheme === 'file')
  const cache = new Map()
  const local = (driver) => filesystem({ ...options, filters: providers.filters, driver })
  function resolve() {
    const selected = owners.filter(
      (p) => (!live || p.active) && (!options.fileSystemProvider || options.fileSystemProvider === p.id),
    )
    check(
      selected.length === 1 || (!owners.length && !options.fileSystemProvider),
      'FILESYSTEM_UNAVAILABLE',
    )
    const owner = selected[0]
    if (cache.get(owner)?.generation === owner?.generation && cache.has(owner)) return cache.get(owner)
    const port = owner?.storage
      ? owner.storage({
          local,
          root: options.root,
          readonly: !!options.readonly,
          filters: providers.filters,
        })
      : local()
    check(
      port && typeof port.read === 'function' && typeof port.list === 'function',
      'Invalid storage port',
    )
    const api = owner?.filesystem?.(port) ?? {
      stat: (path) => port.entry(path),
      list: (path, a) => port.listAsync(path, a?.metadata === true),
      read: (path, a) =>
        a?.previewStep === undefined
          ? port.read(path)
          : port.readPreview(path, a.previewStep, a.version),
      write: (path, a) => port.save({ ...a, path }),
      rename: (options) => port.rename(options),
      transfer: (options) => port.transfer(options),
    }
    const entry = { port, api, generation: owner?.generation }
    cache.set(owner, entry)
    return entry
  }
  const files = new Proxy(
    {},
    {
      get(_, key) {
        const { port } = resolve()
        if (key === 'driver') check(port.driver, 'This storage provider does not support disk transfers')
        const value = port[key]
        if (typeof value !== 'function') return value
        return (...args) => {
          const { port } = resolve()
          check(typeof port[key] === 'function', 'Unsupported storage operation')
          return port[key](...args)
        }
      },
    },
  )
  const middleware = providers.middleware ?? []
  function service() {
    const { api } = resolve()
    if (!middleware.length) return api
    return new Proxy(api, {
      get(target, op) {
        const fn = target[op]
        if (typeof fn !== 'function') return fn
        return async (...args) => {
          const hooks = middleware.filter((h) => h.operations.includes(op))
          for (const h of hooks) if (h.before) await h.before(op, args)
          let result = await fn.apply(target, args)
          for (const h of hooks.slice().reverse()) if (h.after) result = await h.after(op, result, args)
          return result
        }
      },
    })
  }
  return { files, service }
}
