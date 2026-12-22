import { fromMarkdown } from 'mdast-util-from-markdown'
import { maps } from './maps.mjs'
export function execute(id, input, context) {
  if (
    /topic|mindmap|^map-stamp$|^selection$|^appearance$|^list-converters$|^(import|export|convert)-resource$/.test(
      id,
    )
  )
    return maps(id, input, context)
  const { text, name, path, owner: target, id: viewerId, dir = false } = input,
    { entries, files, state } = context
  if (id === 'resource-stamp') return files.stamp(path)
  if (id === 'dirty-stamp') return !!state['dirty:' + path]
  if (id === 'get-metadata') {
    const r = files.list(path.split('/').slice(0, -1).join('/')).find((r) => r.path === path)
    if (!r || r.guarded || r.blocked) throw Error('PROTECTED_RESOURCE')
    return { name: r.name, ext: r.ext || '', dir: r.dir, readOnly: !!r.readOnly }
  }
  if (!text && text !== '') {
    const viewers = entries('resource.views')
      .filter((r) => {
        if (id === 'get-capabilities') return true
        const kind = r.condition?.['item.dir']
        if (kind !== undefined && ![kind].flat().includes(dir)) return false
        if (r.projectType && !dir) return false
        if (r.match) return r.match.dir === dir
        return !dir || kind !== undefined || !!r.projectType
      })
      .map(({ id, owner, role, match, openWith, viewerCapabilities, projectType, condition }) => ({
        id,
        owner,
        role: role || 'viewer',
        ...(projectType ? { projectType } : {}),
        capabilities: Object.keys(viewerCapabilities || {}).filter(
          (k) => viewerCapabilities[k] === true,
        ),
        extensions: [
          ...new Set(
            match?.extensions ??
              openWith ??
              [condition?.['item.ext']].flat().filter((v) => typeof v === 'string'),
          ),
        ],
      }))
    if (id === 'get-capabilities') {
      const v = viewers.find((r) => r.owner === target && r.id === viewerId)
      if (!v) throw Error('NOT_FOUND')
      return v.capabilities
    }
    if (id === 'list-viewers') return viewers
    if (id === 'list-formats') return [...new Set(viewers.flatMap((r) => r.extensions))].sort()
    const ext = name.match(/\.[^./]+$/)?.[0].toLowerCase() || ''
    return viewers.filter((r) => r.extensions.includes(ext))
  }
  if (text.length > 262144) throw Error('INVALID_INPUT')
  switch (id) {
    case 'text-statistics':
      return {
        characters: [...text].length,
        lines: text ? text.split(/\r\n?|\n/).length : 0,
        bytes: Buffer.byteLength(text),
      }
    case 'detect-line-ending': {
      const types = new Set(text.match(/\r\n?|\n/g))
      return types.size > 1
        ? 'mixed'
        : types.has('\r\n')
          ? 'crlf'
          : types.has('\n')
            ? 'lf'
            : types.has('\r')
              ? 'cr'
              : 'none'
    }
    case 'validate-json':
      try {
        JSON.parse(text)
        return true
      } catch {
        return false
      }
    case 'format-json': {
      try {
        return JSON.stringify(JSON.parse(text), null, 2)
      } catch {
        throw Error('INVALID_INPUT')
      }
    }
  }
  const result = []
  const content = (n) => n.value ?? n.alt ?? (n.children || []).map(content).join('')
  function visit(node) {
    const line = node.position?.start.line || 1
    if (id === 'markdown-outline' && node.type === 'heading')
      result.push({ title: content(node), depth: node.depth, line })
    if (
      (id === 'markdown-links' && node.type === 'link') ||
      (id === 'markdown-images' && node.type === 'image')
    )
      result.push({ url: node.url, line })
    if (id === 'markdown-tasks' && node.type === 'listItem') {
      const hit = content(node.children[0]).match(/^\[([ xX])\]\s+(.+)/)
      if (hit) result.push({ title: hit[2], done: hit[1] !== ' ', line })
    }
    node.children?.forEach(visit)
  }
  visit(fromMarkdown(text))
  return result
}
