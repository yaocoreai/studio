import { documentEntries } from '../src/document-entry.ts'
import { randomUUID } from 'node:crypto'
import {
  parseBoard,
  packBoard,
  boardFile,
  emptyBoard,
  projectStatus,
  projectStatuses,
} from '../src/model.ts'
const ensure = (ok, code = 'INVALID_INPUT') => {
  if (!ok) throw Error(code)
}
const required = (v) => {
  ensure(v, 'NOT_FOUND')
  return v
}
const resource = (n) => ({
  id: n.id || '',
  title: n.title || '',
  component: n.component || '',
  x: n.x,
  y: n.y,
})
const card = ({ id, title, column, notes, files }) => ({
  id,
  title,
  columnId: column,
  notes,
  files,
})
export function execute(command, a, { files, state, caller, projectAt, config }) {
  if (command === 'active-project') {
    if (!state.active) return ''
    try {
      return projectAt(state.active).projectType === 'interactive-document:ai' ? state.active : ''
    } catch {
      return ''
    }
  }
  const p = a.project
  ensure(
    p.toLowerCase().endsWith('.ai') &&
      !p.includes('\\') &&
      p.split('/').every((x) => x && x !== '.' && x !== '..' && x !== '.studio'),
    'INVALID_PROJECT',
  )
  ensure(projectAt(p).projectType === 'interactive-document:ai', 'INVALID_PROJECT')
  const path = (name) => p + '/' + name
  const info = files.read(path('studio.json'))
  const meta = JSON.parse(info.text)
  ensure(
    meta?.version === 1 && typeof meta.title === 'string' && typeof meta.id === 'string' && meta.id,
    'INVALID_PROJECT',
  )
  const status = projectStatus(meta.status)
  function save(name, raw, text, id) {
    ensure((raw?.revision ?? 'new') === a.expectedRevision, 'VERSION_CONFLICT')
    ensure(
      !Object.keys(state).some(
        (k) => state[k] && (k === 'dirty:' + p || k.startsWith('dirty:' + p + '/')),
      ),
      'VERSION_CONFLICT',
    )
    ensure(!raw || raw.editableText, 'READ_ONLY')
    const result = files.save({ path: path(name), text, revision: raw?.revision })
    return { id, revision: result.revision }
  }
  switch (command) {
    case 'list-document-languages':
    case 'resolve-document-entry':
      return documentEntries(files.list(p), meta.entry, config, files.list).then(
        ({ variants, resolved }) => (command === 'list-document-languages' ? variants : resolved),
        () => {
          throw Error('UNAVAILABLE')
        },
      )
    case 'validate-project':
      return true
    case 'get-project':
      return { id: meta.id, title: meta.title, status, revision: info.revision }
    case 'get-project-status':
      return { status, revision: info.revision }
    case 'set-project-status':
      ensure(projectStatuses.includes(a.status))
      return save(
        'studio.json',
        info,
        JSON.stringify({ ...meta, status: a.status }, null, 2),
        meta.id,
      )
    case 'list-project-files':
      return files
        .list(p)
        .filter((r) => !r.guarded && !r.blocked)
        .map(({ path, dir }) => ({ path, dir }))
    case 'status-stamp':
      return status
    case 'project-stamp':
      return info.revision
    case 'board-stamp':
    case 'canvas-stamp': {
      const file = command === 'board-stamp' ? boardFile : 'canvas.json'
      return files.list(p).some((f) => f.name === file) ? files.stamp(path(file)) : 'new'
    }
  }
  if (command.endsWith('-node') || command === 'list-nodes') {
    const raw = files.read(path('canvas.json')),
      layout = JSON.parse(raw.text)
    ensure(layout.version === 1 && Array.isArray(layout.nodes), 'INVALID_PROJECT')
    const nodes = layout.nodes
    if (command === 'list-nodes') return { revision: raw.revision, nodes: nodes.map(resource) }
    const n =
      command === 'create-node'
        ? { id: randomUUID(), component: 'Note', width: 225, height: 160 }
        : required(nodes.find((n) => n.id === a.id))
    if (command === 'get-node') return { revision: raw.revision, node: resource(n) }
    if (command === 'create-node') nodes.push(n)
    if (a.x !== undefined) {
      ensure(Math.abs(a.x) < 1e7 && Math.abs(a.y) < 1e7)
      Object.assign(n, { x: a.x, y: a.y })
    }
    if (a.text !== undefined) {
      ensure(n.component === 'Note' && a.text.length <= 65536)
      n.props = { ...n.props, text: a.text }
    }
    return save('canvas.json', raw, JSON.stringify(layout, null, 2), n.id)
  }
  const raw = files.list(p).some((f) => f.name === boardFile) ? files.read(path(boardFile)) : null
  let board
  try {
    board = parseBoard(raw ? JSON.parse(raw.text) : structuredClone(emptyBoard))
  } catch {
    throw Error('INVALID_BOARD')
  }
  const { cards, columns } = board,
    revision = raw?.revision ?? 'new'
  const done = (t) => columns.some((c) => c.id === t.column && c.done)
  const list = () => columns.map(({ id, name, color, done }) => ({ id, name, color, done }))
  const task = () => required(cards.find((t) => t.id === a.id))
  if (command === 'create-task' || command === 'move-task')
    ensure(columns.some((c) => c.id === a.columnId))
  if (command === 'create-task' || command === 'update-task') {
    if (a.title !== undefined) ensure(a.title.trim().length > 0)
    if (command === 'update-task') ensure(a.title !== undefined || a.notes !== undefined)
  }
  let id = a.id
  switch (command) {
    case 'task-stamp':
      return cards.map(card)
    case 'completion-stamp':
      return cards
        .filter(done)
        .map((t) => t.id)
        .sort()
    case 'get-board':
      return { revision, status, columns: list(), tasks: cards.map(card) }
    case 'get-board-summary':
      return { revision, total: cards.length, completed: cards.filter(done).length }
    case 'list-columns':
      return { revision, columns: list() }
    case 'list-tasks':
      return {
        revision,
        tasks: cards
          .filter(
            (t) =>
              (a.completed === undefined || done(t) === a.completed) &&
              (!a.columnId || t.column === a.columnId) &&
              (!a.query || (t.title + ' ' + t.notes).includes(a.query)),
          )
          .map(card),
      }
    case 'get-task':
      return { revision, task: card(task()) }
    case 'get-task-extension': {
      const ext = task().extensions ?? {}
      const present = Object.hasOwn(ext, caller)
      return { revision, present, value: present ? String(ext[caller]) : '' }
    }
    case 'set-task-extension':
    case 'remove-task-extension': {
      const t = task()
      ensure(!t.extensions || (typeof t.extensions === 'object' && !Array.isArray(t.extensions)))
      t.extensions ??= {}
      if (command === 'set-task-extension') {
        ensure(a.value.length <= 8192)
        t.extensions[caller] = a.value
      } else delete t.extensions[caller]
      break
    }
    case 'create-task':
      id = randomUUID()
      cards.push({ id, title: a.title, notes: a.notes || '', column: a.columnId, files: [] })
      break
    case 'update-task': {
      const t = task()
      if (a.title !== undefined) t.title = a.title
      if (a.notes !== undefined) t.notes = a.notes
      break
    }
    case 'move-task':
      task().column = a.columnId
      break
    case 'complete-task':
      task().column = required(columns.find((c) => c.done)).id
      break
    case 'attach-resource':
    case 'detach-resource': {
      const t = task()
      ensure(
        !a.file.includes('\\') &&
          a.file.split('/').every((s) => s && s !== '.' && s !== '..' && s !== '.studio'),
      )
      if (command === 'attach-resource') {
        const dir = a.file.split('/').slice(0, -1).join('/')
        ensure(
          files
            .list(dir ? path(dir) : p)
            .some((f) => f.path === path(a.file) && !f.dir && !f.blocked && !f.guarded),
        )
        if (!t.files.includes(a.file)) t.files.push(a.file)
      } else t.files = t.files.filter((f) => f !== a.file)
      break
    }
    default:
      throw Error('NOT_FOUND')
  }
  return save(boardFile, raw, packBoard(board), id)
}
