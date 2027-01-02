import { packaged } from './package-source.mjs'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { isAbsolute, join, resolve } from 'node:path'
import { check, idPattern } from '../contracts/index.mjs'
import { hash, inside, userStudioHome } from './files.mjs'
import { privateStorage } from './private-storage.mjs'

const areas = ['config', 'cache', 'data']
const keyPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/
const valueLimit = 1024 * 1024
const areaLimit = 64 * 1024 * 1024
const recordLimit = Math.ceil(valueLimit / 3) * 4 + 256
const actions = {
  list: [],
  read: ['key'],
  write: ['key', 'revision', 'format', 'value'],
  remove: ['key', 'revision'],
}

// Only the host chooses these locations. Keep them out of snapshots and error responses.
export function storageLocations(env = process.env) {
  return Object.fromEntries(
    areas.map((area) => [
      area,
      env['STUDIO_PLUGIN_' + area.toUpperCase() + '_DIR'] ?? env.STUDIO_PLUGIN_STORAGE_DIR ?? null,
    ]),
  )
}

// Trust, private storage and vault domains must agree on the installation source.
export function pluginSource(row) {
  if (row.source === 'github') return ['github', row.packageName, row.repository]
  if (row.source === 'local' && !row.localBuild) return ['archive', row.packageName]
  return [row.localBuild ? 'local' : 'package', row.packageName, row.registry]
}

export function installationNamespace(home, plugin, row) {
  // The verified environment owns the namespace across upgrades, even when the bytes are shared.
  const location = row.installationHome
    ? join(row.installationHome, 'plugins', plugin.id)
    : row.path ?? join(home, 'plugins', plugin.id)
  const installation = location === join(userStudioHome(), 'plugins', plugin.id) ? 'user' : location
  const source = row.source==='builtin' ? ['product'] : pluginSource(row)
  return plugin.id + '-' + hash(JSON.stringify([installation, ...source]))
}

function validateRecord(record) {
  check(
    typeof record?.revision === 'string' && /^[a-f0-9-]{36}$/.test(record.revision),
    'STORAGE_INVALID',
  )
  if (record.format === 'bytes') {
    check(typeof record.value === 'string', 'STORAGE_INVALID')
    const bytes = Buffer.from(record.value, 'base64')
    check(bytes.toString('base64') === record.value, 'STORAGE_INVALID')
    check(bytes.length <= valueLimit, 'STORAGE_LIMIT')
  } else {
    check(record.format === 'json' && Object.hasOwn(record, 'value'), 'STORAGE_INVALID')
    check(Buffer.byteLength(JSON.stringify(record.value)) <= valueLimit, 'STORAGE_LIMIT')
  }
  return record
}

function access(opts, locations, name, request) {
  const { action, area, key, revision } = request
  const base = locations[area]
  const user = userStudioHome()
  const root = base === null ? user : resolve(base)
  if (base !== null) {
    check(
      isAbsolute(base) && fs.realpathSync(root) === root && fs.lstatSync(root).isDirectory(),
      'STORAGE_LOCATION',
    )
  }
  const parent = base === null ? join(user, 'plugin-storage') : join(root, '.studio-plugin-storage')
  if (base !== null) check(!inside(opts.root, parent) && !inside(user, parent), 'STORAGE_LOCATION')
  const dir = join(parent, area, name)
  check(!inside(parent, opts.root), 'STORAGE_LOCATION')
  const record =
    action === 'write'
      ? validateRecord({ revision: randomUUID(), format: request.format, value: request.value })
      : undefined
  const store = privateStorage([parent], [root])
  for (const path of [root, parent, join(parent, area), dir]) {
    if (!store.exists(path)) {
      if (action === 'read') return null
      if (action === 'list') return []
      if (action === 'remove' || revision !== null) throw Error('STORAGE_CONFLICT')
      try {
        store.mkdir(path)
      } catch (error) {
        if (error.code !== 'EEXIST') throw error
      }
    }
    check(store.stat(path).isDirectory() && store.canonical(path) === path, 'STORAGE_LOCATION')
  }
  // Hex filenames preserve distinct keys even on case-insensitive file systems.
  const entries = () => store.list(dir).filter((file) => /^(?:[a-f0-9]{2}){1,96}\.json$/.test(file))
  if (action === 'list')
    return entries()
      .map((file) => Buffer.from(file.slice(0, -5), 'hex').toString())
      .filter((k) => keyPattern.test(k))
      .sort()
  const path = join(dir, Buffer.from(key).toString('hex') + '.json')
  function read() {
    if (!store.exists(path)) return null
    const info = store.stat(path)
    check(info.isFile() && info.size <= recordLimit, 'STORAGE_INVALID')
    const { revision, format, value } = validateRecord(store.json(path))
    return { revision, format, value }
  }
  if (action === 'read') return read()
  // Serialize revision and quota checks across independent Studio processes.
  const lock = join(dir, '.lock')
  try {
    store.mkdir(lock)
  } catch (error) {
    if (error.code === 'EEXIST') throw Error('STORAGE_BUSY')
    throw error
  }
  try {
    const previous = read()
    check((previous?.revision ?? null) === revision, 'STORAGE_CONFLICT')
    if (action === 'remove') {
      check(previous, 'STORAGE_CONFLICT')
      store.remove(path)
      return true
    }
    const files = entries()
    check(previous || files.length < 1024, 'STORAGE_LIMIT')
    const body = JSON.stringify(record)
    let size = Buffer.byteLength(body)
    for (const file of files) {
      const other = join(dir, file)
      if (other !== path) size += store.stat(other).size
    }
    check(size <= areaLimit, 'STORAGE_LIMIT')
    store.atomic(path, body)
    return record.revision
  } finally {
    store.rmdir(lock)
  }
}

// The site and installation are authenticated server objects, never request fields.
export function pluginStorageRequest(opts, locations, plugin, row, request) {
  check(
    plugin?.active &&
      idPattern.test(plugin.id) &&
      row?.active &&
      row.type === 'plugin' &&
      row.id === plugin.id &&
      !row.preview &&
      !opts.preview &&
      (row.source === 'builtin' || packaged(row) && !!row.packageName) &&
      plugin.services?.includes('pluginStorage'),
    'STORAGE_DENIED',
  )
  check(
    request?.version === 1 &&
      areas.includes(request.area) &&
      typeof request.action === 'string' &&
      Object.hasOwn(actions, request.action),
    'STORAGE_INVALID',
  )
  const fields = ['action', 'area', 'version', ...actions[request.action]]
  check(
    Object.keys(request).length === fields.length && fields.every((k) => Object.hasOwn(request, k)),
    'STORAGE_INVALID',
  )
  if (request.action !== 'list')
    check(typeof request.key === 'string' && keyPattern.test(request.key), 'STORAGE_INVALID')
  if (request.action === 'write' || request.action === 'remove') {
    check(!opts.readonly && !opts.dryRun && !opts.preview, 'STORAGE_READ_ONLY')
    check(request.revision === null || typeof request.revision === 'string', 'STORAGE_INVALID')
  }
  try {
    return access(opts, locations, installationNamespace(opts.home, plugin, opts.composition ? {...row,path:undefined}:row), request)
  } catch (error) {
    if (/^STORAGE_[A-Z_]+$/.test(error.message)) throw error
    throw Error('STORAGE_UNAVAILABLE')
  }
}
