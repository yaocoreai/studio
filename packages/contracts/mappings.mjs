// A token is an ordered tuple of native scalar values, never a joined string.
export const mappingKeys = (mapping) => mapping?.keys ?? (mapping?.key ? [mapping.key] : [])
const scalar = (v) =>
  typeof v === 'boolean' || (typeof v === 'string' && v.length > 0) || Number.isFinite(v)
export function mappingToken(slot, keys, values) {
  if (!keys.length || values.length !== keys.length || !values.every(scalar)) return ''
  if (
    !keys.every((key, i) =>
      key === 'item.dir'
        ? typeof values[i] === 'boolean'
        : key !== 'item.ext' || typeof values[i] === 'string',
    )
  )
    return ''
  return JSON.stringify([slot, ...values])
}
export function mappingValues(keys, ctx) {
  return keys.map((key) =>
    key.split('.').reduce((obj, k) => (obj && Object.hasOwn(obj, k) ? obj[k] : undefined), ctx),
  )
}
export function mappingContext(keys, values) {
  const ctx = Object.create(null)
  keys.forEach((key, i) => {
    const parts = key.split('.')
    let target = ctx
    for (const part of parts.slice(0, -1)) target = target[part] ??= Object.create(null)
    target[parts.at(-1)] = values[i]
  })
  return ctx
}
// Intersect all declarations for a dimension. openWith narrows menu choices,
// without disabling a fallback reader for unknown extensions.
function dimension(row, key, last) {
  const match =
    key === 'item.dir' ? row.match?.dir : key === 'item.ext' ? row.match?.extensions : undefined
  const sources = [match, row.condition?.[key], last ? row.openWith : undefined].filter(
    (v) => v !== undefined,
  )
  if (!sources.length) return undefined
  const sets = sources.map((v) => new Set(Array.isArray(v) ? v : [v]))
  return [...sets[0]].filter((v) => scalar(v) && sets.every((set) => set.has(v)))
}
// A wildcard describes the default for this kind, distinct from an empty suffix.
export function genericMapping(row, keys) {
  return (
    keys.length === 2 &&
    keys[0] === 'item.dir' &&
    keys[1] === 'item.ext' &&
    !row.match &&
    !row.projectType &&
    row.condition?.['item.ext'] === undefined
  )
}
export function mappingTuples(row, keys) {
  let result = [[]]
  for (const key of keys) {
    const values =
      dimension(row, key, key === keys.at(-1)) ??
      (key === 'item.ext' && genericMapping(row, keys) ? ['*'] : undefined)
    if (!values?.length || values.length * result.length > 4096) return []
    result = result.flatMap((tuple) => values.map((v) => [...tuple, v]))
  }
  return result
}
export function acceptsMapping(row, keys, values) {
  if (keys[1] === 'item.ext' && values[1] === '*' && !genericMapping(row, keys)) return false
  return keys.every(
    (key, i) => dimension(row, key, i === keys.length - 1)?.includes(values[i]) ?? true,
  )
}

export function matchContext(condition, context) {
  if (!condition) return true
  return Object.entries(condition).every(([key, expected]) => {
    const value = key.split('.').reduce((object, part) => object?.[part], context)
    return Array.isArray(expected) ? expected.includes(value) : value === expected
  })
}

// The catalog and registry must agree on the project identity before offering a viewer.
export function matchesResourceViewer(row, context, types) {
  const intent=context.item?.intent
  if(intent && intent!=='open'){
    if(intent==='edit'&&context.item.readOnly)return false
    if(intent==='browse'&&!context.item.dir)return false
    if(row.intents?!row.intents.includes(intent):intent==='browse'?!row.condition?.['item.dir']:!row.viewerCapabilities?.[intent])return false
  }
  const { item } = context
  if (!matchContext(row.condition, context)) return false
  if (row.match && (item?.dir !== row.match.dir || !row.match.extensions.includes(item.ext)))
    return false
  if (!item) return true
  if (!item.dir) return !row.projectType
  // Type settings have no physical listing. A wildcard is never a project-specific default.
  if (!item.projectState) return item.ext !== '*' || !row.projectType
  const resolved = item.projectState === 'resolved' && !!item.projectType
  if (!resolved && item.projectState !== 'directory') return false
  const identity = (type) => type.owner + ':' + type.id
  if (resolved && !types.some((type) => identity(type) === item.projectType)) return false
  if (row.projectType) return resolved && row.projectType === item.projectType
  if (!row.match && row.condition?.['item.ext'] === undefined) return true
  const owned = types.filter(
    (type) =>
      type.owner === row.owner &&
      (!type.match || type.match.extensions.includes(item.ext)) &&
      matchContext(type.condition, context),
  )
  if (!owned.length) return true
  const type =
    owned.find((type) => type.id === row.id) ?? (owned.length === 1 ? owned[0] : undefined)
  return resolved && !!type && item.projectType === identity(type)
}

export function selectMapping(
  slot,
  keys,
  ctx,
  rows,
  preferences = {},
  request,
  original = (r) => r,
) {
  const mapped = keys.length > 0
  const values = mappingValues(keys, ctx)
  const type = values.at(-1)
  const token = mappingToken(slot, keys, values)
  const saved = token ? preferences?.[token] : undefined
  const rank = (row) => {
    const r = original(row)
    if (r.role === 'alternative') return 5
    if (r.role === 'fallback') return 4
    if (r.role === 'editor') return 3
    return 1
  }
  const generic = (r) => genericMapping(original(r), keys)
  if (mapped) rows.sort((a, b) => Number(generic(a)) - Number(generic(b)) || rank(a) - rank(b))
  const choices = rows.filter((r) => !mapped || !r.openWith || r.openWith.includes(type))
  const automatic = rows.find((r) => !mapped || rank(r) < 5)
  const exact = choices.find((r) => saved?.owner === r.owner && saved?.id === r.id)
  const general =
    !automatic || generic(automatic)
      ? preferences?.[mappingToken(slot, keys, [values[0], '*'])]
      : undefined
  const preferred =
    exact ??
    (general
      ? choices.find((r) => generic(r) && r.owner === general.owner && r.id === general.id)
      : undefined)
  const primary = rows.filter(
    (r) =>
      (!original(r).role || original(r).role === 'primary') &&
      automatic &&
      generic(r) === generic(automatic),
  )
  const explicit = choices.find(
    (r) => request?.id === r.id && (!request.owner || request.owner === r.owner),
  )
  return {
    token,
    saved,
    preferred,
    choices,
    automatic,
    reason: explicit
      ? 'explicit'
      : preferred
        ? 'preference'
        : !automatic
          ? 'unavailable'
          : original(automatic).role || 'primary',
    diagnostics: [
      ...(saved && !exact ? ['missingPreference'] : []),
      ...(primary.length > 1 ? ['multiplePrimary'] : []),
      ...(!choices.length ? ['noMatch'] : []),
    ],
    current: explicit ?? preferred ?? automatic,
  }
}
