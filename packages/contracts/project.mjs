// Installed views may describe data formats, never server code or hidden file exceptions.
const file = /^[a-zA-Z0-9][\w-]{0,95}\.[a-zA-Z0-9]{1,16}$/
const field = /^[a-zA-Z][\w-]{0,63}$/
export function installedFormat(meta, product = false) {
  const format = meta.portable
  if (format === undefined) return
  const invalid = () => {
    throw Error("Invalid project exchange format")
  }
  if (
    !meta.viewBundle ||
    !format ||
    typeof format.extension !== 'string' ||
    !/^\.[a-z][a-z0-9_-]{0,31}$/.test(format.extension) ||
    (format.includeHidden !== undefined && (!product || !Array.isArray(format.includeHidden) ||
      !format.includeHidden.every(name=>typeof name==='string' && /^\.[a-z][\w-]*\.json$/i.test(name)))) ||
    (format.plugin !== undefined && format.plugin !== meta.id)
  )
    invalid()
  const { extension, entry, alternateEntries = [], entryExtensions = [], metadata } = format
  if (
    !Array.isArray(entryExtensions) ||
    entryExtensions.length > 16 ||
    (entryExtensions.length && !metadata) ||
    !entryExtensions.every((ext) => typeof ext === 'string' && /^\.[a-z0-9]{1,16}$/.test(ext)) ||
    !Array.isArray(alternateEntries) ||
    alternateEntries.length > 16 ||
    ![entry, ...alternateEntries].every((name) => typeof name === 'string' && file.test(name))
  )
    invalid()
  if (metadata !== undefined) {
    if (
      !metadata ||
      typeof metadata.file !== 'string' ||
      !file.test(metadata.file) ||
      (metadata.entryField === undefined
        ? metadata.file !== entry || alternateEntries.length > 0 || entryExtensions.length > 0
        : [entry, ...alternateEntries].includes(metadata.file) ||
          typeof metadata.entryField !== 'string' || !field.test(metadata.entryField)) ||
      (metadata.section !== undefined &&
        (typeof metadata.section !== 'string' || !field.test(metadata.section))) ||
      (metadata.idField !== undefined &&
        (typeof metadata.idField !== 'string' ||
          !field.test(metadata.idField) ||
          metadata.idField === metadata.entryField)) ||
      (metadata.required !== undefined &&
        (!metadata.required ||
          typeof metadata.required !== 'object' ||
          Array.isArray(metadata.required) ||
          !Object.entries(metadata.required).every(
            ([key, value]) =>
              field.test(key) && ['string', 'number', 'boolean'].includes(typeof value),
          )))
    )
      invalid()
  }
  return {
    extension,
    entry,
    alternateEntries,
    ...(entryExtensions.length ? { entryExtensions } : {}),
    metadata,
    ...(product && format.includeHidden ? {includeHidden:format.includeHidden}:{}),
    plugin: meta.id,
  }
}

export function viewAssets(meta) {
  if (meta.assets === undefined) return []
  if (
    !meta.assets ||
    typeof meta.assets !== 'object' ||
    Array.isArray(meta.assets) ||
    Object.keys(meta.assets).length > 32 ||
    !Object.entries(meta.assets).every(
      ([name, asset]) =>
        name.length <= 100 && /^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.m?js$/.test(name) &&
        name !== 'app.js' &&
        ![meta.host, meta.viewBundle, meta.viewScript].includes(name) &&
        typeof asset?.entry === 'string' &&
        asset.entry.length,
    )
  )
    throw Error("Invalid view asset")
  return Object.keys(meta.assets)
}

// Relative paths are only permitted when explicitly declared in project metadata.
export function allowsProjectEntry(format, name) {
  if (typeof name !== 'string' || !name || name.length > 1024 || (name === format.metadata?.file && (format.metadata.entryField !== undefined || name !== format.entry)))
    return false
  if ([format.entry, ...(format.alternateEntries || [])].includes(name)) return true
  return (
    !!format.entryExtensions?.some((ext) => name.toLowerCase().endsWith(ext)) &&
    name
      .split('/')
      .every(
        (part) =>
          part && part.trim() === part && !part.startsWith('.') && !/[\\:\x00-\x1f]/.test(part),
      )
  )
}

// Optional single-level metadata lets a portable package keep sibling records intact.
export function projectMetadata(root, schema) {
  const value = schema.section
    ? root && Object.hasOwn(root, schema.section) && root[schema.section]
    : root
  if (value && typeof value === 'object' && !Array.isArray(value)) return value
}
