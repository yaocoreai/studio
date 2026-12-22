import { matches } from '../contracts/descriptors.mjs'
import { check, idPattern } from '../contracts/index.mjs'

export function extensionServices(getPlugins, invoke) {
  const registry = () => {
    const services = new Map()
    for (const plugin of getPlugins().filter((p) => p.active)) {
      for (const service of plugin.provides || []) {
        const id = plugin.id + '.' + service.id
        check(!services.has(id), "Duplicate service " + id)
        services.set(id, { plugin, service })
      }
    }
    return services
  }
  return {
    list: () =>
      [...registry()]
        .filter(([, r]) => !r.service.kind || r.service.kind === 'service')
        .map(([id, { plugin, service }]) => ({
          id,
          owner: plugin.id,
          title: service.title || id,
        })),
    async call(caller, id, payload) {
      const target = registry().get(id)
      check(target, "Service unavailable " + id)
      check(
        caller &&
          caller.active !== false &&
          (caller.id === target.plugin.id || caller.consumes?.includes(id)),
        "Unauthorized service call",
      )
      check(target.service.runtime !== 'view', 'VIEW_UNAVAILABLE')
      const { input, output } = target.service
      if (input) check(matches(input, payload), 'Invalid service input')
      const value = await invoke(target.plugin, {
        kind: 'service-call',
        command: target.service.command,
        payload,
      })
      if (output) check(matches(output, value), 'Invalid service output')
      return value
    },
  }
}

export function lifecycleRequest(kind, payload = {}) {
  return { kind: 'lifecycle', command: kind, payload }
}
