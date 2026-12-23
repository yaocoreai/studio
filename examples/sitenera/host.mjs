// In-memory platform fixture. No credentials or network access.
const sections = ['pages', 'themes', 'components', 'navigation', 'media', 'languages', 'settings']
const drafts = new Map()
let release
function parse(uri) {
  if (!uri.startsWith('studio://sitenera/')) throw Error('Invalid provider')
  const parts = uri.slice('studio://sitenera/'.length).split('/')
  if (parts.length === 1 && !parts[0]) return []
  for (const part of parts) {
    const name = decodeURIComponent(part)
    if (!name || name === '.' || name === '..' || /[\\/\x00-\x1f]/.test(name))
      throw Error('Invalid path')
  }
  const index = parts.findIndex((p) => p.endsWith('.sitenera'))
  const tail = index < 0 ? parts : parts.slice(index + 1)
  if (
    tail.length > 2 ||
    (tail.length && !sections.includes(tail[0])) ||
    (tail[1] && !['1001', '1002'].includes(tail[1]))
  )
    throw Error('Unknown page')
  return tail
}
export async function execute({ command, payload }, ctx) {
  const { uri, text, revision } = payload
  const [section, id] = parse(uri)
  if (command === 'list' && !id) {
    return {
      items: (section ? ['1001', '1002'] : sections).map((key) => ({
        id: key,
        label: section ? (key === '1001' ? 'Home' : 'Products') : key,
        uri: uri.replace(/\/$/, '') + '/' + key,
        expandable: !section,
        openable: !!section,
      })),
    }
  }
  if (!id) throw Error('Select a page')
  const current = drafts.get(uri) ?? { text: id === '1001' ? 'Home' : 'Products', revision: '1' }
  if (command === 'open') return { preview: true }
  if (command === 'read') return current
  if (command === 'stat') return { revision: current.revision, editable: true }
  if (
    command !== 'write' ||
    revision !== current.revision ||
    typeof text !== 'string' ||
    text.length > 4096
  )
    throw Error('Conflict')
  release ??= ctx.keepAlive('Unsaved demo drafts')
  const next = { text, revision: String(Number(revision) + 1) }
  drafts.set(uri, next)
  return { revision: next.revision }
}
export function deactivate() {
  release?.()
  drafts.clear()
}
