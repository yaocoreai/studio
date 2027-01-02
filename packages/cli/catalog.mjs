import { packaged } from '../services/package-source.mjs'
import { descriptor, grantedHostServices } from '../contracts/descriptors.mjs'
import { contributions } from '../contracts/contributions.mjs'
import { check } from '../contracts/index.mjs'
import { json } from '../services/files.mjs'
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
  const builtins = runtime.productCatalog()
  const rows = runtime
    .inspect((r) => r.type === 'plugin')
    .filter((r) => r.type === 'plugin' && !r.removed)
  const product = Object.values(builtins).map((m) => ({
    ...m,
    active:
      rows.find((r) => r.id === m.id)?.active ?? false,
  }))
  const providers = [...product.filter(p=>p.active),...rows.filter(r=>packaged(r)&&r.active&&r.meta).map(r=>r.meta)].filter(p=>p.viewDefaults).sort((a,b)=>a.id.localeCompare(b.id))
  const plugins = [
    ...product,
    ...rows
      .filter((r) => packaged(r) && r.meta)
      .map((r) => ({
        ...r.meta,
        active: r.active,
        permissions: r.permissions,
        services: grantedHostServices(r.meta, r.permissions),
        contributions: contributions(
          r.meta,
          providers,
        ),
      })),
  ]
  const list = plugins.filter((p) => !id || id === p.id).map(descriptor)
  check(!id || list.length, 'Unknown plugin')
  if (kind === 'interfaces') return id ? list[0] : list
  check(
    [
      'slots',
      'contracts',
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
