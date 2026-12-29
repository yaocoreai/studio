import { check } from '../contracts/index.mjs'
import { filePath, fileUri } from '../contracts/uri.mjs'

// Resolve the owner again for every request, including nested branches.
export function projectList({ plugin, uri, base, folder, projectAt, files }) {
  const prefix = 'studio://' + plugin.id + '/'
  check(
    plugin.active &&
      plugin.permissions?.includes('read') &&
      plugin.services?.includes('list') &&
      typeof base === 'string' &&
      base.startsWith(prefix) &&
      typeof uri === 'string' &&
      (uri === base || uri.startsWith(base + '/')),
    'PERMISSION_DENIED',
  )
  const root = filePath('studio://file/' + base.slice(prefix.length))
  check(root !== '/' && fileUri(root).replace('studio://file/', prefix) === base, 'INVALID_URI')
  const item = projectAt(root)
  check(item.hostedTree && item.projectType?.split(':')[0] === plugin.id, 'PERMISSION_DENIED')
  check(typeof folder === 'string' && folder.length <= 512, 'INVALID_INPUT')
  let path = root
  for (const part of folder ? folder.split('/') : []) {
    check(part && part !== '.' && part !== '..' && !/[\\\x00-\x1f]/.test(part), 'INVALID_INPUT')
    check(
      files.list(path).some((x) => x.name === part && x.dir && !x.blocked && !x.guarded),
      'NOT_FOUND',
    )
    path += '/' + part
  }
  return files
    .list(path)
    .filter((x) => !x.blocked && !x.guarded)
    .map(({ name, dir }) => ({ name, dir }))
}

export function exportTexts(files, paths) {
  check(Array.isArray(paths) && paths.length > 0 && paths.length <= 64, 'INVALID_INPUT')
  let bytes = 0
  return paths.map((path) => {
    check(typeof path === 'string' && path && path.length <= 4096, 'INVALID_INPUT')
    const doc = files.read(path)
    check(doc.editableText && !doc.protectedFields && typeof doc.text === 'string', 'READ_ONLY')
    bytes += Buffer.byteLength(doc.text)
    check(bytes <= 1024 * 1024, 'OUTPUT_LIMIT')
    const output = files.filter('file.beforeExport', path, Buffer.from(doc.text))
    check(Buffer.isBuffer(output) && output.equals(Buffer.from(doc.text)), 'FILTER_CHANGED')
    return { text: doc.text, revision: doc.revision }
  })
}
