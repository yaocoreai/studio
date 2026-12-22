export function validateSetting(field, value) {
  if (!field) return
  const type = field.type || (typeof field.default === 'boolean' ? 'boolean' : undefined)
  if (type && typeof value !== type) throw Error("Invalid setting type")
  if (field.options && !field.options.some(option => (typeof option === 'object' ? option.value : option) === value))
    throw Error("Invalid setting option")
  if (typeof value === 'number' && (!Number.isFinite(value) || value < (field.min ?? -Infinity) || value > (field.max ?? Infinity)))
    throw Error("Setting out of range")
}

// Match the runtime's built-in languages and active language contributions.
export function interfaceLanguage(requested, packs) {
  return ['en', 'zh-CN', 'ja', 'ko', 'de'].includes(requested) ||
    packs.some((pack) => pack.id === requested)
    ? requested
    : 'en'
}
