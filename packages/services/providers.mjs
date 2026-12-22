import { check, idPattern } from '../contracts/index.mjs'
import { identifyProject } from './project-types.mjs'

// Only use the program's built-in catalog. Installed packages never supply server code.
export function loadProvider(meta) {
  check(meta?.server && idPattern.test(meta.id), "Service unavailable")
  return import(new URL('../../dist/providers/' + meta.id + '.mjs', import.meta.url))
}

export async function serverProviders(catalog, opts) {
  const routes = new Map(),
    filters = []
  for (const meta of Object.values(catalog)) {
    if (!meta.server) continue
    const { endpoint, uploadHeader } = meta.server
    check(/^\/[a-z][a-z0-9-]*$/.test(endpoint) && !routes.has(endpoint), "Conflicting service path")
    const instance = (await loadProvider(meta)).activate(opts)
    const provider = { ...instance, id: meta.id, uploadHeader, active: false }
    routes.set(endpoint, provider)
    // Keep mandatory file guards installed even while the UI is unavailable.
    filters.push(...instance.filters)
  }
  function refresh(plugins) {
    for (const provider of routes.values()) {
      const owner = plugins.find((p) => p.id === provider.id && p.official && p.active)
      if (provider.active && (!owner || provider.generation !== owner.generation)) provider.dispose()
      provider.active = !!owner
      provider.generation = owner?.generation
      if (owner) provider.reconcile?.(
        plugins.filter((p) => p.active).map(({ id, generation }) => ({ id, generation })),
      )
    }
  }
  return { routes, filters, refresh }
}

export function projectMatcher(plugins, files) {
  return (item) => identifyProject(plugins, files, item)
}
