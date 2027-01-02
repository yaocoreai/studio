import { createResourceId } from '../contracts/forms.mjs'
import { rangeIO } from '../services/range-io.mjs'
import disk from 'node:fs'
import { join, resolve, isAbsolute, relative, sep, dirname, basename, extname } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { decodePreview, textPreviewRange } from '../contracts/text-preview.mjs'
import { check } from '../contracts/index.mjs'
import {
  atomic,
  json,
  hash,
  streamRevision,
  inside,
  privateName,
  gitName,
  FilteredWriteError,
  userStudioHome,
} from '../services/storage-primitives.mjs'
const compareNames = new Intl.Collator('en', { numeric: true }).compare
export function filesystem({
  driver,
  root,
  singleFile,
  detached = false,
  home,
  readonly,
  filters = [],
  projectBoundaries = () => [],
  fileRules,
}) {
  const fs = driver ?? disk
  const exists = (path) => !!fs.lstatSync(path, { throwIfNoEntry: false })
  // CLI operations use the same environment defaults as the running server.
  if (!fileRules) {
    const saved = home && json(join(home, 'config.json'), {}).fileRules
    fileRules = () => saved
  }
  let previous, directories, filenames, deletionDirectories, deletionFiles, searchNames, indexNames
  function refreshRules() {
    const rules = fileRules()
    if (rules !== previous || !directories) {
      const names = (text, fallback = '') =>
        new Set(
          (typeof text === 'string' ? text : fallback)
            .toLowerCase()
            .split(/[,，]/)
            .map((s) => s.trim()),
        )
      directories = names(rules?.directories)
      filenames = names(rules?.files)
      deletionDirectories = names(rules?.deletionDirectories, '.git')
      deletionFiles = names(rules?.deletionFiles)
      const exclusions = (folders, files) => ({
        directories: names(folders, '.git, node_modules, .studio-trash'),
        files: names(files, '.DS_Store, Thumbs.db'),
      })
      searchNames = exclusions(rules?.searchDirectories, rules?.searchFiles)
      indexNames = exclusions(rules?.indexDirectories, rules?.indexFiles)
      previous = rules
    }
  }
  function excluded(name, directory, search = false) {
    refreshRules()
    const sets = search ? searchNames : indexNames
    return (directory ? sets.directories : sets.files).has(name.toLowerCase())
  }
  function indexRulesKey() {
    const rules = fileRules()
    return JSON.stringify([rules?.indexDirectories, rules?.indexFiles])
  }
  function protectedName(name, directory) {
    refreshRules()
    const key = name.toLowerCase()
    return (directory !== false && directories.has(key)) || (directory !== true && filenames.has(key))
  }
  function checkDeletion(path, directory) {
    refreshRules()
    const parts = path.split('/').filter(Boolean)
    const match = parts.findIndex((name, i) =>
      (directory || i < parts.length - 1 ? deletionDirectories : deletionFiles).has(name.toLowerCase()),
    )
    if (match !== -1) {
      const folder = directory || match < parts.length - 1
      throw Error(
        (folder ? 'Deletion protected: ' : 'Deletion protected file: ') +
          parts.slice(0, match + 1).join('/'),
      )
    }
  }
  function header(p) {
    const stat = fs.lstatSync(p, { throwIfNoEntry: false })
    return {
      stat,
      prefix(size) {
        check(stat?.isFile() && stat.nlink === 1 && size <= 4096)
        const fd = fs.openSync(
          p,
          fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
        )
        try {
          const bytes = Buffer.alloc(size)
          return bytes.subarray(0, fs.readSync(fd, bytes, 0, size, 0))
        } finally {
          fs.closeSync(fd)
        }
      },
    }
  }
  const hooks = filters
    .map((h) => {
      const hook = Object.create(h)
      for (const key of ['match', 'apply', 'encode', 'decode', 'createRangeGuard', 'createSavedGuard'])
        if (typeof h[key] === 'function') {
          Object.defineProperty(hook, key, {
            value(...args) {
              const result = h[key](...args)
              if (result && typeof result.then === 'function') {
                Promise.resolve(result).catch(() => {})
                throw Error('File protection requires synchronous hooks')
              }
              return result
            },
          })
        }
      return hook
    })
    .sort((a, b) => (a.order || 0) - (b.order || 0))

  // Local filters see one stable absolute path even for ../ and file URI aliases.
  const filterPath = (path) => (path.startsWith('studio://') ? path : resolve(root, path))
  const referenceType = (path) => hooks.find((f) => f.slot === 'file.reference' && f.match(path))
  function applies(slot, path) {
    path = filterPath(path)
    return hooks.some((f) => f.slot === slot && f.match(path))
  }
  function filter(slot, path, value, context) {
    path = filterPath(path)
    for (const f of hooks) if (f.slot === slot && f.match(path)) value = f.apply(path, value, context)
    return value
  }
  function exportChunks(path) {
    path = filterPath(path)
    const active = hooks.filter((f) => f.slot === 'file.beforeExport' && f.match(path))
    check(
      active.every((f) => f.chunkSafe === true),
      'Export filter cannot process chunks',
    )
    return (bytes) => {
      for (const f of active) {
        const result = f.apply(path, bytes)
        check(Buffer.isBuffer(result) && result.length === bytes.length, 'Export chunk length changed')
        bytes = result
      }
      return bytes
    }
  }
  const localEnvironment = root && join(root, '.studio')
  const userEnvironment = userStudioHome()
  const environmentRoots = [...new Set([home, userEnvironment])].filter(Boolean)
  check(
    !root
      .split(sep)
      .some((part) => ['.studio-plugin-storage', '.studio-distributions'].includes(part.toLowerCase())),
    'Protected environment data',
  )
  check(!root || !inside(userEnvironment, root), 'The user environment cannot be a folder')
  const managedDirectory = (p) => p === localEnvironment || environmentRoots.includes(p)
  function locate(path, write = false, allowGuarded = false, newDirectory = undefined) {
    check(typeof path === 'string' && !/[\\\0]/.test(path), 'Invalid path')
    check(root || isAbsolute(path), 'DIRECTORY_REQUIRED')
    const target = resolve(root, path)
    const local = root && inside(root, target)
    if (write) {
      check(!readonly, 'Read-only window')
      check(
        !environmentRoots.some((base) => inside(target, base)),
        'Cannot modify environment directory',
      )
      check(target !== '/' && !(root && inside(target, root)), 'Protected path')
    }
    let p = local ? root : '/',
      protectedPath = false,
      managed = false
    const tail = relative(p, target)
    const parts = tail ? tail.split(sep) : []
    for (const [index, name] of parts.entries()) {
      p = join(p, name)
      const inHome = environmentRoots.find((base) => inside(base, p))
      if (managedDirectory(p) || inHome) {
        check(!write, 'Read-only environment')
        managed = true
      }
      if (inHome) {
        const rel = relative(inHome, p).split(sep)
        check(
          ['', 'plugins', 'themes', 'icons', 'languages', 'templates', 'AGENTS.md'].includes(rel[0]),
          'Protected environment data',
        )
      }
      const st = fs.lstatSync(p, { throwIfNoEntry: false })
      if (gitName(name)) {
        check(!managed && st?.isDirectory(), 'Protected path')
      }
      check(
        !name.startsWith('.studio-transfer-') &&
          (name === '.studio' || gitName(name) || !privateName.test(name)) &&
          !referenceType(name),
        'Protected path',
      )
      // Missing parents must be directories. Only the final component can be a new file.
      const directory = st ? st.isDirectory() : index < parts.length - 1 ? true : newDirectory
      // A ZIP can omit directory records and create parents implicitly.
      if (write && !st && directory && index < parts.length - 1) checkNesting(p)
      protectedPath ||= protectedName(name, directory)
      if (write && protectedPath)
        throw Error(
          (directory ? 'Read-only protected: ' : 'Read-only protected file: ') + relative(root, p),
        )
      check(!st?.isSymbolicLink(), 'External links are not followed')
      if (st?.isFile()) check(st.nlink === 1, 'Hard links are unsupported')
    }
    const guard = path && !managed && filter('file.guard', path, null, header(p))
    check(!guard || allowGuarded, 'File encrypted')
    return { p, managed, guard, protectedPath, target }
  }
  function checkNesting(target) {
    for (const ext of projectBoundaries()) {
      if (!basename(target).toLowerCase().endsWith(ext)) continue
      check(
        !dirname(target)
          .split(sep)
          .some((part) => part.toLowerCase().endsWith(ext)),
        'Nested projects are not allowed',
      )
    }
  }
  function writeTarget(path, directory = false) {
    const p = locate(path, true, false, directory).p
    if (directory) checkNesting(p)
    return p
  }
  function list(path = '', skip = undefined, metadata = false) {
    if (detached && !path) {
      if (!singleFile) return []
      const { guard, managed, protectedPath } = locate(singleFile, false, true)
      return [
        {
          name: singleFile,
          path: resolve(root, singleFile),
          dir: false,
          ext: extname(singleFile).toLowerCase(),
          guarded: !!guard,
          readOnly: !!(guard || managed || protectedPath || readonly),
        },
      ]
    }
    const location = locate(path)
    const out = []
    appendEntries(
      out,
      path,
      location,
      fs.readdirSync(location.p, { withFileTypes: true }),
      skip,
      metadata,
    )
    return sortEntries(out)
  }
  async function listAsync(path = '', metadata = false) {
    if (detached && !path) return list(path)
    const { p } = locate(path)
    const entries = await fs.promises.readdir(p, { withFileTypes: true })
    const out = []
    // Keep guard checks synchronous with path validation. Let reads run between batches.
    for (let i = 0; i < entries.length; i += 64) {
      if (i) await new Promise((resolve) => setImmediate(resolve))
      appendEntries(out, path, locate(path), entries.slice(i, i + 64), undefined, metadata)
    }
    return sortEntries(out)
  }
  function appendEntries(out, path, { p, managed, protectedPath, target }, entries, skip, metadata) {
    if (path) path = isAbsolute(path) || !inside(root, target) ? target : relative(root, target)
    for (const e of entries) {
      const name = e.name,
        child = join(p, name)
      if (skip?.(name, e.isDirectory())) continue
      if (name.startsWith('.studio-transfer-') || name.toLowerCase() === '.studio-plugin-storage')
        continue
      if (
        managed &&
        environmentRoots.includes(p) &&
        !['plugins', 'themes', 'icons', 'languages', 'templates', 'AGENTS.md'].includes(name)
      )
        continue
      if (/^(?:\.protected|\.privacy)$|\.secret/i.test(name)) continue
      if (referenceType(name) && e.isFile() && !managed) {
        const refPath = join(path, name)
        let valid = false
        try {
          valid = !!publicView(refPath)
        } catch {
          // Malformed references must not expose either file action.
        }
        out.push({
          name,
          path: refPath,
          dir: false,
          blocked: !valid,
          readOnly: true,
          guarded: valid,
          ext: referenceType(name).suffix,
        })
        continue
      }
      const gitDirectory = !managed && gitName(name) && e.isDirectory()
      const protectedItem =
        !gitDirectory &&
        (privateName.test(name) || !!referenceType(name)) &&
        name !== '.studio' &&
        child !== home
      const dir = e.isDirectory()
      const blocked = protectedItem || e.isSymbolicLink() || (!dir && !e.isFile())
      const relativePath = join(path, name)
      let guard, details
      if (!blocked && !managed && e.isFile()) {
        try {
          const info = header(child)
          guard = filter('file.guard', relativePath, null, info)
          const st = info.stat
          if (metadata && !guard && !protectedPath && st?.isFile() && st.nlink === 1) {
            details = { size: st.size, modified: st.mtimeMs }
            if (st.birthtimeMs > 0) details.created = st.birthtimeMs
          }
        } catch {
          out.push({
            name,
            path: relativePath,
            dir: false,
            blocked: true,
            readOnly: true,
            ext: extname(name),
          })
          continue
        }
      }
      out.push({
        ...details,
        ...(guard ? { guarded: true, exportable: guard.exportable === true } : {}),
        name,
        path: join(path, name),
        dir,
        blocked,
        readOnly:
          readonly ||
          protectedPath ||
          protectedName(name, dir) ||
          managed ||
          managedDirectory(child) ||
          blocked ||
          !!guard,
        ext: extname(name).toLowerCase(),
      })
    }
  }
  function sortEntries(out) {
    return out.sort((a, b) => Number(b.dir) - Number(a.dir) || compareNames(a.name, b.name))
  }
  // A prefix is only a read-only preview. Every matching filter must support partial input.
  async function readPreview(path, step, expected) {
    const { p, managed, protectedPath } = locate(path)
    const flags = fs.constants
    check(fs.lstatSync(p).isFile(), 'Regular files only')
    const handle = await fs.promises.open(p, flags.O_RDONLY | flags.O_NOFOLLOW | flags.O_NONBLOCK)
    try {
      const stat = await handle.stat()
      check(stat.isFile() && stat.nlink === 1, 'Invalid file')
      const preview = textPreviewRange(stat.size, step)
      const version = streamRevision(stat)
      const revision = 'preview:' + version
      check((step === 1 && expected === undefined) || expected === revision, 'File changed. Reload it.')
      const length = preview?.loaded ?? stat.size
      const body = Buffer.alloc(length)
      for (let offset = 0; offset < body.length;) {
        const { bytesRead } = await handle.read(body, offset, length - offset, offset)
        check(bytesRead > 0, 'File changed. Reload it.')
        offset += bytesRead
      }
      check(
        locate(path).p === p &&
          streamRevision(fs.lstatSync(p)) === version &&
          streamRevision(await handle.stat()) === version,
        'File changed. Reload it.',
      )
      // A trailing incomplete UTF-8 character is deferred until the next prefix.
      const text = decodePreview(body, !!preview)
      if (!preview)
        return filter('file.afterRead', path, {
          text,
          revision: hash(body),
          editableText: !readonly && !managed && !protectedPath,
        })
      path = filterPath(path)
      const active = hooks.filter((f) => f.slot === 'file.afterRead' && f.match(path))
      check(
        active.some((f) => f.guardsPartial === true) && active.every((f) => f.partial === true),
        'Missing partial read filter',
      )
      // Dispatch the verified set exactly once, in the registered order.
      const result = active.reduce((value, f) => f.apply(path, value, { partial: true }), {
        text,
        revision,
        editableText: false,
      })
      check(typeof result?.text === 'string', 'Partial processing failed')
      return {
        text: result.text,
        ...(typeof result.readOnlyReason === 'string' ? { readOnlyReason: result.readOnlyReason } : {}),
        revision,
        protectedFields: !!result.protectedFields || !text.startsWith(result.text),
        editableText: false,
        preview,
      }
    } finally {
      await handle.close()
    }
  }
  function read(path) {
    return readSnapshot(path).value
  }
  function readSnapshot(path, context, fullPreview = false) {
    const { p, managed, protectedPath } = locate(path)
    const stat = fs.statSync(p)
    check(
      stat.isFile() && (fullPreview || stat.size <= 4 * 1024 * 1024),
      'Text previews are limited to 4 MB',
    )
    const body = fs.readFileSync(p)
    check(!body.includes(0), 'Binary file')
    const value = filter(
      'file.afterRead',
      path,
      {
        text: new TextDecoder('utf-8', { fatal: true }).decode(body),
        revision: hash(body),
        editableText: !readonly && !managed && !protectedPath,
      },
      context,
    )
    return { value, body }
  }
  function save({ path, text, revision, directory = false, template, returnRead }, context) {
    const p = writeTarget(path, !!directory)
    check(typeof text === 'string' && Buffer.byteLength(text) <= 4 * 1024 * 1024, 'Content too large')
    const previous = !directory && revision ? read(path) : null
    if (previous) check(previous.revision === revision, 'File modified elsewhere. Reopen it.')
    const initial = text
    if (!directory) {
      const verify = context?.verifyFilteredText
      text = filter('file.beforeWrite', path, text, context)
      if (verify) check(verify(text) === true, 'Filtering would change the content. Write canceled.')
      if (context?.requireUnchangedText && text !== initial) throw new FilteredWriteError()
      check(Buffer.byteLength(text) <= 4 * 1024 * 1024, 'Processed text too large')
    }
    if (context?.preserveBom) text = '\ufeff' + text
    const result = { revision: hash(text) }
    if (returnRead === true && !directory) {
      const filtered = filter('file.afterRead', path, {
        text,
        revision: result.revision,
        editableText: true,
      })
      if (filtered.text !== initial) result.text = filtered.text
      result.protectedFields = !!filtered.protectedFields
    } else if (text !== initial) result.text = text
    if (directory && template) {
      check(
        !exists(p) && typeof template === 'object' && Object.keys(template).length <= 32,
        'Folder exists or invalid template',
      )
      const tmp = fs.mkdtempSync(join(p, '..', '.studio-transfer-'))
      try {
        const id = createResourceId(),
          title = basename(p, extname(p))
        for (const [file, body] of Object.entries(template)) {
          check(
            /^[a-z0-9_.-]+$/i.test(file) &&
              file !== '.' &&
              file !== '..' &&
              !privateName.test(file) &&
              !protectedName(file, false) &&
              !referenceType(file),
            'Invalid template path',
          )
          const value =
            typeof body === 'string'
              ? body
              : JSON.stringify(body, (_, v) => (v === '$title' ? title : v === '$id' ? id : v), 2)
          check(Buffer.byteLength(value) <= 1024 * 1024, 'Template file too large')
          const filtered = filter('file.beforeWrite', path + '/' + file, value, context)
          if (context?.requireUnchangedText && filtered !== value) throw new FilteredWriteError()
          fs.writeFileSync(join(tmp, file), filtered, {
            flag: 'wx',
          })
        }
        check(!exists(p), 'Folder already exists')
        fs.renameSync(tmp, p)
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true })
      }
    } else if (directory) fs.mkdirSync(p)
    else if (revision) {
      check(read(path).revision === revision, 'File modified elsewhere. Reopen it.')
      atomic(p, text, fs)
    } else fs.writeFileSync(p, text, { flag: 'wx' })
    return result
  }
  function rename({ path, name }) {
    check(typeof name === 'string' && name && !/[\\/]/.test(name), 'Invalid filename')
    const { p } = locate(path, true)
    check(name !== '.' && name !== '..', 'Invalid filename')
    const target = join(dirname(path), name)
    const directory = fs.lstatSync(p).isDirectory()
    const dest = writeTarget(target, directory)
    check(!exists(dest), 'Destination already exists')
    if (directory) inspect(p, 'rename', dest)
    else checkDeletion(path, false)
    fs.renameSync(p, dest)
    return target
  }
  function inspect(source, operation, destination) {
    check(!managedDirectory(source), 'Cannot modify environment directory')
    const info = fs.lstatSync(source)
    const name = basename(source)
    if (operation !== 'copy')
      checkDeletion(
        root && inside(root, source) ? relative(root, source) : source.slice(1),
        info.isDirectory(),
      )
    // Removing a parent never reads its credentials. Keep runtime storage and references protected.
    const removableChild =
      operation === 'remove' &&
      !/^(?:\.studio-distributions|\.studio-plugin-storage|\.studio-trust)$|\.studio-(?:key|ref)(?:[.-]|$)/i.test(
        name,
      )
    check(
      !protectedName(name, info.isDirectory()),
      (info.isDirectory() ? 'Read-only protected: ' : 'Read-only protected file: ') +
        relative(root, source),
    )
    check(
      (name === '.studio' ||
        removableChild ||
        (gitName(name) && info.isDirectory()) ||
        !privateName.test(name)) &&
        !referenceType(name),
      'Folder contains protected files: ' + relative(root, source),
    )
    // Recursive removal unlinks these entries without opening their targets.
    // Copy and move must still reject links anywhere in the source tree.
    if (operation === 'remove' && (info.isSymbolicLink() || info.isFile())) return
    check(
      !info.isSymbolicLink() && (info.isDirectory() || (info.isFile() && info.nlink === 1)),
      'Unsupported link or special file: ' + relative(root, source),
    )
    if (info.isDirectory()) {
      if (destination) checkNesting(destination)
      for (const child of fs.readdirSync(source))
        inspect(join(source, child), operation, destination && join(destination, child))
    }
  }
  function remove({ path, directory }) {
    const { p } = locate(path, true)
    check(
      p !== root && fs.lstatSync(p).isDirectory() === directory,
      'Resource type changed. Refresh and try again.',
    )
    inspect(p, 'remove')
    fs.rmSync(p, { recursive: directory })
  }
  function transfer({ path, target, move = false }) {
    const { p: source } = locate(path, true)
    const destination = writeTarget(target, fs.lstatSync(source).isDirectory())
    check(!exists(destination) && !inside(source, destination), 'Invalid or existing destination')
    inspect(source, move ? 'move' : 'copy', destination)
    if (move) fs.renameSync(source, destination)
    else {
      const temporary = join(join(destination, '..'), '.studio-transfer-' + randomUUID())
      try {
        fs.cpSync(source, temporary, {
          recursive: true,
          errorOnExist: true,
          force: false,
        })
        check(!exists(destination), 'Destination already exists')
        fs.renameSync(temporary, destination)
      } finally {
        fs.rmSync(temporary, { recursive: true, force: true })
      }
    }
    return target
  }
  async function search(
    q,
    { scope = '', kind = '', suffix = '', details = false, mode = 'resource' } = {},
    identify = (item) => item,
  ) {
    check(mode === 'resource' || mode === 'filesystem', 'Invalid search mode')
    check(typeof q === 'string' && q.trim(), 'Enter a keyword')
    const term = q.trim().toLowerCase().replaceAll('\\', '/')
    const ext = suffix.trim().toLowerCase().replace(/^\./, '')
    const rank = (f) =>
      f.name.toLowerCase() === term || f.path.toLowerCase() === term
        ? 0
        : f.name.toLowerCase().startsWith(term)
          ? 1
          : 2
    const out = [],
      queue = [scope]
    let partial = false,
      n = 0,
      total = 0
    if (scope) {
      const { managed } = locate(scope)
      check(
        !managed && !scope.split('/').some((name) => excluded(name, true, true)),
        'Cannot search environment directories',
      )
    }
    for (; n < queue.length && n < 1000; n++) {
      const dir = queue[n]
      let items
      try {
        items = list(dir, (name, directory) => excluded(name, directory, true))
      } catch {
        partial = true
        continue
      }
      for (const f of items) {
        if (f.blocked || managedDirectory(resolve(root, f.path))) continue
        const item = f.dir ? identify(f) : f
        const bundled = item.project && item.presentation === 'package'
        if (f.dir && (mode === 'filesystem' || !bundled) && queue.length < 1001) queue.push(f.path)
        if (
          (kind === 'file' && f.dir) ||
          (kind === 'openable' && f.dir && !item.project) ||
          (kind === 'directory' && (!f.dir || (mode === 'resource' && item.project))) ||
          (kind === 'project' && !item.project)
        )
          continue
        if (ext && f.ext !== '.' + ext) continue
        if (!f.path.toLowerCase().includes(term)) continue
        total++
        if (out.length < 100 || rank(f) < rank(out.at(-1))) {
          out.push(item)
          out.sort((a, b) => rank(a) - rank(b))
          if (out.length > 100) out.pop()
        }
      }
      if (n % 10 === 0) await new Promise((r) => setImmediate(r))
    }
    return details ? { items: out, partial: partial || queue.length > n, total } : out
  }
  // Bound metadata work on large trees and yield between batches.
  async function overview(foldersOnly = false, identify = (item) => item) {
    const dirs = [''],
      folders = []
    let count = 0,
      bytes = 0,
      partial = false
    for (let n = 0; n < dirs.length; n++) {
      let items
      try {
        items = list(dirs[n], excluded)
      } catch {
        partial = true
        continue
      }
      for (const item of items) {
        if (item.guarded || item.blocked || managedDirectory(resolve(root, item.path))) continue
        if (item.dir) {
          if (folders.length >= 999) {
            partial = true
            continue
          }
          const folder = identify(item)
          folders.push(folder)
          if (!foldersOnly || folder.presentation !== 'package') dirs.push(item.path)
        } else if (!foldersOnly) {
          try {
            const st = fs.lstatSync(locate(item.path).p)
            if (!st.isFile()) continue
            bytes += st.size
            count++
          } catch {
            partial = true
          }
          if (count >= 50000) return { count, bytes, folders, partial: true }
          if (count % 250 === 0) await new Promise((done) => setImmediate(done))
        }
      }
      if (n % 10 === 0) await new Promise((done) => setImmediate(done))
    }
    return { count, bytes, folders, partial }
  }
  // References are public metadata only. File APIs never resolve them as ordinary files.
  function reference(path, write = false) {
    const type = typeof path === 'string' && referenceType(path)
    check(type && path.endsWith(type.suffix), 'Invalid protected file')
    const name = basename(path)
    const { p, managed, protectedPath } = locate(dirname(path) === '.' ? '' : dirname(path))
    check(
      !managed &&
        (!write || (!protectedPath && !protectedName(name, false))) &&
        name !== type.suffix &&
        !name.includes('\\') &&
        !name.includes('\0') &&
        !name.startsWith('.studio-transfer-') &&
        path === (dirname(path) === '.' ? name : join(dirname(path), name)) &&
        !privateName.test(name.slice(0, -type.suffix.length)),
      'Invalid protected path',
    )
    return join(p, name)
  }
  function publicView(path) {
    const type = referenceType(path)
    if (!type) {
      const { guard } = locate(path, false, true)
      check(guard, 'Not a protected file')
      return guard
    }
    const p = reference(path)
    check(fs.lstatSync(p).size <= type.limit, 'Preview file too large')
    return type.decode(json(p, undefined, fs))
  }
  function publish(args) {
    const { path, confirmed } = args
    check(!readonly && confirmed === true, 'Confirm publication scope')
    const p = reference(path, true)
    const type = referenceType(path)
    const body = type.encode(args)
    check(Buffer.byteLength(body) <= type.limit, 'Preview file too large')
    check(!exists(p), 'Destination exists. Choose a new path.')
    fs.writeFileSync(p, body, { flag: 'wx', mode: 0o600, flush: true })
    return { path }
  }
  // Only trusted server callbacks receive these methods, never RPC callers.
  function snapshot(path, limit, guarded = false, write = true) {
    const { p, guard, managed } = locate(path, write, guarded)
    check(!managed && (!guarded || guard), 'File unavailable')
    const fd = fs.openSync(p, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    try {
      const stat = fs.fstatSync(fd)
      check(stat.isFile() && stat.nlink === 1 && stat.size <= limit, 'Unsupported file type or size')
      const bytes = Buffer.alloc(stat.size)
      check(
        fs.readSync(fd, bytes, 0, bytes.length, 0) === bytes.length &&
          streamRevision(fs.fstatSync(fd)) === streamRevision(stat),
        'File changed. Try again.',
      )
      const revision = hash(bytes)
      return {
        bytes,
        revision,
        guard,
        replace(data, verify) {
          check(write && !readonly, 'Read-only window')
          const tmp = join(dirname(p), '.studio-transfer-' + randomUUID())
          const stagedFile = fs.openSync(tmp, 'wx', 0o600)
          try {
            fs.writeFileSync(stagedFile, data)
            fs.fsyncSync(stagedFile)
            const staged = fs.readFileSync(tmp)
            check(staged.equals(data), 'Write verification failed. Original kept.')
            verify?.(staged)
            const latest = locate(path, true, guarded)
            check(
              latest.p === p &&
                streamRevision(fs.lstatSync(p)) === streamRevision(stat) &&
                hash(fs.readFileSync(p)) === revision,
              'File changed. Try again.',
            )
            fs.renameSync(tmp, p)
          } finally {
            fs.closeSync(stagedFile)
            fs.rmSync(tmp, { force: true })
          }
        },
      }
    } finally {
      fs.closeSync(fd)
    }
  }
  function createExclusive(path, bytes) {
    const p = writeTarget(path)
    check(!exists(p), 'Destination already exists')
    if (bytes === undefined) return
    fs.writeFileSync(p, bytes, { flag: 'wx', mode: 0o600, flush: true })
    check(hash(fs.readFileSync(p)) === hash(bytes), 'Write verification failed')
  }
  function removeReference(path, id) {
    check(!readonly && publicView(path).id === id, 'Reference changed and was kept')
    checkDeletion(path, false)
    fs.unlinkSync(reference(path, true))
  }
  // Bound inline IPC copies. Larger inputs stay on disk and are validated incrementally.
  const inlineLimit = 4 * 1024 * 1024
  async function inspectSaved(path, { signal, onProgress }, index) {
    signal?.throwIfAborted()
    const { p } = locate(path, true)
    const stat = fs.lstatSync(p)
    check(stat.isFile() && stat.nlink === 1, 'Unsupported file type')
    const stamp = streamRevision(stat)
    const executable = !!(stat.mode & 0o100)
    if (stat.size <= inlineLimit) {
      const { bytes, revision } = snapshot(path, inlineLimit)
      onProgress?.({ index, bytes: bytes.length, size: bytes.length })
      if (!bytes.includes(0)) {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        const checked = filter('file.afterRead', path, { text, revision, editableText: true })
        check(
          checked.editableText && checked.text === text && !checked.protectedFields,
          'Filtered snapshot',
        )
      }
      const output = filter('file.beforeExport', path, bytes)
      check(Buffer.isBuffer(output) && hash(output) === revision, 'Filtered export')
      return { base64: output.toString('base64'), revision, executable }
    }
    const send = exportChunks(p)
    const readers = hooks.filter((f) => f.slot === 'file.afterRead' && f.match(p))
    const handle = await fs.promises.open(
      p,
      fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
    )
    try {
      const verify = (info) =>
        check(
          streamRevision(info) === stamp && info.isFile() && info.nlink === 1,
          'File changed. Try again.',
        )
      verify(await handle.stat())
      const digest = createHash('sha256')
      const decoder = new TextDecoder('utf-8', { fatal: true })
      const buffer = Buffer.allocUnsafe(256 * 1024)
      let guards
      for (let offset = 0; offset < stat.size;) {
        signal?.throwIfAborted()
        const { bytesRead } = await handle.read(
          buffer,
          0,
          Math.min(buffer.length, stat.size - offset),
          offset,
        )
        check(bytesRead > 0, 'File changed. Try again.')
        const chunk = buffer.subarray(0, bytesRead)
        digest.update(chunk)
        check(send(Buffer.from(chunk)).equals(chunk), 'Filtered export')
        if (!offset) {
          guards = chunk.includes(0)
            ? []
            : readers.map((f) => {
                const create = f.createSavedGuard ?? f.createRangeGuard
                check(typeof create === 'function', 'Unsupported streaming filter')
                return create(p)
              })
        }
        if (guards.length) {
          const text = decoder.decode(chunk, { stream: true })
          for (const guard of guards) check(guard(text, false) === true, 'Filtered snapshot')
        }
        offset += bytesRead
        onProgress?.({ index, bytes: offset, size: stat.size })
      }
      signal?.throwIfAborted()
      const tail = decoder.decode()
      for (const guard of guards) check(guard(tail, true) === true, 'Filtered snapshot')
      verify(await handle.stat())
      verify(fs.lstatSync(locate(path, true).p))
      return { streamed: true, stamp, revision: digest.digest('hex'), executable }
    } finally {
      await handle.close()
    }
  }
  return {
    driver: fs,
    range(request) {
      return rangeIO({ ...request, driver: fs, locate, readSnapshot, filter, save, hooks, readonly })
    },
    metadata(path) {
      const st = fs.lstatSync(locate(path).p)
      check(!st.isSymbolicLink(), 'INVALID_INPUT')
      return { modified: st.mtimeMs, ...(st.isFile() ? { size: st.size } : {}) }
    },
    stamp(path) {
      return streamRevision(fs.lstatSync(locate(path).p))
    },
    snapshot,
    createExclusive,
    writeTarget,
    removeReference,
    filter,
    applies,
    exportChunks,
    // A single lookup uses the same visibility and guard checks as a directory listing.
    entry(path) {
      const parent = dirname(path)
      const location = locate(parent)
      const name = basename(path)
      const stat = fs.lstatSync(join(location.p, name), { throwIfNoEntry: false })
      if (!stat || (stat.isFile() && stat.nlink !== 1)) return
      const out = []
      appendEntries(out, parent, location, [Object.assign(stat, { name })])
      return out[0]
    },
    list,
    listAsync,
    read,
    readPreview,
    save,
    rename,
    search,
    async savedBytes(paths, options = {}) {
      check(Array.isArray(paths) && paths.length > 0 && paths.length <= 128, 'Invalid snapshot set')
      const results = []
      let size = 0
      for (const path of paths) {
        try {
          if (results.length && results.length % 32 === 0)
            await new Promise((resolve) => setImmediate(resolve))
          const entry = await inspectSaved(path, options, results.length)
          if (entry.base64) size += Buffer.byteLength(entry.base64, 'base64')
          if (size > 8 * 1024 * 1024) break
          results.push(entry)
        } catch {
          options.signal?.throwIfAborted()
          results.push(null)
          break
        }
      }
      return results
    },
    async verifySaved(entries, options = {}) {
      check(Array.isArray(entries) && entries.length <= 20000, 'Invalid revision set')
      for (const [index, { path, revision, stamp }] of entries.entries()) {
        try {
          if (index && index % 32 === 0) await new Promise((resolve) => setImmediate(resolve))
          const current = await inspectSaved(path, options, index)
          if (current.revision !== revision || current.stamp !== stamp) return false
        } catch {
          options.signal?.throwIfAborted()
          return false
        }
      }
      return true
    },
    checkWrites(paths) {
      check(Array.isArray(paths) && paths.length <= 20000, 'Invalid write set')
      for (const { path, remove } of paths) {
        check(typeof remove === 'boolean', 'Invalid write set')
        const target = writeTarget(path)
        if (remove) checkDeletion(root && inside(root, target) ? relative(root, target) : target, false)
      }
      return true
    },
    previewFile(path) {
      const { value } = readSnapshot(path, undefined, true)
      check(value.editableText && !value.protectedFields, 'Protected preview')
      return { text: this.previewText(path, value.text), revision: value.revision }
    },
    previewText(path, text) {
      check(path && typeof text === 'string' && !text.includes('\0'), 'Invalid preview')
      const { managed, protectedPath } = locate(path)
      check(!managed && !protectedPath, 'Protected path')
      const body = Buffer.from(text)
      const stat = { isFile: () => true, size: body.length, nlink: 1 }
      check(
        !filter('file.guard', path, null, { stat, prefix: (size) => body.subarray(0, size) }),
        'File encrypted',
      )
      const value = filter(
        'file.afterRead',
        path,
        {
          text,
          revision: hash(body),
          editableText: false,
        },
        { snapshotPreview: true },
      )
      check(typeof value.text === 'string' && !value.protectedFields, 'Protected preview')
      return value.text
    },
    locate,
    transfer,
    remove,
    overview,
    indexExcluded: excluded,
    indexRulesKey,
    reference,
    publicView,
    publish,
  }
}
