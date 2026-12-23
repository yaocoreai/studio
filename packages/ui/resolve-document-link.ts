type Target = { path: string; fragment: string } | { url: string }

export function resolveDocumentLink(source: string, href: string, cwd = ''): Target | undefined {
  if (!source || !href || href.length > 2048 || /[\\\x00-\x1f]/.test(href)) return
  try {
    if (/^https?:\/\//i.test(href)) {
      const url = new URL(href)
      if (!url.username && !url.password) return { url: url.href }
      return
    }
    const index = href.indexOf('#')
    const relative = decodeURIComponent(index < 0 ? href : href.slice(0, index))
    const fragment = index < 0 ? '' : decodeURIComponent(href.slice(index + 1))
    if (!relative || relative.startsWith('/') || /[\\:?#\x00-\x1f]/.test(relative)) return
    if (fragment.length > 512 || /[\x00-\x1f]/.test(fragment)) return
    const parts = source.split('/').slice(0, -1)
    for (const part of relative.split('/')) {
      if (!part || part === '.') continue
      if (part === '..') {
        if (!parts.length && cwd.startsWith('/')) parts.push(...cwd.split('/'))
        if (!parts.pop()) return
      } else if (part.startsWith('.') || part.trim() !== part) return
      else parts.push(part)
    }
    const path = parts.join('/')
    if (path) return { path, fragment }
  } catch {
    return
  }
}
