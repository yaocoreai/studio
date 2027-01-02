import { resolveAll } from './registry.mjs'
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
// Optionality describes the consumer's fallback. Invocation IDs stay strict.
export function validConsumption(value) {
  if (value?.optional !== true) return validDependency(value)
  const { optional, ...dependency } = value
  return validDependency(dependency)
}
export function validateResources(m) {
  check(
    m.runtime === undefined || ['isolated', 'server','host'].includes(m.runtime),
    'Invalid runtime',
  )
  if (m.mount) {
    check(!m.runtime && !m.server && !m.host && m.permissions?.includes('read') &&
      m.permissions.includes('system.native.run') && typeof m.mount.entry === 'string' &&
      /^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.mjs$/.test(m.mount.entry), 'Invalid mount worker')
  }
  if(m.runtime==='host'){
    const s=m.server
    check(s && m.permissions?.includes('system.native.run') && m.permissions.includes('system.host.run') &&
      !m.host && !m.mount && !m.cli && !m.client &&
      /^[a-zA-Z0-9_-]+\.mjs$/.test(s.entry) &&
      (!s.replaces||idPattern.test(s.replaces)) &&
      (s.verifier===undefined||s.verifier===true) &&
      (s.filesystem===undefined||s.filesystem==='file') &&
      (s.filters===undefined||s.filters===true) &&
      Array.isArray(s.needs??[]) && (s.needs??[]).every(dep=>dep && typeof dep.contract==='string' && contractName.test(dep.contract) && Number.isSafeInteger(dep.version) && dep.version>0) &&
      Array.isArray(s.after??[]) && (s.after??[]).every(id=>idPattern.test(id)),
      'Invalid in-process host declaration')
  }
  if (m.runtime === 'server') {
    const s = m.server
    check(
      m.permissions?.includes('system.native.run') &&
        !m.host &&
        !m.commands &&
        !m.cli &&
        !m.mount &&
        !m.client &&
        s &&
        /^[a-zA-Z0-9_-]+\.mjs$/.test(s.entry) &&
        Object.keys(s).every((k) =>
          [
            'entry',
            'namespace',
            'cli',
            'endpoint',
            'exports',
            'requestLimit',
            'uploadHeader',
            'uploadLimit',
          ].includes(k),
        ) &&
        (s.namespace === undefined
          ? s.cli === undefined
          : idPattern.test(s.namespace) &&
            Array.isArray(s.cli) &&
            s.cli.length &&
            s.cli.every(
              (r) =>
                typeof r.usage === 'string' &&
                /^[a-z][a-z0-9-]*(?: (?:[A-Z][A-Z0-9_.-]*|\[[A-Z][A-Z0-9_.-]*\]))*$/.test(
                  r.usage,
                ) &&
                (r.action === undefined || idPattern.test(r.action)) &&
                (r.navigate === undefined || typeof r.navigate === 'boolean'),
            ) &&
            new Set(s.cli.map((r) => r.usage.split(' ')[0])).size === s.cli.length) &&
        (s.endpoint === undefined || s.endpoint === '/' + m.id) &&
        (s.requestLimit === undefined ||
          (s.endpoint && Number.isSafeInteger(s.requestLimit) && s.requestLimit > 0)) &&
        (s.uploadHeader === undefined
          ? s.uploadLimit === undefined
          : s.endpoint &&
            /^x-[a-z0-9-]+$/.test(s.uploadHeader) &&
            s.uploadHeader !== 'x-studio' &&
            Number.isSafeInteger(s.uploadLimit) &&
            s.uploadLimit >= 0) &&
        Array.isArray(s.exports ?? []) &&
        new Set(s.exports ?? []).size === (s.exports ?? []).length &&
        (s.exports ?? []).every((name) => typeof name === 'string' && contractName.test(name)) &&
        (m.provides ?? []).every((r) => (['server', 'view'].includes(r.runtime) || (r.runtime === undefined && r.input && r.output && ['read','write','pure'].includes(r.effect)))),
      'Invalid server worker manifest',
    )
  }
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
  const implementations = new Set()
  const used = new Set()
  for (const s of m.provides ?? []) {
    if (s.implements !== undefined) {
      const key = s.implements + '@' + (s.version ?? 1)
      check(
        typeof s.implements === 'string' &&
          contractName.test(s.implements) &&
          !implementations.has(key) &&
          s.visibility !== 'private' &&
          s.input &&
          s.output,
        'Invalid contract',
      )
      implementations.add(key)
    }
    if (s.expose !== undefined) {
      check(
        s.input &&
          s.output &&
          (s.kind ?? 'service') === 'service' &&
          (((s.runtime ?? 'host') === 'host' && !s.permissions?.length) ||
            (s.runtime === 'server' &&
              !s.protocol &&
              !s.resourceOperation &&
              s.input.properties?.project?.type === 'string' &&
              s.input.required?.includes('project') &&
              ['read', 'write'].includes(s.effect))) &&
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

export function resolveContract(plugins, request, bindings = {}, provider) {
  check(typeof request === 'object' && validDependency(request), 'INVALID_INPUT')
  const { definition, rows: candidates } = resolveAll(plugins, request, bindings)
  if (provider !== undefined) {
    const match = candidates.find((r) => r.owner === provider)
    check(match, 'PROVIDER_INACTIVE')
    return match
  }
  check(definition.selection === 'single', 'COMPOSITION_REQUIRED')
  return candidates[0]
}
