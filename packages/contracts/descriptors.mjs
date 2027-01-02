import { validateContracts } from './registry.mjs'
import { isProtectedSlot } from './slot-policy.mjs'
import { matches } from './matches.mjs'
import { check, idPattern } from './index.mjs'
const safeKey = (k) =>
  typeof k === 'string' &&
  /^[a-zA-Z][\w-]{0,79}$/.test(k) &&
  !['constructor', 'prototype'].includes(k)
function validMapping(mapping) {
  if (!object(mapping) || Object.keys(mapping).length !== 1) return false
  const keys = Object.hasOwn(mapping, 'key') ? [mapping.key] : mapping.keys
  return (
    Array.isArray(keys) &&
    keys.length > 0 &&
    keys.length <= 8 &&
    new Set(keys).size === keys.length &&
    keys.every(
      (key) =>
        typeof key === 'string' &&
        key.length <= 160 &&
        key.split('.').every(safeKey) &&
        !keys.some((other) => key.startsWith(other + '.')),
    )
  )
}
const scalar = ['string', 'number', 'boolean', 'integer']
const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
function schema(s, depth = 0) {
  check(
    depth <= 8 && object(s) && [...scalar, 'object', 'array', 'null'].includes(s.type),
    'Invalid schema',
  )
  check(
    Object.keys(s).every((k) =>
      ['type', 'description', 'enum', 'properties', 'required', 'items'].includes(k),
    ),
    'Unsupported schema field',
  )
  if (s.description !== undefined) check(typeof s.description === 'string')
  if (s.enum !== undefined)
    check(
      scalar.includes(s.type) &&
        Array.isArray(s.enum) &&
        s.enum.length > 0 &&
        s.enum.every((v) => matches({ type: s.type }, v)),
      'Invalid enum',
    )
  if (s.type === 'array') schema(s.items, depth + 1)
  else check(s.items === undefined)
  if (s.type === 'object') {
    const props = s.properties ?? {}
    check(object(props) && Object.keys(props).every(safeKey))
    for (const child of Object.values(props)) schema(child, depth + 1)
    if (s.required !== undefined)
      check(
        Array.isArray(s.required) && s.required.every((k) => safeKey(k) && Object.hasOwn(props, k)),
      )
  } else check(s.properties === undefined && s.required === undefined)
}
export { matches }
function unique(rows, key, verify) {
  if (rows === undefined) return
  check(Array.isArray(rows) && rows.length <= 256, 'Invalid descriptor list')
  const ids = new Set()
  for (const r of rows) {
    check(
      object(r) && typeof r[key] === 'string' && !ids.has(r[key]),
      'Duplicate or invalid descriptor',
    )
    ids.add(r[key])
    for (const name of [
      'title',
      'description',
      'since',
      'example',
      'deprecated',
      'titleEn',
      'descriptionEn',
    ])
      if (r[name] !== undefined) check(typeof r[name] === 'string' && r[name].length <= 4096)
    verify(r)
  }
}
export function validateDescriptors(m) {
  validateContracts(m, schema)
  unique(m.contributes?.authorizations, 'id', (r) => {
    check(safeKey(r.id) && typeof r.title === 'string' && /^[^\p{C}]{1,100}$/u.test(r.title),
      'Invalid authorization')
  })
  for (const values of [m.services, m.requires])
    if (values !== undefined)
      check(
        Array.isArray(values) && values.every((v) => typeof v === 'string'),
        'Invalid capability list',
      )
  if (m.exposes !== undefined)
    check(
      object(m.exposes) && Object.keys(m.exposes).every((k) => ['slots', 'settings'].includes(k)),
    )
  unique(m.exposes?.slots, 'id', (r) => {
    check(/^[a-zA-Z][\w.-]{0,127}$/.test(r.id) && r.id !== 'shell.root', 'Invalid slot')
    if (r.mode !== undefined)
      check(
        ['single', 'multiple'].includes(r.mode) &&
          (r.multiple === undefined || r.multiple === (r.mode === 'multiple')),
        "Invalid slot mode",
      )
    if (r.selectable !== undefined) check(typeof r.selectable === 'boolean')
    if (r.selectable || r.mapping)
      check(
        r.mode === 'single' &&
          r.selectable === true &&
          validMapping(r.mapping) &&
          !isProtectedSlot(r.id) && r.id !== 'settings.content',
        "Invalid slot mapping",
      )
    if (r.context !== undefined)
      check(
        object(r.context) &&
          Object.entries(r.context).every(([k, v]) => safeKey(k) && typeof v === 'string'),
      )
    for (const k of ['multiple', 'replaceable'])
      if (r[k] !== undefined) check(typeof r[k] === 'boolean')
  })
  unique(m.exposes?.settings, 'key', (r) => {
    check(
      safeKey(r.key) && scalar.includes(r.type) && ['read', 'readwrite'].includes(r.access),
      'Invalid public setting',
    )
    check(
      Object.keys(r).every((k) =>
        [...labels, 'key', 'type', 'enum', 'access', 'default'].includes(k),
      ),
      'Unknown public setting attribute',
    )
    schema({ type: r.type, enum: r.enum })
    check(matches(r, r.default) && JSON.stringify(r.default).length <= 8192, 'Invalid default')
  })
  if (m.consumes !== undefined) check(Array.isArray(m.consumes), "Invalid capability list")
  unique(m.provides, 'id', (r) => {
    check(idPattern.test(r.id) && typeof r.command === 'string')
    check(
      ['host', 'server', 'view'].includes(r.runtime ?? 'host') &&
        ['service', 'action', 'context', 'event'].includes(r.kind ?? 'service'),
    )
    check(['read', 'write', 'pure', 'interactive'].includes(r.effect ?? 'pure'))
    if (r.kind === 'event' && r.runtime === 'view')
      check(m.viewBundle && r.input?.type === 'object', 'View events require a view and object input')
    else check((r.kind === 'action') === (r.runtime === 'view'))
    if (r.kind === 'event')
      check(r.output?.type === 'string' && r.effect !== 'write', 'Invalid event revision')
    if (r.kind === 'context') check(r.effect !== 'write' && r.output, 'Invalid context')
    if (r.visibility !== undefined) {
      check(
        ['action','service'].includes(r.kind ?? 'service') && ['private', 'public'].includes(r.visibility) && !(r.visibility==='private' && (r.expose || r.resourceOperation || r.implements)),
        'Invalid action visibility',
      )
      if (r.visibility === 'private')
        check(
          !m.provides.some(
            (other) => other !== r && other.command === r.command,
          ),
          'Private action cannot share a command',
        )
    }
    if (r.kind === 'action')
      check(
        ['boolean', 'string', 'object'].includes(r.output?.type) && r.input?.type === 'object',
        'Invalid action schema',
      )
    check(r.version === undefined || (Number.isSafeInteger(r.version) && r.version > 0))
    check(
      r.permissions === undefined ||
        (Array.isArray(r.permissions) && r.permissions.every((p) => typeof p === 'string')),
    )
    if (r.exampleConsumes !== undefined)
      check(
        Array.isArray(r.exampleConsumes) &&
          r.exampleConsumes.length <= 16 &&
          r.exampleConsumes.every(
            (id) =>
              typeof id === 'string' &&
              id.split('.').length === 2 &&
              id.split('.').every((part) => idPattern.test(part)),
          ),
      )
    if (r.input !== undefined) schema(r.input)
    if (r.output !== undefined) schema(r.output)
  })
  if (m.consumesSettings !== undefined)
    check(
      Array.isArray(m.consumesSettings) &&
        m.consumesSettings.every(
          (k) => typeof k === 'string' && /^[a-z][a-z0-9-]*\.[a-zA-Z][\w-]*:(read|write)$/.test(k),
        ),
      'Invalid settings dependency',
    )
}
const select = (row, keys) =>
  Object.fromEntries(keys.filter((k) => row[k] !== undefined).map((k) => [k, row[k]]))
