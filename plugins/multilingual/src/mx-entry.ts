import type { Item } from '@studio/sdk/react'

export const isMx = (item: Item) => item.dir && /\.mx$/i.test(item.name)

function locale(value: string) {
  if (!/^[a-z]{2,3}(?:[-_][a-z0-9]{1,8})*$/i.test(value)) return
  try {
    const tag = new Intl.Locale(value.replaceAll('_', '-'))
    return { name: tag.baseName, language: tag.language, script: tag.maximize().script }
  } catch {
    return undefined
  }
}

export function mxEntries(files: Item[], language: string, preferred?: string) {
  const versions = files
    .flatMap((file) => {
      if (file.dir || file.blocked || !/\.mdx?$/i.test(file.name)) return []
      const tag = locale(file.name.replace(/\.mdx?$/i, ''))
      return tag ? [{ file, tag }] : []
    })
    .sort((a, b) => (a.file.name < b.file.name ? -1 : a.file.name > b.file.name ? 1 : 0))
  const rows = versions.filter(row => !row.file.guarded)
  const target = locale(language)
  const current =
    rows.find((row) => row.file.name === preferred) ??
    rows.find((row) => row.tag.name === target?.name) ??
    rows.find(
      (row) => row.tag.language === target?.language && row.tag.script === target?.script,
    ) ??
    rows[0]
  return { rows, current, versions }
}
