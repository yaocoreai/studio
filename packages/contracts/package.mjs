// Package metadata is the only source of identity and version.
export function packageMeta(pkg) {
  const {
    capabilities,
    compiled,
    registration,
    serverServices,
    serverEntry,
    serverFiles,
    styles,
    chunks,
    ...meta
  } = pkg.studio ?? {}
  if (capabilities !== undefined) {
    const keys = ['methods', 'states', 'events', 'contributions']
    if (
      !capabilities ||
      typeof capabilities !== 'object' ||
      Array.isArray(capabilities) ||
      !Object.keys(capabilities).every((k) => keys.includes(k) && Array.isArray(capabilities[k]))
    )
      throw Error('Invalid capabilities')
    const { methods = [], states = [], events = [], contributions = [] } = capabilities
    const rows = [
      ...methods.map((r) => ({ ...r, kind: r.runtime === 'view' ? 'action' : 'service' })),
      ...states.map((r) => ({ ...r, kind: 'context' })),
      ...events.map((r) => ({ ...r, kind: 'event' })),
    ]
    if (rows.length) meta.provides = [...(meta.provides ?? []), ...rows]
    if (contributions.length)
      meta.contributes = {
        ...meta.contributes,
        slots: [...(meta.contributes?.slots ?? []), ...contributions],
      }
  }
  return { ...meta, version: pkg.version }
}
