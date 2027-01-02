import { parseBoard, indexFile } from '../src/model.ts'

// Retain only successful parser results keyed by filtered content revision.
const parsed = new Set()
async function compileBody(source) {
  const { compile } = await import('@mdx-js/mdx')
  const { default: gfm } = await import('remark-gfm')
  await compile(source, { format: 'mdx', remarkPlugins: [gfm] })
}

export async function diagnostics(files, p, info, index, config) {
  const meta = index.project
  const errors = []
  const issue = (code) => {
    if (errors.length < 64) errors.push(code)
  }
  let nodes = 0,
    tasks = 0,
    compiled = false
  const revisions = [info.revision]
  const listings = new Map()
  const list = (dir) => {
    if (!listings.has(dir)) listings.set(dir, files.list(dir))
    return listings.get(dir)
  }
  const read = (name) => {
    const data = files.read(p + '/' + name)
    revisions.push(data.revision)
    return data
  }
  function asset(name) {
    const parts = name.replace(/^\.\//, '').split('/')
    if (parts.some((part) => !part || ['.', '..', '.studio'].includes(part) || part.includes('\\')))
      return issue('INVALID_REFERENCE')
    const leaf = parts.pop()
    const dir = [p, ...parts].join('/')
    if (!list(dir).some((f) => f.name === leaf && !f.blocked && !f.guarded))
      issue('MISSING_RESOURCE')
  }
  try {
    const layout = index.canvas
    if (!Array.isArray(layout.nodes)) throw Error()
    const seen = new Set()
    for (const n of layout.nodes) {
      if (
        !n.id ||
        seen.has(n.id) ||
        !n.component ||
        ![n.x, n.y, n.width, n.height].every(Number.isFinite) ||
        n.width <= 0 ||
        n.height <= 0
      )
        issue('INVALID_NODE:' + nodes)
      const source = n.props?.src || meta.canvasNodes?.[n.component]
      if (typeof source === 'string') {
        asset(source)
        if (source.endsWith('.mdx') && !errors.length) {
          try {
            const body = read(source.replace(/^\.\//, ''))
            if (!parsed.has(body.revision) || body.protectedFields) {
              await compileBody(body.text)
              if (!body.protectedFields) {
                if (parsed.size >= 64) parsed.delete(parsed.values().next().value)
                parsed.add(body.revision)
              }
            }
            compiled = true
          } catch { issue('INVALID_RESOURCE') }
        }
      }
      seen.add(n.id)
      nodes++
    }
  } catch {
    issue('INVALID_CANVAS')
  }
  try {
    const board = parseBoard(index.board)
    tasks = board.cards.length
    for (const card of board.cards) for (const name of card.files) asset(name)
  } catch {
    issue('INVALID_BOARD')
  }
  if (files.read(p + '/' + indexFile).revision !== info.revision) issue('VERSION_CONFLICT')
  return {
    revision: revisions.join('.'),
    valid: errors.length === 0,
    nodes,
    tasks,
    compiled,
    errors,
  }
}
