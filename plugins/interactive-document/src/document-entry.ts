import type { Item } from '@studio/sdk'

type Options = {
  language?: string
  followDocumentLanguage?: boolean
  documentEntry?: string
}
type List = (directory: string) => Item[] | Promise<Item[]>
type Variant = { language: string; entry: string }

function localeName(raw: string) {
  if (!raw || raw.length > 64) return ''
  try {
    return Intl.getCanonicalLocales(raw.replaceAll('_', '-'))[0] || ''
  } catch {
    return ''
  }
}

function available(file: Item) {
  return !file.dir && !file.blocked && !file.guarded
}

// Only inspect the directory of an explicit entry. Never infer a new project root.
export async function documentEntries(
  root: Item[],
  declared: unknown,
  options: Options,
  list: List,
) {
  const language = localeName(options.language || '') || 'en'
  const following = options.followDocumentLanguage !== false
  const configured = (typeof options.documentEntry === 'string' ? options.documentEntry : '')
    .trim()
    .replace(/^\.\//, '')
  const fallback =
    typeof declared === 'string'
      ? declared.replace(/^\.\//, '')
      : root.some((f) => f.name === 'index.mdx') || !root.some((f) => f.name === 'index.jsx')
        ? 'index.mdx'
        : 'index.jsx'
  async function locate(entry: string) {
    if (!/\.(?:[jt]sx?|mdx)$/i.test(entry) || entry.length > 1024) return
    const parts = entry.split('/')
    if (parts.some((p) => !p || p.startsWith('.') || p.trim() !== p || /[\\:\x00-\x1f]/.test(p)))
      return
    const name = parts.pop()!
    let files = root
    for (const part of parts) {
      const folder = files.find((f) => f.name === part)
      if (!folder?.dir || folder.blocked || folder.guarded) return
      files = await list(folder.path)
    }
    if (!files.some((f) => f.name === name && available(f))) return
    return { files, name, prefix: entry.slice(0, -name.length), base: entry }
  }
  const source = (configured && (await locate(configured))) || (await locate(fallback))
  if (!source) throw Error("Cannot open project file")
  const { name, prefix, files, base } = source
  const candidates = new Map<string, Variant | null>()
  if (/\.mdx$/i.test(name)) {
    const stem = name.slice(0, -4) + '-'
    for (const file of files) {
      if (!available(file) || !file.name.startsWith(stem) || !/\.mdx$/i.test(file.name)) continue
      const tag = localeName(file.name.slice(stem.length, -4))
      if (!tag) continue
      // Two spellings of the same tag are ambiguous on case-sensitive volumes.
      candidates.set(tag, candidates.has(tag) ? null : { language: tag, entry: prefix + file.name })
    }
  }
  const variants = Array.from(candidates.values())
    .filter((v): v is Variant => !!v)
    .sort((a, b) => a.language.localeCompare(b.language, 'en'))
  const match = following && (candidates.get(language) || candidates.get(language.split('-')[0]))
  return {
    variants,
    resolved: {
      base,
      entry: match ? match.entry : base,
      language,
      matchedLanguage: match ? match.language : '',
      following,
    },
  }
}
