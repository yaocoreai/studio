import { packaged } from './package-source.mjs'
import {packageMeta} from '../contracts/package.mjs'
import fs from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { check, idPattern } from '../contracts/index.mjs'
import { acquireRecovery, acquireWriter, retireWriter } from './update-lock.mjs'
import { atomic, exists, hash, json, mkdir, userStudioHome } from './files.mjs'

export function digest(dir, { npmTree = false, measure } = {}) {
  const h = []
  function visit(path) {
    for (const n of fs.readdirSync(join(dir, path)).sort()) {
      const name = join(path, n),
        file = join(dir, name),
        s = fs.lstatSync(file)
      // npm may link dependency binaries. Hash the link text, never its target.
      if (npmTree && s.isSymbolicLink()) {
        h.push([name, 'link', fs.readlinkSync(file)])
        continue
      }
      check(
        !s.isSymbolicLink() && (s.isDirectory() || (s.isFile() && s.nlink === 1)),
        'Extension contains links',
      )
      if (s.isDirectory()) visit(name)
      else {
        measure?.(s.size)
        h.push([name, hash(fs.readFileSync(file))])
      }
    }
  }
  visit('')
  return hash(JSON.stringify(h))
}
// Installation records contain a digest, never an executable path supplied by a project.
export function storePath(value) {
  check(typeof value === 'string' && /^[a-f0-9]{64}$/.test(value), 'Invalid store reference')
  return join(userStudioHome(), 'store', value)
}

export function verifyStored(value) {
  const path = storePath(value)
  check(
    fs.realpathSync(path) === path && fs.lstatSync(path).isDirectory() && digest(path) === value,
    'Extension store integrity failure',
  )
  return path
}

