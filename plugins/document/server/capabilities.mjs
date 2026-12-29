import {diagnostics} from './diagnostics.mjs'
import { documentEntries } from '../src/document-entry.ts'
import { randomUUID } from 'node:crypto'
import {
  template,
  parseBoard,
  indexFile,
  packIndex,
  readIndex,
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
      return projectAt(state.active).projectType === 'document:ai' ? state.active : ''
    } catch {
      return ''
    }
  }
  const p = a.project
  ensure(
    p.toLowerCase().endsWith('.ax') &&
      !p.includes('\\') &&
      p.split('/').every((x) => x && x !== '.' && x !== '..' && x !== '.studio'),
    'INVALID_PROJECT',
  )
  if(command==='create-project'){
    ensure(a.body.trim().length && Buffer.byteLength(a.body)<=1024*1024)
    files.save({path:p,directory:true,text:'',template:{...template,'index.mdx':a.body}})
    return {revision:files.read(p+'/'+indexFile).revision}
  }
  ensure(projectAt(p).projectType === 'document:ai', 'INVALID_PROJECT')
  const path = (name) => p + '/' + name
  const info = files.read(path(indexFile))
  const index = readIndex(info.text)
  const meta = index.project
  ensure(
    typeof meta.title === 'string' && typeof meta.id === 'string' && meta.id,
    'INVALID_PROJECT',
  )
  const status = projectStatus(meta.status)
  function save(section, value, id) {
    ensure(info.revision === a.expectedRevision, 'VERSION_CONFLICT')
    ensure(
      !Object.keys(state).some(
        (k) => state[k] && (k === 'dirty:' + p || k.startsWith('dirty:' + p + '/')),
      ),
      'VERSION_CONFLICT',
    )
    ensure(info.editableText, 'READ_ONLY')
    const text = packIndex(index, section, value)
    const result = files.save({ path: path(indexFile), text, revision: info.revision, returnRead: true })
    ensure(!result.protectedFields && (result.text === undefined || result.text === text), 'READ_ONLY')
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
    case 'verify-resource':
      return diagnostics(files,p,info,index,config)
    case 'update-project':
      ensure(a.title.trim() && a.title.length<=512 && a.description.length<=8192)
      return save('project', { ...meta, title: a.title, description: a.description }, meta.id)
    case 'validate-project':
      return true
    case 'get-project':
      return { id: meta.id, title: meta.title, status, revision: info.revision }
    case 'get-project-status':
      return { status, revision: info.revision }
    case 'set-project-status':
      ensure(projectStatuses.includes(a.status))
      return save('project', { ...meta, status: a.status }, meta.id)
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
    case 'canvas-stamp':
      return info.revision
  }
  if (command.endsWith('-node') || command === 'list-nodes') {
    const layout = index.canvas
    const nodes = layout.nodes
    if (command === 'list-nodes') return { revision: info.revision, nodes: nodes.map(resource) }
    const n =
      command === 'create-node'
        ? { id: randomUUID(), component: 'Note', width: 225, height: 160 }
        : required(nodes.find((n) => n.id === a.id))
    if (command === 'get-node') return { revision: info.revision, node: resource(n) }
    if (command === 'create-node') nodes.push(n)
    if (a.x !== undefined) {
      ensure(Math.abs(a.x) < 1e7 && Math.abs(a.y) < 1e7)
      Object.assign(n, { x: a.x, y: a.y })
    }
    if (a.text !== undefined) {
      ensure(n.component === 'Note' && a.text.length <= 65536)
      n.props = { ...n.props, text: a.text }
    }
    return save('canvas', layout, n.id)
  }
  let board
  try {
    board = parseBoard(index.board)
  } catch {
    throw Error('INVALID_BOARD')
  }
  const { cards, columns } = board,
    revision = info.revision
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
    case 'create-tasks':
      ensure(a.tasks.length>0 && a.tasks.length<=256)
      for(const entry of a.tasks){
        ensure(entry.title.trim() && columns.some(c=>c.id===entry.columnId))
        id=randomUUID()
        cards.push({id,title:entry.title,notes:entry.notes||'',column:entry.columnId,files:[]})
      }
      break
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
  return save('board', parseBoard(board), id)
}
