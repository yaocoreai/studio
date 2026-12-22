import { unzipSync, zipSync, strFromU8 } from 'fflate'

// Hand the rendering libraries only the checked parts, never the original ZIP.
export function officePackage(bytes: Uint8Array, folder: 'word' | 'xl') {
  let count = 0,
    total = 0
  const parts = unzipSync(bytes, {
    filter(entry) {
      if (++count > 5000) throw Error('Too many archive entries')
      const name = entry.name
      if (name.endsWith('/') || /(^|[\\/])\.\.?([\\/]|$)|^\/|\\|^__proto__$/.test(name))
        return false
      if (
        !['[Content_Types].xml', '_rels/.rels'].includes(name) &&
        !(
          name.startsWith(folder + '/') &&
          (/\.(xml|rels)$/i.test(name) ||
            (folder === 'word' && /^word\/media\/[\w.-]+\.(png|jpe?g|gif|webp)$/i.test(name)))
        )
      )
        return false
      total += entry.compression === 0 ? entry.size : entry.originalSize
      if (total > 64 * 1024 * 1024) throw Error('Extracted data exceeds 64 MB')
      return true
    },
  })
  for (const [name, data] of Object.entries(parts)) {
    if (/\.(xml|rels)$/i.test(name) && /<!DOCTYPE|\x00/i.test(strFromU8(data)))
      throw Error('Invalid document format')
  }
  if (!parts[folder === 'word' ? 'word/document.xml' : 'xl/workbook.xml'])
    throw Error('Invalid document format')
  return { parts, archive: zipSync(parts, { level: 0 }) }
}
