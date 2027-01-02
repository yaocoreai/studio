import { hostRecord, pinnedModule, orderProviders } from './host-profile.mjs'
import { approvedServer, workerConsent } from './server-consent.mjs'
import { serverWorker } from './server-worker.mjs'
import { check, idPattern } from '../contracts/index.mjs'
import { isProtectedSlot } from '../contracts/slot-policy.mjs'
import { identifyProject } from './project-types.mjs'

// Only the user-selected, digest-pinned profile or the distribution may provide in-process code.
export function loadProvider(meta) {
  if (hostRecord(meta)) return pinnedModule(meta)
  check(meta?.runtime !== 'server' && meta?.runtime !== 'host', 'Unapproved host')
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
    if (owner.runtime === 'server') continue
    if (!owner.provides?.some((row) => row.runtime === 'server')) continue
    check(idPattern.test(owner.id), 'Invalid service owner')

    modules.set(owner.id, {
      id: owner.id,
      async execute(...args) {
        return (await loadProvider(owner)).execute(...args)
      },
    })
  }
  return modules
}

export async function serverProviders(catalog, opts, dormant = new Set()) {
  const owners = new WeakSet()
  const modules = new Map()
  const routes = new Map(),
    filters = [],
    middleware = []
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
  for (const meta of orderProviders(catalog)) {
    if (meta.runtime === 'server') continue
    const services = meta.provides?.some((row) => row.runtime === 'server')
    if (!services && !meta.server) continue
    const { id } = meta
    // A disabled CLI host must not be imported just to serve its replacement.
    // Only defer route hosts. Filesystem hooks and trust infrastructure stay eager.
    if (
      dormant.has(id) &&
      meta.server?.namespace &&
      !meta.server.filesystem &&
      !meta.server.verifier &&
      !meta.server.commands &&
      !meta.contributions?.some((c) => isProtectedSlot(c.slot))
    ) {
      const endpoint = meta.server.endpoint
      const provider = {
        id,
        active: false,
        namespace: meta.server.namespace,
        host: {
          async bind(ctx) {
            const generation = provider.generation
            const isolated = await serverProviders(
              { [id]: meta },
              {
                ...opts,
                workspaceSources: opts.workspaceSources?.filter((p) => p.executableConfig),
              },
            )
            const loaded = isolated.modules.get(id)
            if (!provider.active || generation !== provider.generation) {
              loaded.dispose?.()
              return
            }
            check(loaded.host && !isolated.filters.length, 'Invalid route host')
            const { active, ...methods } = loaded
            Object.assign(provider, methods)
            return provider.host.bind?.(ctx)
          },
        },
      }
      if (endpoint) {
        check(!reserved.has(endpoint) && !routes.has(endpoint), 'Conflicting service path')
        routes.set(endpoint, provider)
      }
      modules.set(id, provider)
      continue
    }
    const module = await loadProvider(meta)
    if (meta.server?.verifier)
      check(
        typeof module.verify === 'function' && typeof module.capabilities === 'function',
        'Missing product verifier',
      )
    if (services) check(typeof module.execute === 'function', 'Missing product service')
    const settings = opts.workspaceSources?.find((p) => p.executableConfig)?.config
    const instance =
      (await module.activate?.({
        ...opts,
        pluginConfig: settings?.[id] ?? {},
      })) ?? {}
    if (meta.server?.filters)
      for (const stage of ['guard', 'afterRead', 'beforeWrite', 'beforeImport', 'beforeExport'])
        check(
          instance.filters?.some((h) => h.slot === 'file.' + stage),
          'Missing required filter: ' + stage,
        )
    if (meta.server?.filesystem)
      check(typeof instance.storage === 'function', 'Missing primary filesystem')
    const { endpoint, uploadHeader } = { ...meta.server, ...instance }
    const provider = {
      id,
      active: false,
      storage: instance.storage?.bind(instance),
      filesystem: instance.filesystem?.bind(instance),
      scheme: meta.server?.filesystem,
      search: instance.search,
      host: instance.host,
      namespace: meta.server?.namespace,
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
      (provider.scheme && (provider.storage || typeof provider.filesystem === 'function')) ||
        (provider.host &&
          (typeof provider.host.bind === 'function' ||
            (idPattern.test(provider.namespace) && typeof provider.host.manage === 'function'))) ||
        provider.execute ||
        provider.handle ||
        instance.middleware?.length ||
        instance.filters?.length ||
        meta.server?.verifier ||
        (Array.isArray(meta.server?.commands) &&
          meta.server.commands.length &&
          meta.server.commands.every((c) => typeof module[c] === 'function')),
      'Missing product service',
    )
    modules.set(id, provider)
    for (const layer of instance.middleware ?? []) {
      check(
        Array.isArray(layer.operations) &&
          layer.operations.length &&
          (typeof layer.before === 'function' || typeof layer.after === 'function'),
        'Invalid middleware',
      )
      middleware.push(layer)
    }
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
  const workers = new WeakSet()
  function registerWorker(row, settings = {}, scope = opts.root) {
    const consent = workerConsent(row, scope)
    const provider = serverWorker(row, { root: opts.root, pluginConfig: settings }, consent.allowed)
    provider.consent = consent
    provider.directory = row.path
    const endpoint = row.meta.server.endpoint
    if (endpoint) {
      check(
        !reserved.has(endpoint) && !routes.has(endpoint) && endpoint === '/' + row.id,
        'Use an owner-specific endpoint',
      )
      routes.set(endpoint, provider)
    }
    workers.add(row)
    modules.set(row.id, provider)
    return provider
  }
  for (const source of opts.workspaceSources ?? []) {
    const row = source.row
    if (row?.meta?.runtime !== 'server') continue
    check(
      process.platform !== 'win32' &&
        !opts.readonly &&
        !opts.preview &&
        !opts.detached &&
        !opts.dryRun &&
        row.source === 'npm' &&
        row.hash &&
        approvedServer(source) &&
        !modules.has(row.id),
      'Server grant required',
    )
    const settings = opts.workspaceSources.find((s) => s.executableConfig)?.config
    registerWorker(row, settings?.[row.id] ?? {})
  }
  function refresh(plugins) {
    for (const provider of modules.values()) {
      const owner = plugins.find((p) => p.id === provider.id && owners.has(p) && p.active)
      if (provider.active && (!owner || provider.generation !== owner.generation)) {
        provider.host?.close?.()
        provider.dispose?.()
      }
      provider.owner = owner
      provider.active = !!owner
      provider.generation = owner?.generation
      if (owner)
        provider.reconcile?.(
          plugins.filter((p) => p.active).map(({ id, generation }) => ({ id, generation })),
        )
    }
  }
  return {
    routes,
    modules,
    filters,
    refresh,
    middleware: middleware.sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    bindWorker(owner, row) {
      const existing = modules.get(row.id)
      const scope = row.preview ? opts.root : ''
      if (
        existing?.directory !== row.path ||
        existing?.consent?.binding !== workerConsent(row, scope).binding
      ) {
        if (existing) {
          check(existing.consent, 'Conflicting server ownership')
          existing.host.close()
          existing.active = false
          for (const [path, provider] of routes) if (provider === existing) routes.delete(path)
        }
        registerWorker(row, {}, scope)
      }
      owners.add(owner)
    },
    worker: (row) => workers.has(row),
    bind: (owner) => owners.add(owner),
  }
}

export function projectMatcher(plugins, files) {
  return (item) => identifyProject(plugins, files, item)
}
