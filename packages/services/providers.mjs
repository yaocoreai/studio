import { check, idPattern } from '../contracts/index.mjs'
import { isProtectedSlot } from '../contracts/slot-policy.mjs'
import { identifyProject } from './project-types.mjs'

// Only load staged product modules. A user-installed manifest cannot supply server code.
export function loadProvider(meta) {
  check(
    (meta?.server || meta?.provides?.some((row) => row.runtime === 'server')) &&
      idPattern.test(meta.id),
    'Service unavailable',
  )
  return import(new URL('../../dist/providers/' + meta.id + '.mjs', import.meta.url))
}

// The build catalog is trusted. A manifest alone cannot register an executable.
export function catalogModules(catalog) {
  const modules = new Map()
  for (const owner of Object.values(catalog)) {
    if (!owner.provides?.some((row) => row.runtime === 'server')) continue
    check(idPattern.test(owner.id), 'Invalid service owner')
    const url = new URL('../../dist/providers/' + owner.id + '.mjs', import.meta.url)
    modules.set(owner.id, {
      id: owner.id,
      async execute(...args) {
        return (await import(url)).execute(...args)
      },
    })
  }
  return modules
}

export async function serverProviders(catalog, opts) {
  const owners = new WeakSet()
  const modules = new Map()
  const routes = new Map(),
    filters = []
  const reserved = new Set([
    '/api',
    '/install-review',
    '/control',
    '/instance',
    '/watch',
    '/pack',
    '/unpack',
    '/upload',
    '/download',
    '/archive',
  ])
  for (const meta of Object.values(catalog)) {
    const services = meta.provides?.some((row) => row.runtime === 'server')
    if (!services && !meta.server) continue
    const { id } = meta
    const module = await loadProvider(meta)
    if (meta.server?.verifier)
      check(typeof module.verifyInstall === 'function', 'Missing product verifier')
    if (services) check(typeof module.execute === 'function', 'Missing product service')
    const instance = (await module.activate?.(opts)) ?? {}
    const { endpoint, uploadHeader } = { ...meta.server, ...instance }
    const provider = {
      id,
      active: false,
      uploadHeader,
      invoke: instance.invoke?.bind(instance),
      dispose: instance.dispose?.bind(instance),
      reconcile: instance.reconcile?.bind(instance),
    }
    if (module.execute) provider.execute = module.execute
    if (endpoint !== undefined) {
      check(
        /^\/[a-z][a-z0-9-]*$/.test(endpoint) && !reserved.has(endpoint) && !routes.has(endpoint),
        'Conflicting service path',
      )
      check(
        typeof instance.handle === 'function' &&
          Number.isSafeInteger(instance.requestLimit) &&
          instance.requestLimit > 0 &&
          (uploadHeader === undefined ||
            (/^x-[a-z0-9-]+$/.test(uploadHeader) &&
              uploadHeader !== 'x-studio' &&
              Number.isSafeInteger(instance.uploadLimit) &&
              instance.uploadLimit >= 0)),
        'Invalid private endpoint',
      )
      Object.assign(provider, {
        handle: instance.handle.bind(instance),
        requestLimit: instance.requestLimit,
        uploadLimit: instance.uploadLimit,
      })
      routes.set(endpoint, provider)
    }
    check(
      provider.execute ||
        provider.handle ||
        instance.filters?.length ||
        meta.server?.verifier ||
        (Array.isArray(meta.server?.commands) &&
          meta.server.commands.length &&
          meta.server.commands.every((c) => typeof module[c] === 'function')),
      'Missing product service',
    )
    modules.set(id, provider)
    // Keep mandatory file guards installed even while a view is unavailable.
    for (const hook of instance.filters ?? []) {
      check(
        typeof hook.match === 'function' &&
          (hook.slot === 'file.reference'
            ? typeof hook.encode === 'function' && typeof hook.decode === 'function'
            : typeof hook.apply === 'function') &&
          isProtectedSlot(hook.slot),
        'Invalid file filter',
      )
      filters.push(hook)
    }
  }
  function refresh(plugins) {
    for (const provider of modules.values()) {
      const owner = plugins.find((p) => p.id === provider.id && owners.has(p) && p.active)
      if (provider.active && (!owner || provider.generation !== owner.generation))
        provider.dispose?.()
      provider.owner = owner
      provider.active = !!owner
      provider.generation = owner?.generation
      if (owner)
        provider.reconcile?.(
          plugins.filter((p) => p.active).map(({ id, generation }) => ({ id, generation })),
        )
    }
  }
  return { routes, modules, filters, refresh, bind: (owner) => owners.add(owner) }
}

export function projectMatcher(plugins, files) {
  return (item) => identifyProject(plugins, files, item)
}
