import { allowsProjectEntry, projectMetadata } from '../contracts/project.mjs'
import { zipSync } from 'fflate'
import { inflateRawSync, crc32 } from 'node:zlib'
import disk from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { check } from '../contracts/index.mjs'
import { reservedName } from './files.mjs'

const marker = '.studio-package.json'
const limit = 128 * 1024 * 1024
const hidden =
  /^(?:\.|credentials(?:\.|$)|node_modules$|studio\.(?:lock|host)\.json$|__proto__$|constructor$|prototype$)/i
function allowed(name, includeHidden = []) {
  return (
    name.length <= 1024 &&
    name
      .replace(/\/$/, '')
      .split('/')
      .every(
        (p) =>
          p &&
          p === p.trim() &&
          !reservedName(p) &&
          (!hidden.test(p) ||
            (p.startsWith('.') && p !== '.' && p !== '..' && includeHidden.includes(p))) &&
          !/[\\:\0-\x1f]/.test(p),
      )
  )
}
// Accept only bounded, self-contained ZIP32 members. Validate local records against the central directory.
function decode(bytes, project = true, includeHidden = []) {
  const files = new Map(),
    names = new Set()
  const end = bytes.length - 22
  check(
    end >= 0 && bytes.readUInt32LE(end) === 0x06054b50 && !bytes.readUInt16LE(end + 20),
    "Invalid project package",
  )
  let central = bytes.readUInt32LE(end + 16),
    offset = 0,
    total = 0
  const count = bytes.readUInt16LE(end + 10)
  check(
    count >= (project ? 2 : 0) && count <= 2048 && central + bytes.readUInt32LE(end + 12) === end,
    "Invalid package index",
  )
  for (let i = 0; i < count; i++) {
    check(
      bytes.readUInt32LE(central) === 0x02014b50 &&
        bytes.readUInt32LE(central + 42) === offset &&
        bytes.readUInt32LE(offset) === 0x04034b50,
      "Invalid package index",
    )
    check(
      bytes.subarray(central + 8, central + 28).equals(bytes.subarray(offset + 6, offset + 26)),
      "Inconsistent package records",
    )
    const method = bytes.readUInt16LE(offset + 8),
      size = bytes.readUInt32LE(offset + 22),
      packed = bytes.readUInt32LE(offset + 18)
    const n = bytes.readUInt16LE(central + 28)
    check(
      n === bytes.readUInt16LE(offset + 26) &&
        !(bytes.readUInt16LE(offset + 6) & 9) &&
        [0, 8].includes(method),
      "Unsupported compression format",
    )
    const raw = bytes.subarray(offset + 30, offset + 30 + n)
    check(raw.equals(bytes.subarray(central + 46, central + 46 + n)), "Path mismatch")
    const name = new TextDecoder('utf-8', { fatal: true }).decode(raw).normalize('NFC')
    const key = name.toLowerCase().replace(/\/$/, '')
    check(
      !names.has(key) &&
        (project && i === 0 ? name === marker && size <= 4096 : allowed(name, includeHidden)),
      "Invalid or duplicate project path",
    )
    if (!project) {
      const type = (bytes.readUInt32LE(central + 38) >>> 16) & 0xf000
      check(!type || type === (name.endsWith('/') ? 0x4000 : 0x8000), "Links and special files are unsupported")
    }
    names.add(key)
    total += size
    check(total <= limit, "Project exceeds 128 MB")
    const start = offset + 30 + n + bytes.readUInt16LE(offset + 28)
    const body = bytes.subarray(start, start + packed)
    const data = method === 8 ? inflateRawSync(body, { maxOutputLength: size || 1 }) : body
    check(
      data.length === size &&
        crc32(data) === bytes.readUInt32LE(offset + 14) &&
        (!name.endsWith('/') || !size),
      "Project verification failed",
    )
    files.set(name, data)
    offset = start + packed
    central += 46 + n + bytes.readUInt16LE(central + 30) + bytes.readUInt16LE(central + 32)
  }
  check(central === end && offset === bytes.readUInt32LE(end + 16), "Incomplete project package")
  return files
}
function collectEntries(files, path, rows, skipManaged = false, includeHidden = []) {
  const fs = files.driver ?? disk
  let size = 0,
    count = Object.keys(rows).length
  function collect(dir) {
    for (const f of files.list(dir)) {
      const name = path ? f.path.slice(path.length + 1) : f.path
      if (!allowed(name, includeHidden)) continue
      check(!f.blocked, "Cannot export links")
      const { p: file, managed } = files.locate(f.path)
      if (skipManaged && managed) continue
      check(!managed, "Cannot export folder environment")
      check(++count <= 2048, "Archive exceeds 2,048 entries")
      if (f.dir) {
        rows[name + '/'] = new Uint8Array()
        collect(f.path)
        continue
      }
      const st = fs.lstatSync(file)
      size += st.size
      check(st.isFile() && st.nlink === 1 && size <= limit, "Archive exceeds 128 MB or contains links")
      const data = files.filter('file.beforeExport', f.path, fs.readFileSync(file))
      check(
        !/-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:api[_-]?key|access[_-]?token|password)["']?\s*[:=]\s*["'][^"']{8,}/i.test(
          data.toString(),
        ),
        "Remove potential plaintext credentials first",
      )
      rows[name] = data
    }
  }
  collect(path)
}

