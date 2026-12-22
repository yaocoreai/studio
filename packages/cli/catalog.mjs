import { descriptor, grantedHostServices } from '../contracts/descriptors.mjs'
import { contributions } from '../contracts/contributions.mjs'
import { check } from '../contracts/index.mjs'
import { exists, json } from '../services/files.mjs'
import { join } from 'node:path'
export function interfaces(runtime, base, kind, id) {
  if (['sdk', 'ui'].includes(kind)) {
    const rows = json(join(base, 'dist/reference.json'))[kind]
    return id ? rows.filter((r) => r.name === id) : rows
  }
  if (['service', 'action', 'event', 'context'].includes(kind)) {
    const row = interfaces(runtime, base, kind + 's').find((r) => r.id === id)
    check(row, 'Unknown capability')
    return row
  }
  const builtins = runtime.official()
  const rows = runtime
    .inspect((r) => r.type === 'plugin')
    .filter((r) => r.type === 'plugin' && !r.removed)
  const defaults = json(join(base, 'presets/default.json'))
  const official = Object.values(builtins).map((m) => ({
    ...m,
    active:
      rows.find((r) => r.id === m.id)?.active ?? (!exists(runtime.lock) && defaults.includes(m.id)),
  }))
  const plugins = [
    ...official,
    ...rows
      .filter((r) => r.source === 'npm' && r.meta)
      .map((r) => ({
        ...r.meta,
        active: r.active,
        permissions: r.permissions,
        services: grantedHostServices(r.meta, r.permissions),
        contributions: contributions(
          r.meta,
          official.filter((p) => p.active),
        ),
      })),
  ]
  const list = plugins.filter((p) => !id || id === p.id).map(descriptor)
  check(!id || list.length, 'Unknown plugin')
  if (kind === 'interfaces') return id ? list[0] : list
  check(
    [
      'slots',
      'actions',
      'events',
      'contexts',
      'services',
      'commands',
      'keybindings',
      'settings',
    ].includes(kind),
    'Unknown reference',
  )
  const items = list.flatMap((p) =>
    p[kind === 'slots' ? 'exposedSlots' : kind].map((r) => ({
      ...r,
      owner: p.id,
      active: p.active,
      ...(['services', 'actions', 'events', 'contexts', 'commands'].includes(kind)
        ? { id: p.id + '.' + r.id }
        : {}),
    })),
  )
  if (!id && kind === 'slots') items.unshift({ id: 'shell.root', owner: 'Studio', multiple: false })
  return items
}
