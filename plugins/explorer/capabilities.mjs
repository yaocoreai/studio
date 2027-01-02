export default function ({ service, context, event, action }) {
  const resource = {
      type: 'string',
      title: 'string',
      dir: 'boolean',
      extensions: ['string'],
      'operations?': ['string'],
      'createExtensions?': ['string'],
    },
    type = { type: 'string' },
    creation = {
      'useFileName?': 'boolean',
      'type?': 'string',
      'dir?': 'boolean',
      path: 'string',
      'values?': 'string',
    },
    plan = { path: 'string', files: ['string'] }
  service('list-resource-types', "List resource types", {}, [resource])
  service('list-converters', "Resource conversion", {}, [
    { ...resource, operation: 'string', targets: ['string'], service: 'string' },
  ])
  for (const [id, title] of [
    ['convert-resource', "Convert resource"],
    ['import-resource', "Import resource"],
    ['export-resource', "Export resource"],
  ]) {
    const converter = service(
      id,
      title,
      { path: 'string', target: 'string', 'converter?': 'string' },
      'string',
      'read write',
      'write',
    )
    const exporting = id === 'export-resource'
    converter.example = JSON.stringify(
      exporting
        ? { path: 'Plan.mindmap', target: 'Plan.opml', converter: 'files:mindmap.export' }
        : { path: 'Plan.md', target: 'Plan.mindmap', converter: 'files:mindmap.import' },
    )
    converter.exampleConsumes = [exporting ? 'files.export-resource' : 'files.import-resource']
  }
  service('list-creators', "List creators", {}, [resource])
  service('get-resource-type', "Resource type details", type, resource)
  service(
    'resolve-resource',
    "Resolve resource type",
    { path: 'string' },
    [resource],
    'read',
  )
  service('get-create-schema', "Creation form schema", type, 'string').example =
    JSON.stringify({ type: 'files:mindmap' })
  const example = JSON.stringify({
    path: 'Plan.mindmap',
    dir: true,
    values: JSON.stringify({ title: 'Plan' }),
  })
  service('preview-create', "Preview creation", creation, plan, 'read').example = example
  service(
    'create-resource',
    "Create file from template",
    creation,
    plan,
    'read write',
    'write',
  ).example = example
  action(
    'request-create',
    "New file with selected type",
    type,
    'request-create',
    'read',
  )
  for (const [id, title] of [
    ['pick-file', "Choose a file"],
    ['pick-folder', "Choose a folder"],
  ])
    action(id, title, {}, id, undefined, 'string')
  action(
    'open-with',
    "Open with viewer",
    { path: 'string', owner: 'string', id: 'string' },
    'open-with',
    'read',
  )
  action(
    'request-file-operation',
    "Confirm file operation",
    { paths: ['string'], operation: 'string', 'target?': 'string' },
    'request-file-operation',
    'read write',
  )
  action('add-favorites', "Favorites", { paths: ['string'] }, 'add-favorites', 'explorer.favorites.write read')
  const openAction=action(
    'open-resources',
    "Open resources",
    { paths: ['string'], 'intent?':'string' },
    'open-resources',
    'read',
  )
  openAction.implements='resource.open'
  openAction.acceptsMounted=true
  const revealAction=action(
    'reveal-resource',
    "Reveal in tree",
    { path: 'string' },
    'reveal-resource',
    'read',
  )
  revealAction.implements='resource.reveal'
  revealAction.acceptsMounted=true
  action(
    'open-archive',
    "Compress folder dialog",
    { path: 'string' },
    'open-archive',
    'read',
  )
  const item = { path: 'string', dir: 'boolean' },
    tabs = 'explorer.tabs.read',
    fav = 'explorer.favorites.read'
  service(
    'get-info',
    "Explorer summary",
    {},
    { name: 'string', readonly: 'boolean' },
  )
  service(
    'list-projects',
    "Discover projects",
    {},
    { projects: [{ ...item, projectType: 'string' }], partial: 'boolean' },
    'explorer.projects.read',
  )
  service('list-project-types', "Project types", {}, [{ id: 'string', owner: 'string' }])
  service('list-templates', "Project templates", {}, [{ id: 'string', owner: 'string' }])
  service('list-tabs', "Open tabs", {}, [item], tabs)
  service('get-active-resource', "Active resource", {}, item, tabs)
  service('get-current-folder', "Current folder", {}, 'string', tabs)
  service('list-favorites', "Favorites", {}, [item], fav)
  service('is-favorite', "Is favorite", { path: 'string' }, 'boolean', fav)
  service('list-recent', "Recent items", {}, [item], 'explorer.recent.read')
  for (const [key, label, output, perm, command] of [
    ['tabs', "Tabs", [item], tabs, 'list-tabs'],
    ['active-resource', "Active resource", item, tabs, 'get-active-resource'],
    ['folder', "Folder", 'string', tabs, 'get-current-folder'],
    ['favorites', "Favorites", [item], fav, 'list-favorites'],
    ['recent', "Recent items", [item], 'explorer.recent.read', 'list-recent'],
  ]) {
    context(key, label, output, perm, command)
    event(key + '-changed', label, perm, command)
  }
  for (const [id, label] of Object.entries({
    'open-resource': "Open resource",
    'focus-tab': "Focus tab",
    'close-tab': "Close tab",
    'add-favorite': "Add favorite",
    'remove-favorite': "Remove favorite",
  }))
    action(
      id,
      label,
      { path: 'string' },
      id,
      id === 'open-resource'
        ? 'read'
        : id === 'add-favorite'
          ? 'explorer.favorites.write read'
          : id === 'remove-favorite'
            ? 'explorer.favorites.write'
            : undefined,
    )
  for (const [id, label] of Object.entries({
    'create-file': "New file",
    'create-folder': "New folder",
    'create-project': "New file with project type",
    refresh: "Refresh",
  }))
    action(id, label, {}, id)
}
