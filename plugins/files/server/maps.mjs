import { createResourceId } from '@studio/sdk/server'
import { DOMImplementation, DOMParser, XMLSerializer } from '@xmldom/xmldom'
import { decode, encode, formats } from '../src/mindmap/formats.ts'
import { parse } from '../src/mindmap/tree.ts'
const xml = {
  parse: (text) =>
    new DOMParser({
      onError() {
        throw Error('INVALID_INPUT')
      },
    }).parseFromString(text, 'application/xml'),
  create: (tag) => new DOMImplementation().createDocument(null, tag, null),
  serialize: (doc) => new XMLSerializer().serializeToString(doc),
}
const ensure = (v, code = 'INVALID_INPUT') => {
  if (!v) throw Error(code)
}
function assign(n) {
  n.id = createResourceId()
  n.children.forEach(assign)
  return n
}
const ext = (p) => p.match(/\.([a-z]+)$/i)?.[1].toLowerCase()
const ancestors = (state, p) =>
  Object.keys(state).some(
    (k) => state[k] && (k === 'dirty:' + p || k.startsWith('dirty:' + p + '/')),
  )
export async function maps(command, input, { projectAt, state, files }) {
  const p = input.project
  if (command === 'list-converters') return [...Object.keys(formats), 'markdown']
  if (command === 'selection' || command === 'appearance' || command === 'active-mindmap') {
    try {
      const path = state.active
      if (!path || projectAt(path).projectType !== 'files:mindmap') return ''
      if (command === 'active-mindmap') return path
      if (command === 'appearance') return state['mindmap.appearance:' + path] || {}
      const id = state['mindmap.selection:' + path]
      return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id) ? id : ''
    } catch {
      return ''
    }
  }
  if (command === 'validate-mindmap') {
    try {
      parse(input.text)
      return true
    } catch {
      return false
    }
  }
  const importing =
    command === 'import-resource' ||
    (command === 'convert-resource' && ext(input.target) === 'mindmap')
  if (importing) {
    const format = ext(input.path)
    ensure(
      ext(input.target) === 'mindmap' && (Object.hasOwn(formats, format) || format === 'markdown'),
    )
    ensure(!ancestors(state, input.path), 'VERSION_CONFLICT')
    const data = files.importData(input.path, format === 'xmind')
    let root
    try {
      root = assign(decode('.' + format, data, input.path.split('/').pop().split('.')[0], xml))
    } catch {
      throw Error('INVALID_INPUT')
    }
    files.save({
      path: input.target,
      text: '',
      directory: true,
      template: { 'map.json': JSON.stringify(root, null, 2) },
    })
    return input.target
  }
  const project = p || input.path
  ensure(
    project &&
      project
        .split('/')
        .every((part) => part && part !== '.studio' && part !== '.' && part !== '..') &&
      projectAt(project)?.projectType === 'files:mindmap',
    'INVALID_PROJECT',
  )
  const path = project + '/map.json'
  if (command === 'map-stamp') return files.stamp(path)
  const raw = files.read(path)
  let root
  try {
    root = parse(raw.text)
  } catch {
    throw Error('INVALID_PROJECT')
  }
  if (command === 'export-resource' || command === 'convert-resource') {
    ensure(!ancestors(state, project), 'VERSION_CONFLICT')
    const format = ext(input.target)
    ensure(Object.hasOwn(formats, format))
    const bytes = await encode(root, format, xml).arrayBuffer()
    ensure(files.read(path).revision === raw.revision, 'VERSION_CONFLICT')
    files.exportData(input.target, bytes, format === 'xmind')
    return input.target
  }
  function index() {
    const rows = new Map()
    function visit(node, parentId = '', i = 0, route = 'root') {
      const id = node.id || route
      rows.set(id, { node, id, title: node.title, parentId, index: i })
      node.children.forEach((child, j) => visit(child, id, j, route + '-' + j))
    }
    visit(root)
    return rows
  }
  const rows = index(),
    plain = ({ id, title, parentId, index }) => ({ id, title, parentId, index })
  const get = (table, id) => {
    const row = table.get(id)
    ensure(row, 'NOT_FOUND')
    return row
  }
  const topics = Array.from(rows.values(), plain)
  switch (command) {
    case 'get-mindmap':
      return { revision: raw.revision, stable: !!root.id, topics }
    case 'get-topic':
      return plain(get(rows, input.id))
    case 'list-topics':
      return topics.filter((n) => input.parentId === undefined || n.parentId === input.parentId)
    case 'search-topics':
      return topics.filter((n) => n.title.toLowerCase().includes(input.query.toLowerCase()))
    case 'get-topic-path': {
      let n = get(rows, input.id),
        result = []
      while (n) {
        result.unshift(n.id)
        n = rows.get(n.parentId)
      }
      return result
    }
  }
  ensure(raw.editableText, 'READ_ONLY')
  ensure(raw.revision === input.expectedRevision && !ancestors(state, project), 'VERSION_CONFLICT')
  const ids = []
  if (command === 'upgrade-mindmap') {
    ensure(input.confirm === true && !root.id)
    assign(root)
  } else {
    ensure(root.id, 'INVALID_PROJECT')
    const ops = command === 'batch-topics' ? input.operations : [{ ...input, op: command }]
    ensure(ops.length && ops.length <= 100)
    for (const op of ops) {
      const table = index()
      const current = op.op === 'create-topic' ? null : get(table, op.id)
      const node = current?.node || { id: createResourceId(), children: [] }
      if (['update-topic', 'create-topic'].includes(op.op)) {
        ensure(typeof op.title === 'string' && op.title.trim() && op.title.length <= 4096)
        node.title = op.title
      }
      let result = node
      switch (op.op) {
        case 'update-topic':
          break
        case 'delete-topic':
          ensure(current.parentId)
          get(table, current.parentId).node.children.splice(current.index, 1)
          break
        case 'reorder-topics': {
          const order = op.order
          ensure(
            order &&
              new Set(order).size === node.children.length &&
              order.length === node.children.length,
          )
          node.children = order.map((id) => {
            const child = get(table, id)
            ensure(child.parentId === node.id)
            return child.node
          })
          break
        }
        case 'create-topic':
        case 'duplicate-topic':
        case 'move-topic': {
          if (op.op === 'move-topic') {
            ensure(current.parentId)
            get(table, current.parentId).node.children.splice(current.index, 1)
          }
          if (op.op === 'duplicate-topic') result = assign(structuredClone(node))
          const target = get(index(), op.parentId ?? current?.parentId).node.children
          const i = op.index ?? target.length
          ensure(Number.isInteger(i) && i >= 0 && i <= target.length)
          target.splice(i, 0, result)
          break
        }
        default:
          throw Error('INVALID_INPUT')
      }
      ids.push(result.id)
      try {
        parse(JSON.stringify(root))
      } catch {
        throw Error('INVALID_INPUT')
      }
    }
  }
  const text = JSON.stringify(root, null, 2)
  const { revision } = files.save({ path, revision: raw.revision, text })
  return { revision, ids }
}
