export function matches(s, v) {
  if (s.enum && !s.enum.includes(v)) return false
  if (s.type === 'null') return v === null
  if (s.type === 'integer') return Number.isSafeInteger(v)
  if (s.type === 'number') return Number.isFinite(v)
  if (s.type === 'array') return Array.isArray(v) && v.every((item) => matches(s.items, item))
  if (s.type === 'object') {
    const props = s.properties ?? {}
    return (
      v !== null &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      (s.required || []).every((k) => Object.hasOwn(v, k)) &&
      Object.keys(v).every((k) => Object.hasOwn(props, k) && matches(props[k], v[k]))
    )
  }
  return typeof v === s.type
}
