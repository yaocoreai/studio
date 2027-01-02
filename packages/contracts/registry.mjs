// Contracts are data. Reading a definition must never activate the publisher.
import { matches } from './matches.mjs'

function requireValue(value, code) {
  if (!value) throw Error(code)
}
const name = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/
const stable = value => JSON.stringify(value, (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]])) : v)
const same = (a, b) => stable(a) === stable(b)

// Inspect the installed manifest, including disabled packages. Unknown capabilities stay visible.
const declarationMetadata = new Set([
  'id', 'title', 'description', 'type', 'version', 'apiVersion', 'contractNamespace',
  'contracts', 'skill', 'resources', 'requires', 'contributes', 'contributions',
])
const packSlots = new Set(['ui.languages', 'ui.themes', 'ui.icons', 'ui.fonts'])

export function declarationGroup(meta) {
  for (const [key, value] of Object.entries(meta)) {
    if (declarationMetadata.has(key) || value == null || value === false) continue
    if (typeof value === 'object' && !Object.keys(value).length) continue
    return undefined
  }
  if (Object.keys(meta.contributes ?? {}).some(key => key !== 'slots')) return undefined
  const declared = meta.contributes?.slots ?? []
  const compiled = meta.contributions ?? []
  if (!Array.isArray(declared) || !Array.isArray(compiled)) return undefined
  const slots = declared.length ? declared : compiled
  if (meta.contracts?.length) {
    if (!Array.isArray(meta.contracts) || slots.length) return undefined
    return { kind: 'contracts', count: meta.contracts.length }
  }
  const kind = slots[0]?.slot
  if (!packSlots.has(kind) || [...declared, ...compiled].some(row =>
    row?.slot !== kind || row.render || row.command)) return undefined
  return { kind, count: slots.length }
}

export function validateContracts(meta, schema) {
  if (meta.contracts === undefined) return
  const namespace = meta.contractNamespace ?? meta.id
  requireValue(/^[a-z][a-z0-9-]{0,62}$/.test(namespace),'Invalid namespace')
  const seen = new Set()
  const groups = new Map()
  requireValue(Array.isArray(meta.contracts) && meta.contracts.length <= 128, 'Invalid contracts')
  for (const d of meta.contracts) {
    const key = d?.id + '@' + d?.version
    requireValue(d && typeof d.id === 'string' && name.test(d.id) && d.id.startsWith(namespace + '.') &&
      Number.isSafeInteger(d.version) && d.version > 0 && !seen.has(key), 'Invalid contract identity')
    seen.add(key)
    if (d.kind === 'resource') {
      schema(d.schema)
      requireValue(d.schema.type === 'object', 'Invalid resource contract')
      continue
    }
    requireValue(['service','action'].includes(d.kind) &&
      ['single','multiple','pipeline'].includes(d.selection) &&
      ['pure','read','write','interactive'].includes(d.effect) &&
      Array.isArray(d.permissions) && d.permissions.every(p => typeof p === 'string') &&
      (d.group === undefined || (d.selection === 'single' && typeof d.group === 'string' &&
        name.test(d.group) && d.group.startsWith(namespace + '.') && d.group !== d.id)) &&
      (d.defaultProvider === undefined || (d.selection === 'single' && d.defaultProvider === namespace)) &&
      (d.kind !== 'action' || d.selection === 'single'), 'Invalid contract policy')
    schema(d.input)
    schema(d.output)
    if (d.group) {
      const family = d.group + '@' + d.version
      requireValue(!groups.has(family) || groups.get(family) === d.defaultProvider, 'Conflicting group defaults')
      groups.set(family, d.defaultProvider)
    }
    if (d.selection !== 'single') requireValue(d.effect === 'pure' && !d.permissions.length &&
      (d.selection !== 'pipeline' || same(d.input,d.output)), 'Invalid composition policy')
  }
  for (const key of groups.keys()) requireValue(!seen.has(key), 'Reserved contract group')
}

