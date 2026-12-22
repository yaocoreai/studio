export default function ({ service, action, event, context }) {
  const project = { project: 'string' },
    node = { ...project, id: 'string' },
    topic = { id: 'string', parentId: 'string', index: 'integer', title: 'string' },
    write = { ...project, expectedRevision: 'string' },
    result = { revision: 'string', ids: ['string'] }
  const rw = 'read write'
  service(
    'get-mindmap',
    "Read mind map",
    project,
    { revision: 'string', stable: 'boolean', topics: [topic] },
    'read',
  )
  service(
    'validate-mindmap',
    "Validate mind map",
    { text: 'string' },
    'boolean',
    undefined,
    'pure',
  )
  service(
    'list-topics',
    "List topics",
    { ...project, 'parentId?': 'string' },
    [topic],
    'read',
  )
  service(
    'search-topics',
    "Search topics",
    { ...project, query: 'string' },
    [topic],
    'read',
  )
  service('get-topic', "Read topic", node, topic, 'read')
  service('get-topic-path', "Topic path", node, ['string'], 'read')
  for (const [id, label, fields] of [
    ['upgrade-mindmap', "Enable stable topic IDs", { confirm: 'boolean' }],
    [
      'create-topic',
      "Create topic",
      { parentId: 'string', title: 'string', 'index?': 'integer' },
    ],
    ['update-topic', "Update topic", { id: 'string', title: 'string' }],
    ['delete-topic', "Delete topic", { id: 'string' }],
    [
      'move-topic',
      "Move topic",
      { id: 'string', parentId: 'string', 'index?': 'integer' },
    ],
    [
      'duplicate-topic',
      "Duplicate topic",
      { id: 'string', 'parentId?': 'string', 'index?': 'integer' },
    ],
    ['reorder-topics', "Reorder topics", { id: 'string', order: ['string'] }],
    [
      'batch-topics',
      "Batch topic changes",
      {
        operations: [
          {
            op: 'string',
            'id?': 'string',
            'parentId?': 'string',
            'title?': 'string',
            'index?': 'integer',
            'order?': ['string'],
          },
        ],
      },
    ],
  ])
    service(id, label, { ...write, ...fields }, result, rw, 'write')
  service('list-converters', "Conversion formats", {}, ['string'])
  for (const [id, label] of [
    ['import-resource', "Import mind map"],
    ['export-resource', "Export mind map"],
    ['convert-resource', "Convert mind map"],
  ])
    service(id, label, { path: 'string', target: 'string' }, 'string', rw, 'write')
  context('active-mindmap', "Active mind map", 'string', 'read', 'active-mindmap')
  context('selected-topic', "Selected topic", 'string', 'read', 'selection')
  event('mindmap-changed', "Mind map revision changed", 'read', 'map-stamp', project)
  event('topic-selection-changed', "Topic selection changed", 'read', 'selection')
  event('mindmap-view-changed', "Map appearance changed", 'read', 'appearance')
  for (const [id, label, extra] of [
    ['focus-topic', "Focus topic", { id: 'string' }],
    ['edit-topic', "Edit topic", { id: 'string' }],
    ['expand-topic', "Expand topic", { id: 'string' }],
    ['collapse-topic', "Collapse topic", { id: 'string' }],
    ['set-mindmap-layout', "Map layout", { value: 'string' }],
    ['set-mindmap-connection', "Map connections", { value: 'string' }],
    ['fit-mindmap', "Fit map", {}],
    ['center-mindmap', "Center map", {}],
    ['undo-mindmap', "Undo map change", {}],
    ['redo-mindmap', "Redo map change", {}],
  ])
    action(
      id,
      label,
      { path: 'string', ...extra },
      id,
      ['edit-topic', 'undo-mindmap', 'redo-mindmap'].includes(id) ? rw : 'read',
    )
  event('resource-changed', "File revision changed", 'read', 'resource-stamp', {
    path: 'string',
  })
  event(
    'dirty-state-changed',
    "Unsaved changes",
    'workspace.tabs.read',
    'dirty-stamp',
    { path: 'string' },
  )
  service(
    'get-metadata',
    "File metadata",
    { path: 'string' },
    { name: 'string', ext: 'string', dir: 'boolean', readOnly: 'boolean' },
    'read',
  )
  const scope = { 'dir?': 'boolean' }
  const text = { text: 'string' },
    viewer = {
      id: 'string',
      owner: 'string',
      role: 'string',
      capabilities: ['string'],
      extensions: ['string'],
      'projectType?': 'string',
    }
  service('list-formats', "List extensions by file or directory", scope, [
    'string',
  ])
  service('list-viewers', "List viewers by file or directory", scope, [
    viewer,
  ])
  service(
    'get-capabilities',
    "Declared viewer capabilities",
    { owner: 'string', id: 'string' },
    ['string'],
  )
  service(
    'detect-format',
    "Find viewers by resource kind and extension",
    { name: 'string', ...scope },
    [viewer],
  )
  event(
    'viewers-changed',
    "Viewer registry changed",
    undefined,
    'list-viewers',
    scope,
  )
  const pure = (id, title, out) => service(id, title, text, out, undefined, 'pure')
  pure('text-statistics', "Text statistics", {
    characters: 'integer',
    lines: 'integer',
    bytes: 'integer',
  })
  pure('detect-line-ending', "Detect line ending", 'string')
  pure('validate-json', "Validate JSON", 'boolean')
  pure('format-json', "Format JSON", 'string')
  pure('markdown-outline', "Markdown outline", [
    { title: 'string', depth: 'integer', line: 'integer' },
  ])
  for (const [id, title] of [
    ['links', "Links"],
    ['images', "Images"],
  ])
    pure('markdown-' + id, title, [{ url: 'string', line: 'integer' }])
  pure('markdown-tasks', "Markdown tasks", [
    { title: 'string', done: 'boolean', line: 'integer' },
  ])
  action(
    'request-edit',
    "Markdown source",
    { path: 'string' },
    'request-edit',
    'files.editor.run',
  )
  action(
    'reveal-heading',
    "Reveal heading",
    { path: 'string', index: 'integer' },
    'reveal-heading',
    'files.editor.run',
  )
  action(
    'preview-patch',
    "Review text changes",
    {
      path: 'string',
      baseRevision: 'string',
      edits: [{ start: 'integer', end: 'integer', text: 'string' }],
    },
    'preview-patch',
    'read write',
  )
}
