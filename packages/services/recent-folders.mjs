import fs from 'node:fs'
import { join, basename, isAbsolute } from 'node:path'
import { check } from '../contracts/index.mjs'
import { managedProjectEnvironment, json, hash, atomic, userStudioHome, inside, exists } from './files.mjs'
import { desktopInstances } from './control.mjs'

const invalid = 'Choose a folder.'
const conflict = 'Folder list changed. Please try again.'
function settingsPath() {
  const home = userStudioHome()
  const dir = join(home, 'app')
  for (const path of [home, dir])
    if (exists(path)) check(fs.lstatSync(path).isDirectory(), 'Linked configuration rejected')
  return join(dir, 'recent-folders.json')
}

export function validateFolder(root) {
  try {
    check(isAbsolute(root) && fs.realpathSync(root) === root && !inside(userStudioHome(), root))
    const stat = fs.lstatSync(root)
    check(stat.isDirectory())
    fs.accessSync(root, fs.constants.R_OK | fs.constants.X_OK)
    const local = join(root, '.studio')
    if (exists(local)) check(fs.lstatSync(local).isDirectory())
    return root
  } catch {
    throw Error(invalid)
  }
}

export function readFolders() {
  const recent = json(settingsPath(), [])
  check(
    Array.isArray(recent) && recent.every((x) => typeof x === 'string' && isAbsolute(x)),
    'Invalid recent folder',
  )
  return { recent, version: hash(JSON.stringify(recent)) }
}

export function rememberFolder(root, version) {
  validateFolder(root)
  const before = readFolders()
  check(before.version === version, conflict)
  atomic(settingsPath(), [...new Set([root, ...before.recent])].slice(0, 12))
}

export function lastFolder() {
  try {
    const [last] = readFolders().recent
    return last && validateFolder(last)
  } catch {
    return undefined
  }
}

// A confirmed desktop session owns the history change, not a speculative launch.
export function rememberOpened(root) {
  try {
    const { recent, version } = readFolders()
    if (recent[0] !== root) rememberFolder(root, version)
  } catch {
    console.warn('Studio · Cannot update recent folders')
  }
}

export function compatibleInstances(instances, productHome) {
  return instances.filter((x) => !productHome || !x.product || x.environment === hash(productHome))
}

export async function resolveInstance(root, instances, productHome, readonly = false) {
  validateFolder(root)
  const local = join(root, '.studio')
  const home = managedProjectEnvironment(local) ? local : userStudioHome()
  const matches = compatibleInstances(instances ?? (await desktopInstances()), productHome).filter(
    (x) =>
      x.root === root &&
      x.status.readonly === readonly &&
      (x.product || x.environment === hash(home)),
  )
  const preferred = matches.filter((x) => !!x.product === !!productHome)
  const candidates = preferred.length ? preferred : matches
  check(
    new Set(candidates.map((x) => x.environment)).size <= 1,
    'Multiple Studio instances. Select one with -p PORT.',
  )
  return candidates.find((x) => !x.terminal) ?? candidates[0]
}

function navigationToken(path, instance) {
  return hash(JSON.stringify([path, instance?.instanceId]))
}

export async function folderMenu(root, port, instances) {
  const { recent, version } = readFolders()
  instances ??= await desktopInstances()
  const rows = new Map()
  function add(path, instance) {
    if (!path) return
    const old = rows.get(path)
    if (
      old?.url &&
      (!instance ||
        old.url === 'http://127.0.0.1:' + port ||
        (instance.status.port !== port && (!old.readonly || instance.status.readonly)))
    )
      return
    // A restarted server can reuse the same port with different permissions.
    rows.set(path, {
      id: navigationToken(path, instance),
      path,
      name: basename(path) || path,
      current: path === root,
      terminal: !!instance?.terminal,
      readonly: !!instance?.status.readonly,
      url: instance?.url,
    })
  }
  add(root)
  for (const instance of instances) if (instance.root) add(instance.root, instance)
  for (const path of recent) add(path)
  return { version, rows: [...rows.values()] }
}