export function publishers(plugins) {
  const index=new Map()
  for (const p of plugins) for (const d of p.contracts??[]) {
    const ns=d.id.split('.')[0]
    requireValue(!index.has(ns)||index.get(ns)===p,'CONTRACT_NAMESPACE_CONFLICT')
    index.set(ns,p)
  }
  return index
}

export function definition(plugins, dep) {
  requireValue(typeof dep?.contract === 'string' && Number.isSafeInteger(dep.version), 'INVALID_INPUT')
  const source = publishers(plugins).get(dep.contract.split('.')[0])
  const d = source?.contracts?.find(r => r.id === dep.contract && r.version === dep.version)
  requireValue(d, 'CONTRACT_NOT_FOUND')
  return d
}

export function resourceExtensions(plugins, values) {
  const result = {}
  for (const [contract, entry] of Object.entries(values ?? {})) {
    const publisher = publishers(plugins).get(contract.split('.')[0])
    const d = publisher?.contracts?.find(r => r.id === contract && r.version === entry?.version)
    if (d?.kind === 'resource' && matches(d.schema, entry.options)) result[contract] = entry
  }
  return result
}

function implementations(plugins, d) {
  return plugins.filter(p => p.active).flatMap(owner =>
    (owner.provides ?? []).filter(row =>
      row.implements === d.id && (row.version ?? 1) === d.version && row.visibility !== 'private' &&
      (row.kind ?? 'service') === d.kind && (row.effect ?? 'pure') === d.effect &&
      same(row.input,d.input) && same(row.output,d.output) &&
      same([...(row.permissions ?? [])].sort(), [...d.permissions].sort())
    ).map(row => ({ owner, row })))
    .sort((a,b) => a.owner.id < b.owner.id ? -1 : a.owner.id > b.owner.id ? 1 : 0)
}

export function candidates(plugins, d) {
  const rows = implementations(plugins, d)
  if (!d.group) return rows
  const family = publishers(plugins).get(d.id.split('.')[0]).contracts
    .filter(s => s.group === d.group && s.version === d.version && s !== d)
  return rows.filter(r => family.every(member =>
    implementations(plugins,member).some(other => other.owner === r.owner)))
}

export function resolveAll(plugins, request, bindings = {}) {
  const d = definition(plugins, request)
  requireValue(d.kind !== 'resource', 'UNSUPPORTED')
  const config = typeof bindings === 'function' ? bindings() : bindings
  const key = d.group ?? d.id
  const selected = config[key + '@' + d.version] ?? config[key] ?? d.defaultProvider
  const rows = candidates(plugins, d).filter(r => d.selection !== 'single' || !selected || r.owner.id === selected)
  requireValue(rows.length, 'SERVICE_NOT_FOUND')
  requireValue(d.selection !== 'single' || rows.length === 1, 'AMBIGUOUS_PROVIDER')
  return { definition: d, rows }
}

export function contractCatalog(plugins, bindings) {
  return plugins.flatMap(p => (p.contracts ?? []).map(d => {
    const dep = { contract: d.id, version: d.version }
    const consumers = plugins.filter(c => c.consumes?.some(x =>
      x.contract === d.id && x.version === d.version) || c.contributions?.some(x =>
        x.resourceCapabilities?.[d.id]?.version === d.version)).map(c => c.id)
    const info = { ...dep, group: d.group, kind: d.kind, selection: d.selection, consumers,
      providers: d.kind === 'resource' ? [] : candidates(plugins,d).map(r => r.owner.id) }
    if (d.kind === 'resource') return info
    const activeConsumers = plugins.filter(c => c.active && consumers.includes(c.id))
    if (activeConsumers.length && activeConsumers.every(c =>
      c.consumes?.some(x => x.contract === d.id && x.version === d.version && x.optional === true) &&
      !c.consumes.some(x => x.contract === d.id && x.version === d.version && !x.optional)))
      info.optional = true
    try { return { ...info, active: resolveAll(plugins,dep,bindings).rows.map(r => r.owner.id) } }
    catch (error) { return { ...info, error: error.message } }
  }))
}
