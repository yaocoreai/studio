import {resolveReference} from '../contracts/links.mjs'
type Target = { path: string; fragment: string } | { url: string }

export function resolveDocumentLink(source: string, href: string, cwd = ''): Target | undefined {
  if (!source || !href || href.length > 2048 || /[\\\x00-\x1f]/.test(href)) return
  try {
    if (/^https?:\/\//i.test(href)) {
      const url = new URL(href)
      if (!url.username && !url.password) return { url: url.href }
      return
    }
    if(source.startsWith('studio://resource/') || href.startsWith('studio://resource/') || href.includes('!/')){
      const base=source.startsWith('studio://')?source:'studio://file'+(source.startsWith('/')?source:cwd+'/'+source).split('/').map(encodeURIComponent).join('/')
      const target=resolveReference(base,href,cwd)
      if(target.uri?.startsWith('studio://resource/'))return {path:target.uri,fragment:target.fragment??''}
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
    const resolved = parts.join('/')
    const prefix = cwd.replace(/\/$/, '') + '/'
    const path = cwd.startsWith('/') && resolved.startsWith(prefix)
      ? resolved.slice(prefix.length)
      : resolved
    if (path) return { path, fragment }
  } catch {
    return
  }
}
