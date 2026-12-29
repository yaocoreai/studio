import type { Item } from '@studio/sdk'

export async function documentEntries(root: Item[]) {
  const entry = 'index.mdx'
  if (!root.some((f) => f.name === entry && !f.dir && !f.blocked && !f.guarded))
    throw Error('Cannot open project file')
  return {
    variants: [],
    resolved: { entry, base: entry, language: '', matchedLanguage: '', following: false },
  }
}
