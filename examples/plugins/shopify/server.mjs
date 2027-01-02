import { resolve, isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
function projectPath(project) {
  if (
    !project ||
    !project.endsWith('.shopify') ||
    project.replace(/^\//, '').split('/').some((p) => !p || p === '.' || p === '..' || /[\\\x00-\x1f]/.test(p))
  )
    throw Error('Invalid project')
  return project
}
export function activate() {
  return { execute }
}

async function execute({ command, payload }, ctx) {
  if (command === 'preview') {
    const { theme, start } = payload
    const project = projectPath(payload.project)
    if (!/^[a-zA-Z0-9_-]+$/.test(theme)) throw Error('Invalid theme')
    if (!ctx.root && !isAbsolute(project)) throw Error('Absolute project path required')
    const dir = resolve(ctx.root || '', project, 'themes', theme)
    if (start === false) return ctx.tasks.stop(dir)
    if (start !== true) throw Error('Confirmation required')
    const { text } = await ctx.resources.read(dir + '/package.json')
    if (typeof JSON.parse(text).scripts?.dev !== 'string') throw Error('No development script')
    await ctx.tasks.start(dir, 'npm', ['run', 'dev'], dir)
    return true
  }
  const { uri } = payload
  if (!uri.startsWith('studio://shopify/')) throw Error('Invalid URI')
  const parts = uri.slice('studio://shopify/'.length).split('/').map(decodeURIComponent)
  if (parts.some((p) => p.includes('/'))) throw Error('Invalid path')
  const end = parts.findIndex((p) => p.endsWith('.shopify'))
  if (end < 0) throw Error('Open a project')
  const project = projectPath('/' + parts.slice(0, end + 1).join('/'))
  const tail = parts.slice(end + 1)
  if (tail.length > 2 || tail.some(part => !part) || (command === 'list' && tail.length > 1))
    throw Error('Invalid path')
  const [area, id] = tail
  if (command === 'list' && !area)
    return {
      items: ['products', 'collections', 'pages', 'themes'].map((key) => ({
        id: key,
        label: key,
        uri: uri + '/' + key,
        expandable: true,
        openable: false,
      })),
    }
  if (command === 'list' && area === 'themes') {
    const themes = await ctx.resources.list(project + '/themes')
    return {
      items: themes
        .filter((t) => t.dir)
        .map(({ name }) => ({
          id: name,
          label: name,
          expandable: true,
          openable: false,
          uri: 'studio://file' + pathToFileURL(resolve(project, 'themes', name)).pathname,
        })),
    }
  }
  if (!['products', 'collections', 'pages'].includes(area)) throw Error('Invalid section')
  if (command === 'list')
    return { items: [{ id: '1', label: 'Sample', uri: uri + '/1', openable: true }] }
  if (id !== '1') throw Error('Unknown item')
  if (command === 'open') return { preview: true }
  if (command === 'stat') return { revision: '1', editable: false }
  if (command === 'read') return { text: 'Sample ' + area, revision: '1' }
  throw Error('Unsupported operation')
}