export function publishStored(from, value) {
  const path = storePath(value)
  const root = dirname(path)
  for (const folder of [dirname(root), root]) {
    try {
      fs.mkdirSync(folder, { mode: 0o700 })
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
    check(
      fs.lstatSync(folder).isDirectory() && fs.realpathSync(folder) === folder,
      'Extension store cannot be a link',
    )
  }
  if (!exists(path)) {
    const stage = fs.mkdtempSync(join(root, '.publishing-'))
    try {
      const next = join(stage, 'package')
      fs.cpSync(from, next, { recursive: true, errorOnExist: true, force: false })
      check(digest(next) === value, 'Package changed after preview. Review again.')
      // Concurrent installations can publish the same complete directory. Never replace a winner.
      try {
        fs.renameSync(next, path)
      } catch (error) {
        if (!['EEXIST', 'ENOTEMPTY'].includes(error.code)) throw error
      }
    } finally {
      fs.rmSync(stage, { recursive: true, force: true })
    }
  }
  return verifyStored(value)
}

const digestPattern = /^[a-f0-9]{64}$/
const invalid = 'Invalid extension store index. Preserve the store and restore the index.'
const indexPath = () => join(userStudioHome(), 'store-index.json')
const mutexPath = () => join(userStudioHome(), '.store-updating')

function directory(path) {
  const stat = fs.lstatSync(path)
  check(
    stat.isDirectory() && fs.realpathSync(path) === path,
    'Unsafe store or reference directory: ' + path,
  )
  return stat
}

function exclusive(run) {
  mkdir(userStudioHome())
  directory(userStudioHome())
  const mutex = mutexPath()
  if (exists(mutex)) {
    directory(mutex)
    acquireRecovery(mutex)
  } else acquireWriter(mutex)
  try {
    return run()
  } finally {
    retireWriter(mutex)
  }
}

function readRegistry() {
  const record = json(indexPath(), null)
  if (!record && !exists(indexPath())) return { format: 1, environments: [], managed: [] }
  const data = record?.data
  check(
    data?.format === 1 &&
      record.checksum === hash(JSON.stringify(data)) &&
      Array.isArray(data.environments) &&
      Array.isArray(data.managed) &&
      data.managed.every((value) => typeof value === 'string' && digestPattern.test(value)),
    invalid,
  )
  for (const item of data.environments) {
    check(
      typeof item?.home === 'string' &&
        resolve(item.home) === item.home &&
        typeof item.parent === 'string',
      invalid,
    )
  }
  return data
}

function readIndex() {
  const data = readRegistry()
  for (const item of data.environments) {
    check(
      typeof item.device === 'number' &&
        Array.isArray(item.digests) &&
        item.digests.every((value) => typeof value === 'string' && digestPattern.test(value)),
      invalid,
    )
  }
  return data
}

function saveIndex(data) {
  atomic(indexPath(), { data, checksum: hash(JSON.stringify(data)) })
}

// Only retire a missing project if its containing directory is still the same filesystem object.
function anchor(home) {
  const root = basename(home) === '.studio' ? dirname(home) : home
  const stat = directory(dirname(root))
  return stat.dev + '/' + stat.ino
}

// Register before publication. A crash may leave an extra owner, never an unindexed new package.
export function withStoreRegistration(options, changes, run) {
  const home = options.storeOwner ?? options.home
  return exclusive(() => {
    const data = readIndex()
    const parent = anchor(home)
    const owner = data.environments.find((item) => item.home === home) ?? { home, digests: [] }
    if (!data.environments.includes(owner)) data.environments.push(owner)
    owner.parent = parent
    owner.device = directory(home).dev
    const candidates = new Set(owner.digests)
    for (const row of Object.values(
      json(join(home, 'extensions.lock.json'), { entries: {} }).entries,
    )) {
      if (
        packaged(row) &&
        !row.removed &&
        typeof row.hash === 'string' &&
        digestPattern.test(row.hash)
      )
        candidates.add(row.hash)
    }
    const managed = new Set(data.managed)
    for (const { reviewedHash, remove } of changes) {
      if (!remove) {
        if (!exists(storePath(reviewedHash))) managed.add(reviewedHash)
        candidates.add(reviewedHash)
      }
    }
    owner.digests = [...candidates]
    data.managed = [...managed]
    saveIndex(data)
    try {
      return run()
    } catch (error) {
      if (!exists(join(home, 'extensions.lock.json')) && !exists(join(home, 'backups'))) {
        data.environments = data.environments.filter((item) => item !== owner)
        saveIndex(data)
      }
      throw error
    }
  })
}

export function registerOpenedStore(home, state) {
  if (!Object.values(state.entries).some((row) => packaged(row))) return
  if (!readRegistry().environments.some((item) => item.home === home))
    withStoreRegistration({ home }, [], () => {})
}

function collect(home, references) {
  const error = 'Invalid extension references in ' + home
  directory(home)
  check(!exists(join(home, '.updating')), 'Environment update in progress: ' + home)
  function add(key, row, snapshot) {
    check(
      row?.type === 'plugin' &&
        typeof row.id === 'string' &&
        idPattern.test(row.id) &&
        key === 'plugin:' + row.id &&
        (row.source === 'builtin' || packaged(row)) &&
        (row.removed === undefined || typeof row.removed === 'boolean'),
      error,
    )
    if (row.removed || row.source === 'builtin') return
    check(typeof row.hash === 'string' && digestPattern.test(row.hash), error)
    const items = references.get(row.hash) ?? []
    items.push({
      home,
      id: row.id,
      ...(snapshot ? { snapshot } : { enabled: row.enabled !== false }),
    })
    references.set(row.hash, items)
  }
  const lock = join(home, 'extensions.lock.json')
  if (home !== userStudioHome()) check(exists(lock), 'Missing extension lock: ' + home)
  if (exists(lock)) {
    const state = json(lock)
    check(
      state?.format === 1 &&
        state.entries &&
        typeof state.entries === 'object' &&
        !Array.isArray(state.entries),
      error,
    )
    for (const [key, row] of Object.entries(state.entries)) add(key, row)
  }
  const backups = join(home, 'backups')
  if (!exists(backups)) return
  directory(backups)
  for (const name of fs.readdirSync(backups)) {
    // Rollback only accepts original plugin and toolkit groups, never undo or restored records.
    if (!/^(plugin|toolkit)-[a-z0-9-]+-\d+$/.test(name)) continue
    const dir = join(backups, name)
    directory(dir)
    const log = json(join(dir, 'snapshot.json'))
    check(Array.isArray(log?.records), error)
    for (const record of log.records) {
      check(record && typeof record.k === 'string' && record.row?.id, error)
      if (record.old !== undefined) add(record.k, record.old, name)
    }
  }
}

function inventory(prune, dryRun) {
  const data = readIndex()
  const root = join(userStudioHome(), 'store')
  const references = new Map()
  const homes = new Set([userStudioHome()])
  const stale = []
  for (const item of data.environments) {
    if (item.home === userStudioHome()) continue
    check(anchor(item.home) === item.parent, 'Cannot verify reference directory: ' + item.home)
    if (exists(item.home)) {
      check(directory(item.home).dev === item.device, 'Reference volume changed: ' + item.home)
      homes.add(item.home)
    } else {
      const container = basename(item.home) === '.studio' ? dirname(item.home) : item.home
      const parent = exists(container) ? container : dirname(container)
      check(directory(parent).dev === item.device, 'Reference volume unavailable: ' + item.home)
      stale.push(item.home)
    }
  }
  for (const home of homes) collect(home, references)
  const entries = []
  const managed = new Set(data.managed)
  if (exists(root)) {
    directory(root)
    for (const value of fs.readdirSync(root).sort()) {
      if (!digestPattern.test(value)) continue
      const path = storePath(value)
      directory(path)
      let bytes = 0
      check(
        digest(path, {
          measure: (size) => {
            bytes += size
          },
        }) === value,
        'Extension store integrity failure',
      )
      const meta = packageMeta(json(join(path,'package.json')))
      check(
        typeof meta?.id === 'string' && idPattern.test(meta.id) && typeof meta.version === 'string',
        'Invalid stored plugin',
      )
      const refs = references.get(value) ?? []
      const status = refs.length ? 'referenced' : managed.has(value) ? 'unused' : 'untracked'
      entries.push({
        id: meta.id,
        version: meta.version,
        digest: value,
        bytes,
        status,
        references: refs,
      })
    }
  }
  const unused = entries.filter((item) => item.status === 'unused')
  const sum = (rows) => rows.reduce((total, item) => total + item.bytes, 0)
  const result = {
    totalBytes: sum(entries),
    reclaimableBytes: sum(unused),
    stale,
    entries: prune ? unused : entries,
  }
  if (!prune) return result
  if (!dryRun) {
    for (const item of unused) {
      const path = verifyStored(item.digest)
      fs.rmSync(path, { recursive: true })
      managed.delete(item.digest)
    }
    data.managed = [...managed]
    data.environments = data.environments.filter((item) => !stale.includes(item.home))
    for (const owner of data.environments)
      owner.digests = [...references]
        .filter(([, refs]) => refs.some((ref) => ref.home === owner.home))
        .map(([value]) => value)
    saveIndex(data)
  }
  return { ...result, dryRun, removedBytes: dryRun ? 0 : result.reclaimableBytes }
}

export function extensionStore(action, dryRun = false) {
  check(['list', 'prune'].includes(action), 'Unknown store operation')
  if (!exists(userStudioHome()))
    return {
      totalBytes: 0,
      reclaimableBytes: 0,
      stale: [],
      entries: [],
      ...(action === 'prune' ? { dryRun, removedBytes: 0 } : {}),
    }
  directory(userStudioHome())
  if (action === 'prune' && !dryRun) return exclusive(() => inventory(true, false))
  check(!exists(mutexPath()), 'Store update in progress')
  return inventory(action === 'prune', dryRun)
}
