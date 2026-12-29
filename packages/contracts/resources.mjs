import { parseResource, filePath } from './uri.mjs'
export { parseResource, filePath, fileUri } from './uri.mjs'
import { check, idPattern } from './index.mjs'

const operations = new Set(['stat', 'list', 'read', 'write', 'open'])
const contractName = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/
export function validDependency(d) {
  return typeof d === 'string'
    ? /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(d)
    : !!d &&
        typeof d.contract === 'string' &&
        contractName.test(d.contract) &&
        Number.isSafeInteger(d.version) &&
        d.version > 0 &&
        Object.keys(d).length === 2
}
export function validateResources(m) {
  check(m.runtime === undefined || ['native', 'isolated'].includes(m.runtime), 'Invalid runtime')
  if (m.runtime === 'native')
    check(
      m.host?.endsWith('.mjs') && m.permissions?.includes('system.native.run'),
      'Native host requires an ESM entry and system.native.run',
    )
  check(m.localFiles === undefined, 'Local files belong to Core')
  if (m.externalOpen !== undefined) {
    const { command, page } = m.externalOpen ?? {}
    check(
      m.permissions?.includes('read') &&
        typeof command === 'string' &&
        command.startsWith(m.id + '.') &&
        /^[a-zA-Z][a-zA-Z0-9_.-]{0,127}$/.test(command) &&
        typeof page === 'string' &&
        /^[a-zA-Z][a-zA-Z0-9_.-]{0,127}$/.test(page),
      'Invalid file open receiver',
    )
  }
  const used = new Set()
  for (const s of m.provides ?? []) {
    if (s.implements !== undefined)
      check(typeof s.implements === 'string' && contractName.test(s.implements), 'Invalid contract')
    if (s.expose !== undefined) {
      check(
        s.input &&
          s.output &&
          (s.kind ?? 'service') === 'service' &&
          (((s.runtime ?? 'host') === 'host' && !s.permissions?.length) ||
           (s.runtime==='server' && !s.protocol && !s.resourceOperation &&
            s.input.properties?.project?.type==='string' && s.input.required?.includes('project') &&
            ['read','write'].includes(s.effect))) &&
          s.effect !== 'interactive',
        'Exposed operations require an isolated service with public schemas',
      )
      check(
        Array.isArray(s.expose) && s.expose.every((x) => ['cli', 'mcp'].includes(x)),
        'Invalid exposure',
      )
    }
    if (s.resourceOperation === undefined && s.protocol === undefined) continue
    const protocol = s.protocol ?? m.id
    check(protocol !== 'file', 'The file protocol belongs to Core')
    const key = protocol + ':' + s.resourceOperation
    check(
      typeof protocol === 'string' &&
        idPattern.test(protocol) &&
        operations.has(s.resourceOperation),
      'Invalid resource binding',
    )
    check(!used.has(key), 'Duplicate resource operation: ' + key)
    check(
      s.resourceOperation !== 'write' || s.effect === 'write',
      'Resource writes require write effect',
    )
    used.add(key)
  }
}
export function fileOpener(plugins, selected) {
  const candidates = plugins.filter(
    (p) =>
      p.active &&
      p.externalOpen &&
      p.permissions?.includes('read') &&
      (selected === undefined || p.id === selected),
  )
  check(candidates.length === 1, candidates.length ? 'AMBIGUOUS_PROVIDER' : 'VIEW_REQUIRED')
  return candidates[0]
}
export function resolveResource(plugins, uri, operation, bindings = {}) {
  const { protocol } = parseResource(uri)
  if (protocol === 'file') {
    filePath(uri)
    check(!operation || operations.has(operation), 'UNSUPPORTED')
    return { owner: null, row: { local: true }, uri }
  }
  const candidates = plugins.filter(
    (p) =>
      p.active &&
      ((protocol === p.id &&
        (p.contributions ?? p.contributes?.slots)?.some((c) => c.acceptsUri === true)) ||
        p.provides?.some((s) => s.resourceOperation && (s.protocol ?? p.id) === protocol)),
  )
  const selected = Object.hasOwn(bindings, protocol) ? bindings[protocol] : undefined
  const owner =
    selected !== undefined
      ? candidates.find((p) => p.id === selected)
      : (candidates.find((p) => p.id === protocol) ??
        (candidates.length === 1 ? candidates[0] : null))
  check(owner, !selected && candidates.length > 1 ? 'AMBIGUOUS_PROVIDER' : 'PROVIDER_INACTIVE')
  const row = owner.provides?.find(
    (s) => s.resourceOperation === operation && (s.protocol ?? owner.id) === protocol,
  )
  check(!operation || row, 'UNSUPPORTED')
  return { owner, row, uri }
}

export function resolveContract(plugins, request, bindings = {}) {
  check(typeof request === 'object' && validDependency(request), 'INVALID_INPUT')
  const { contract, version } = request
  const selected = Object.hasOwn(bindings, contract) ? bindings[contract] : undefined
  const candidates = plugins
    .filter((p) => p.active && (!selected || selected === p.id))
    .flatMap((owner) =>
      (owner.provides ?? [])
        .filter(
          (s) =>
            s.implements === contract && (s.version ?? 1) === version && s.visibility !== 'private',
        )
        .map((row) => ({ owner, row })),
    )
  check(candidates.length === 1, candidates.length ? 'AMBIGUOUS_PROVIDER' : 'SERVICE_NOT_FOUND')
  return candidates[0]
}
