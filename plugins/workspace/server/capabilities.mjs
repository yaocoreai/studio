import { resources } from './resources.mjs'
export async function execute(id, input, context) {
  const { name, readonly, state, entries, files, isProject, identify, config } = context
  if (
    [
      'list-converters',
      'convert-resource',
      'import-resource',
      'export-resource',
      'list-resource-types',
      'list-creators',
      'get-resource-type',
      'resolve-resource',
      'get-create-schema',
      'preview-create',
      'create-resource',
    ].includes(id)
  )
    return resources(id, input, context)
  const items = (key) =>
    (state[key] || [])
      .filter((r) => typeof r?.path === 'string')
      .map((r) => ({ path: r.path, dir: !!r.dir }))
  const active = items('tabs').find((r) => r.path === state.active) ||
    items('tabs')[0] || { path: '', dir: true }
  switch (id) {
    case 'get-info':
      return { name, readonly }
    case 'list-tabs':
      return items('tabs')
    case 'get-active-resource':
      return active
    case 'get-current-folder': {
      const tab = state.tabs?.find((item) => item.path === active.path)
      const ext = active.path.match(/\.[^./]+$/)?.[0].toLowerCase() || ''
      const viewer = tab?.viewer
        ? { owner: tab.viewerOwner, id: tab.viewer }
        : config.slotAssociations?.[JSON.stringify(['resource.views', true, ext])]
      const browsing = tab?.browseFolder || (viewer?.owner === 'workspace' && viewer.id === 'folder-browser')
      return active.dir && (browsing || !isProject({ ...active, ext }))
        ? active.path
        : active.path.split('/').slice(0, -1).join('/')
    }
    case 'list-favorites':
      return items('favorites')
    case 'is-favorite':
      return items('favorites').some((r) => r.path === input.path)
    case 'list-recent':
      return items('recent')
    case 'list-projects': {
      const { folders, partial } = await files.overview(true, identify)
      return {
        projects: folders
          .filter((i) => i.project && i.projectType)
          .map(({ path, dir, projectType }) => ({ path, dir, projectType })),
        partial,
      }
    }
    case 'list-project-types':
    case 'list-templates':
      return entries(id === 'list-templates' ? 'project.templates' : 'project.types').map(
        ({ id, owner }) => ({ id, owner }),
      )
    default:
      throw Error('NOT_FOUND')
  }
}