export function directoryArchive(files, path, level = 0, includeHidden = []) {
  const fs = files.driver ?? disk
  const { p, managed } = files.locate(path)
  check(!managed && fs.lstatSync(p).isDirectory(), "Cannot export folder")
  const rows = Object.create(null)
  collectEntries(files, path, rows, true, includeHidden)
  return zipSync(rows, { level })
}

export function exchange(files, path, format, bytes, types = []) {
  const fs = files.driver ?? disk
  const exists = path => !!fs.lstatSync(path, {throwIfNoEntry:false})
  const { extension, plugin, entry: primary, alternateEntries = [] } = format
  const entries = [primary, ...alternateEntries]
  const schema = format.metadata
  function metadataEntry(metadata) {
    check(
      Object.entries(schema.required || {}).every(([k, v]) => metadata[k] === v),
      "Project metadata mismatch",
    )
    const fields = projectMetadata(metadata, schema)
    check(fields, "Project metadata mismatch")
    return schema.entryField === undefined ? schema.file : fields[schema.entryField]?.replace(/^\.\//, '')
  }
  check(path.toLowerCase().endsWith(extension) && allowed(basename(path)), "Invalid project name")
  const p = bytes ? files.writeTarget(path, true) : files.locate(path).p
  const meta = { format: 'studio-project', version: 1, extension, plugin }
  if (!bytes) {
    const rows = Object.create(null)
    // Reserve the first ZIP record for the manifest before counting project files.
    rows[marker] = null
    collectEntries(files, path, rows, false, format.includeHidden)
    const declared =
      schema && rows[schema.file] ? metadataEntry(JSON.parse(rows[schema.file])) : undefined
    const entry = declared ?? entries.find((name) => rows[name])
    check(allowsProjectEntry(format, entry) && rows[entry], "Missing project entry")
    rows[marker] = Buffer.from(
      JSON.stringify({ ...meta, entry, name: basename(path).slice(0, -extension.length) }),
    )
    return zipSync(rows, { level: 0 })
  }
  check(!exists(p), "Project already exists")
  const rows = decode(bytes, true, format.includeHidden),
    header = JSON.parse(rows.get(marker))
  const entry = header.entry
  check(
    Object.entries(meta).every(([key, value]) => header[key] === value) &&
      allowsProjectEntry(format, entry) &&
      (entries.includes(entry) || rows.has(schema?.file)) &&
      rows.has(entry),
    "Project manifest or entry mismatch",
  )
  rows.delete(marker)
  if (types.length)
    check(
      types.some(
        ({ identify: r }) =>
          !r ||
          ((!r.allFiles || r.allFiles.every((n) => rows.has(n))) &&
            (!r.anyFiles ||
              (format.entryExtensions?.length &&
                r.anyFiles.includes(primary) &&
                rows.has(schema?.file)) ||
              r.anyFiles.some((n) => rows.has(n))) &&
            (!r.allDirectories ||
              r.allDirectories.every((n) =>
                Array.from(rows.keys()).some((k) => k.startsWith(n + '/')),
              ))),
      ),
      "Project type mismatch",
    )
  const temp = fs.mkdtempSync(join(dirname(p), '.studio-transfer-'))
  try {
    for (let [name, data] of rows) {
      files.writeTarget(path + '/' + name.replace(/\/$/, ''), name.endsWith('/'))
      const file = join(temp, name)
      if (name.endsWith('/')) {
        fs.mkdirSync(file, { recursive: true })
        continue
      }
      fs.mkdirSync(dirname(file), { recursive: true })
      if (name === schema?.file) {
        const metadata = JSON.parse(data)
        check(metadataEntry(metadata) === entry, "Inconsistent project entry")
        if (schema.idField) {
          projectMetadata(metadata, schema)[schema.idField] = randomUUID()
          data = JSON.stringify(metadata, null, 2)
        }
      }
      if (files.applies('file.beforeImport', path + '/' + name)) {
        const value =
          typeof data === 'string' ? data : new TextDecoder('utf-8', { fatal: true }).decode(data)
        data = files.filter('file.beforeImport', path + '/' + name, value)
      }
      fs.writeFileSync(file, data, { flag: 'wx' })
    }
    check(!exists(p), "Project already exists")
    fs.renameSync(temp, p)
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
  return path
}
export async function projectTransfer(req, files, format, verifySite, types = []) {
  const url = new URL(req.url, 'http://localhost')
  const path = url.searchParams.get('path')
  if (url.pathname === '/pack') return exchange(files, path, format)
  const chunks = []
  let length = 0
  for await (const part of req) {
    length += part.length
    check(length <= limit + 4 * 1024 * 1024, "Project package too large")
    chunks.push(part)
  }
  verifySite()
  return exchange(files, path, format, Buffer.concat(chunks), types)
}

// Publish only new entries. Validate the entire archive before writing anything.
export function archiveOperation(
  files,
  { action, path, name },
  readonly = false,
  includeHidden = [],
) {
  const fs = files.driver ?? disk
  const exists = path => !!fs.lstatSync(path, {throwIfNoEntry:false})
  check(!readonly && typeof path === 'string', "Read-only window")
  const parent = path && dirname(path) !== '.' ? dirname(path) : ''
  const relative = (leaf) => (parent ? parent + '/' + leaf : leaf)
  if (action === 'compress') {
    check(
      typeof name === 'string' && !name.includes('/') && allowed(name) && /\.zip$/i.test(name),
      "Invalid archive name",
    )
    const target = relative(name)
    const p = files.writeTarget(target)
    check(!exists(p), "File exists. Choose another name.")
    const bytes = directoryArchive(files, path, 6, includeHidden)
    const temp = fs.mkdtempSync(join(dirname(p), '.studio-transfer-'))
    try {
      const file = join(temp, 'archive')
      fs.writeFileSync(file, bytes, { mode: 0o600 })
      fs.linkSync(file, p)
    } finally {
      fs.rmSync(temp, { recursive: true, force: true })
    }
    return target
  }
  check(['extract', 'extractFolder'].includes(action) && /\.zip$/i.test(path), "Select a ZIP file")
  const { p } = files.locate(path, true)
  const st = fs.lstatSync(p)
  check(st.isFile() && st.size <= limit + 4 * 1024 * 1024, "Archive too large or unreadable")
  const entries = decode(fs.readFileSync(p), false, includeHidden)
  const folder = action === 'extractFolder' ? basename(path).slice(0, -4) : ''
  if (action === 'extractFolder') check(allowed(folder), "Invalid extraction folder name")
  const dirs = new Set()
  const output = []
  function reserve(key, directory = false) {
    const target = files.writeTarget(relative(key), directory)
    check(!exists(target), "File or folder already exists: " + key)
    return target
  }
  if (folder) dirs.add(reserve(folder, true))
  for (const [entry, bytes] of entries) {
    const key = folder ? folder + '/' + entry : entry
    const parts = key.split('/')
    const file = parts.pop()
    let dir = ''
    for (const part of parts) {
      dir = dir ? dir + '/' + part : part
      dirs.add(reserve(dir, true))
    }
    if (!file) continue
    const dest = reserve(key)
    const target = relative(key)
    const data = files.applies('file.beforeImport', target)
      ? files.filter(
          'file.beforeImport',
          target,
          new TextDecoder('utf-8', { fatal: true }).decode(bytes),
        )
      : bytes
    output.push([dest, data])
  }
  const created = [],
    written = []
  try {
    for (const dir of dirs) {
      fs.mkdirSync(dir, { mode: 0o700 })
      created.push(dir)
    }
    for (const [dest, data] of output) {
      const fd = fs.openSync(dest, 'wx', 0o600)
      written.push(dest)
      try {
        fs.writeFileSync(fd, data)
      } finally {
        fs.closeSync(fd)
      }
    }
  } catch (error) {
    for (const dest of written.reverse()) fs.rmSync(dest, { force: true })
    for (const dir of created.reverse()) fs.rmdirSync(dir)
    throw error
  }
  return folder ? relative(folder) : parent
}
