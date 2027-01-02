import { check } from '../contracts/index.mjs'
import { filePath, fileUri } from '../contracts/uri.mjs'

// Resolve the owner again for every request, including nested branches.
function projectRoot({ plugin, uri, base, projectAt }) {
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
  return root
}

// Validate a previously opened descriptor without giving the worker file contents.
export function verifyProjectEntry(args) {
  const root = projectRoot(args)
  const { name, revision } = args
  check(
    args.plugin.services?.includes('read') &&
      typeof name === 'string' &&
      /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(name) &&
      typeof revision === 'string' &&
      revision,
    'INVALID_INPUT',
  )
  const item = args.files.list(root).find((row) => row.name === name)
  check(item && !item.dir && !item.blocked && !item.guarded, 'NOT_FOUND')
  const current = args.files.read(root + '/' + name)
  check(
    !current.protectedFields && current.editableText && current.revision === revision,
    'VERSION_CONFLICT',
  )
  return true
}

export function projectList(args) {
  const root = projectRoot(args)
  const { folder, files } = args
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

// Only the exact requested resource may alias a project text file.
export function projectText(args) {
  const root = projectRoot(args)
  const { uri, base, plugin, files, operation, payload, readonly, hasDraft } = args
  check(
    plugin.services.includes('read') && ['read', 'write'].includes(operation),
    'PERMISSION_DENIED',
  )
  const parts = uri.slice(base.length + 1).split('/')
  check(
    parts.length <= 24 && parts.every((part) => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,127}$/.test(part)),
    'INVALID_URI',
  )
  const name = parts.pop()
  const item = projectList({ ...args, folder: parts.join('/') }).find((row) => row.name === name)
  const creating = !item && args.create === true
  if (creating) {
    const parent = [root, ...parts].join('/')
    check(!files.list(parent).some(row => row.name === name), 'NOT_FOUND')
  } else check(item && !item.dir, 'NOT_FOUND')
  const path = [root, ...parts, name].join('/')
  const write = operation === 'write'
  if (write) {
    check(
      !readonly && plugin.permissions.includes('write') && plugin.services.includes('save'),
      'PERMISSION_DENIED',
    )
    check(!hasDraft(path), 'UNSAVED_CHANGES')
  }
  if (creating) {
    if (!write) return null
    check(payload.revision === 'new' && typeof payload.text === 'string', 'VERSION_CONFLICT')
    return files.save({ path, text: payload.text }, { requireUnchangedText: true })
  }
  const { text, revision, editableText, protectedFields } = files.read(path)
  check(editableText && !protectedFields && typeof text === 'string', 'READ_ONLY')
  if (!write) return { text, revision }
  check(revision && revision === payload.revision, 'VERSION_CONFLICT')
  return files.save({ path, text: payload.text, revision }, { requireUnchangedText: true })
}

// Worker project resources may only stage bytes at the caller's exact URI.
export function projectBinary(args) {
  const root = projectRoot(args)
  const { plugin, uri, base, files, operation, payload, save, hasDraft, readonly } = args
  const parts = uri.slice(base.length + 1).split('/')
  check(
    parts.length <= 24 && parts.every((p) => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,127}$/.test(p)),
    'INVALID_URI',
  )
  const path = [root, ...parts].join('/')
  const write = operation === 'write'
  check(
    (write || operation === 'read') &&
      plugin.services.includes('download') &&
      plugin.services.includes('read'),
    'PERMISSION_DENIED',
  )
  if (write) {
    check(
      !readonly &&
        plugin.permissions.includes('write') &&
        plugin.services.includes('upload') &&
        plugin.services.includes('save'),
      'PERMISSION_DENIED',
    )
    check(!hasDraft(path), 'UNSAVED_CHANGES')
  }
  let dir = root
  const missing = []
  const name = parts.pop()
  for (const part of parts) {
    const item = !missing.length && files.list(dir).find((row) => row.name === part)
    dir += '/' + part
    if (!item) missing.push(dir)
    else check(item.dir && !item.blocked && !item.guarded, 'NOT_FOUND')
  }
  const item = !missing.length && files.list(dir).find((row) => row.name === name)
  check(!item || (!item.dir && !item.blocked && !item.guarded), 'NOT_FOUND')
  const current = item && files.snapshot(path, 8388608, false, write)
  function verify(bytes) {
    const copy = Buffer.from(bytes)
    const read = files.filter('file.afterRead', path, {
      bytes: copy,
      text: '',
      editableText: false,
    })
    check(
      !read.protectedFields &&
        read.text === '' &&
        Buffer.isBuffer(read.bytes) &&
        read.bytes.equals(bytes),
      'FILTER_CHANGED',
    )
    const out = files.filter('file.beforeExport', path, read.bytes)
    check(Buffer.isBuffer(out) && out.equals(bytes), 'FILTER_CHANGED')
  }
  if (current) verify(current.bytes)
  if (!save)
    return current ? { base64: current.bytes.toString('base64'), revision: current.revision } : null
  check(write && save.expected === (current?.revision ?? null), 'VERSION_CONFLICT')
  const download = payload.sync === 'download'
  check(
    payload.encoding === 'base64' && (download ? !current && !payload.text : !payload.sync),
    'INVALID_INPUT',
  )
  const raw = download ? save.base64 : payload.text
  const bytes = Buffer.from(raw, 'base64')
  check(
    bytes.length > 0 && bytes.length <= 8388608 && bytes.toString('base64') === raw,
    'INVALID_INPUT',
  )
  const slot = current ? 'file.beforeWrite' : 'file.beforeImport'
  const filtered = files.filter(slot, path, Buffer.from(bytes))
  check(Buffer.isBuffer(filtered) && filtered.equals(bytes), 'FILTER_CHANGED')
  verify(bytes)
  if (current) current.replace(bytes)
  else {
    for (const folder of missing) files.save({ path: folder, directory: true, text: '' })
    files.createExclusive(path, bytes)
  }
  const saved = files.snapshot(path, 8388608, false, false)
  check(saved.bytes.equals(bytes), 'VERSION_CONFLICT')
  return { revision: saved.revision }
}
