export default function ({ service: declare, action, context, event }) {
  // Deliberately exclude private extension state and interactive actions.
  const delegated = new Set([
    'list-document-languages','resolve-document-entry','get-project','get-project-status',
    'list-project-files','create-project','verify-resource','create-tasks','update-project',
    'validate-project','set-project-status','get-board','get-board-summary','list-columns',
    'list-tasks','get-task','create-task','update-task','move-task','complete-task',
    'attach-resource','detach-resource','list-nodes','get-node','create-node','move-node','update-node',
  ])
  const service=(...args)=>{
    const row=declare(...args)
    if(row && row.kind==='service' && row.input.properties?.project && delegated.has(row.id) &&
      ['read','write'].includes(row.effect)) Object.assign(row,{expose:['cli','mcp'],confirmOnce:true})
    return row
  }
  const project = { project: 'string' },
    task = { ...project, id: 'string' },
    rev = { revision: 'string' }
  const card = {
    id: 'string',
    title: 'string',
    columnId: 'string',
    notes: 'string',
    files: ['string'],
  }
  const column = { id: 'string', name: 'string', done: 'boolean', color: 'string' }
  const node = { id: 'string', title: 'string', x: 'number', y: 'number', component: 'string' }
  const info = 'project.info.read',
    read = 'project.tasks.read',
    canvas = 'project.canvas.read'
  const write = (id, label, fields, scope = 'tasks') =>
    service(
      id,
      label,
      { ...project, ...fields, expectedRevision: 'string' },
      { ...rev, id: 'string' },
      'project.' + scope + '.read project.' + scope + '.write',
      'write',
    )
  service(
    'list-document-languages',
    "Document languages",
    project,
    [{ language: 'string', entry: 'string' }],
    'read project.info.read',
  )
  service(
    'resolve-document-entry',
    "Resolve document entry",
    project,
    {
      base: 'string',
      entry: 'string',
      language: 'string',
      matchedLanguage: 'string',
      following: 'boolean',
    },
    'read project.info.read',
  )
  service(
    'get-project',
    "Project information",
    project,
    { ...rev, title: 'string', status: 'string', id: 'string' },
    info,
  )
  service(
    'get-project-status',
    "Project status",
    project,
    { ...rev, status: 'string' },
    info,
  )
  service(
    'list-project-files',
    "Top-level project resources",
    project,
    [{ path: 'string', dir: 'boolean' }],
    'read',
  )
  service('create-project','Create document',{...project,body:'string'},rev,'write project.info.write','write')
  service('verify-resource','Document diagnostics',project,
    {...rev,valid:'boolean',tasks:'integer',nodes:'integer',compiled:'boolean',errors:['string']},
    'read project.info.read project.tasks.read project.canvas.read')
  write('create-tasks','Add tasks in one revision',{tasks:[{title:'string',columnId:'string','notes?':'string'}]})
  write('update-project','Edit project details',{title:'string',description:'string'},'info')
  service('validate-project', "Validate project", project, 'boolean', info)
  write('set-project-status', "Set project status", { status: 'string' }, 'info')
  service(
    'get-board',
    "Board",
    project,
    { ...rev, status: 'string', columns: [column], tasks: [card] },
    read + ' ' + info,
  )
  service(
    'get-board-summary',
    "Task counts",
    project,
    { ...rev, total: 'integer', completed: 'integer' },
    read,
  )
  service(
    'list-columns',
    "Task status columns",
    project,
    { ...rev, columns: [column] },
    read,
  )
  service(
    'list-tasks',
    "List tasks",
    { ...project, 'completed?': 'boolean', 'columnId?': 'string', 'query?': 'string' },
    { ...rev, tasks: [card] },
    read,
  )
  service('get-task', "Task details", task, { ...rev, task: card }, read)
  service(
    'get-task-extension',
    "Own task data",
    task,
    { ...rev, value: 'string', present: 'boolean' },
    read,
  )
  write('create-task', "Create task", {
    title: 'string',
    columnId: 'string',
    'notes?': 'string',
  })
  write('update-task', "Edit task", {
    id: 'string',
    'title?': 'string',
    'notes?': 'string',
  })
  write('move-task', "Move task", { id: 'string', columnId: 'string' })
  write('complete-task', "Complete task", { id: 'string' })
  write('set-task-extension', "Set own task data", { id: 'string', value: 'string' })
  write('remove-task-extension', "Remove own task data", { id: 'string' })
  write('attach-resource', "Attach project file", { id: 'string', file: 'string' })
  write('detach-resource', "Detach file", { id: 'string', file: 'string' })
  service('list-nodes', "Canvas nodes", project, { ...rev, nodes: [node] }, canvas)
  service('get-node', "Canvas node", task, { ...rev, node }, canvas)
  write(
    'create-node',
    "Create note",
    { x: 'number', y: 'number', text: 'string' },
    'canvas',
  )
  write('move-node', "Move node", { id: 'string', x: 'number', y: 'number' }, 'canvas')
  write('update-node', "Edit note", { id: 'string', text: 'string' }, 'canvas')
  for (const [id, title] of [
    ['open-task', "Open task"],
    ['delete-task', "Confirm task deletion"],
    ['remove-node', "Confirm node removal"],
  ])
    action(
      id,
      title,
      { path: 'string', id: 'string', expectedRevision: 'string' },
      id,
      id === 'open-task'
        ? 'project.tasks.read project.dialogs.run'
        : id === 'delete-task'
          ? 'project.tasks.write project.tasks.read'
          : 'project.canvas.write project.canvas.read',
    )
  context('active-project', "Active project", 'string', 'explorer.tabs.read')
  for (const [id, title] of [
    ['task', "Task changes"],
    ['completion', "Completion changes"],
  ])
    event(id + '-changed', title, read, id + '-stamp', { project: 'string' })
  event('status-changed', "Project status changed", info, 'status-stamp', {
    project: 'string',
  })
  for (const [id, title, perm] of [
    ['board', "Board", read],
    ['canvas', "Canvas", canvas],
    ['project', "Project", info],
  ])
    event(id + '-changed', title, perm, id + '-stamp', { project: 'string' })
  for (const [id, title] of Object.entries({
    'open-project-settings': "Project settings",
    'open-import': "Import",
    'open-export': "Export",
    'open-board': "Board",
    'open-canvas': "Canvas",
    'zoom-to-fit': "Fit canvas",
    'focus-node': "Focus node",
  }))
    action(
      id,
      title,
      id === 'focus-node' ? { path: 'string', id: 'string' } : { path: 'string' },
      id,
      'project.dialogs.run read',
    )
}