const labels = [
  'title',
  'titleEn',
  'description',
  'descriptionEn',
  'example',
  'since',
  'deprecated',
]
export function descriptor(p) {
  const named = (rows, keys) => (rows || []).map((r) => select(r, ['id', ...labels, ...keys]))
  return {
    id: p.id,
    title: p.title || p.id,
    version: p.version,
    active: !!p.active,
    apiVersion: p.apiVersion,
    contracts: p.contracts ?? [],
    exposedSlots: named(p.exposes?.slots, [
      'multiple',
      'replaceable',
      'context',
      'mode',
      'selectable',
      'mapping',
    ]),
    contributions: (p.contributions || []).map((r) =>
      select(r, [
        'id',
        'slot',
        'order',
        'render',
        'command',
        'title',
        'role',
        'identify',
        'tree',
        'acceptsUri',
        'replaces',
        'presentation',
        'projectType',
        'viewerCapabilities',
        'inlineToolbar',
        'intents',
        'search',
        'onDemand',
        'match',
        'create',
        'converter',
        'condition',
        'openWith',
      ]),
    ),
    ...Object.fromEntries(
      ['service', 'action', 'context', 'event'].map((kind) => [
        kind + 's',
        named(
          (p.provides || []).filter(
            (r) => r.visibility !== 'private' && (r.kind || 'service') === kind,
          ),
          ['input', 'output', 'version', 'permissions', 'effect', 'runtime', 'exampleConsumes', 'implements', 'protocol', 'resourceOperation', 'expose'],
        ),
      ]),
    ),
    settings: (p.exposes?.settings || []).map((r) =>
      select(r, ['key', ...labels, 'type', 'enum', 'access', 'default']),
    ),
    keybindings: (p.contributes?.keybindings || []).map((r) =>
      select(r, ['id', 'title', 'titleEn', 'keys', 'primary', 'secondary', 'scope', 'when']),
    ),
    commands: (p.commands || []).map((r) => select(r, ['id', 'title', 'slot'])),
    dependencies: p.requires || [],
    consumes: p.consumes || [],
    consumesSettings: p.consumesSettings || [],
    permissions: p.permissions || [],
    hostServices: p.services || [],
  }
}

export function grantedHostServices(m, permissions) {
  return (m.services || []).filter(
    (service) =>
      (['resource','list', 'overview', 'read', 'search', 'watch', 'download', 'archive'].includes(service) &&
        permissions?.includes('read')) ||
      (['save', 'rename', 'transfer', 'upload','remove','chooseProject'].includes(service) &&
        permissions?.includes('write')) ||
      (m.portable && service === 'pack' && permissions?.includes('read')) ||
      (m.portable && service === 'unpack' && permissions?.includes('write')) ||
      service === 'pluginStorage' ||
      service === 'execute' ||
      (['toggle', 'extension','workerTrust','installReview','clientRequest','skillText','connectDiscovery','reference'].includes(service) && permissions?.includes('manage')),
  )
}
