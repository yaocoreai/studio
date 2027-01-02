export function validateSetting(field, value) {
  if (!field) return
  const type = field.type || (typeof field.default === 'boolean' ? 'boolean' : undefined)
  if (type && typeof value !== type) throw Error('Invalid setting type')
  if (
    field.options &&
    !field.options.some((option) => (typeof option === 'object' ? option.value : option) === value)
  )
    throw Error('Invalid setting option')
  if (
    typeof value === 'number' &&
    (!Number.isFinite(value) || value < (field.min ?? -Infinity) || value > (field.max ?? Infinity))
  )
    throw Error('Setting out of range')
}

// Match the runtime's built-in languages and active language contributions.
export function interfaceLanguage(requested, packs) {
  return requested === 'en' || packs.some((pack) => pack.id === requested) ? requested : 'en'
}

export const providerId = (row) => row.owner + ':' + row.id

// Resolve low to high. A user-selected provider wins. Plugin order cannot outrank scope.
export function layers(rows, plugins, preference = []) {
  const sources = new Map(plugins.map((p) => [p.id, p]))
  const rank = (row) => {
    const plugin = sources.get(row.owner)
    const preferred = Array.isArray(preference) ? preference.indexOf(providerId(row)) : -1
    if (preferred >= 0) return 3 + preference.length - preferred
    return !plugin || plugin.source === 'builtin' || plugin.trustedCatalog
      ? 0
      : plugin.global
        ? 1
        : 2
  }
  return [...rows].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (providerId(a) < providerId(b) ? -1 : providerId(a) === providerId(b) ? 0 : 1),
  )
}

export function mergeLayers(rows, field) {
  return Object.assign(Object.create(null), ...rows.map((row) => row[field] ?? {}))
}
export function selectProvider(rows, id) {
  return rows.find((row) => providerId(row) === id) ?? rows[0]
}
