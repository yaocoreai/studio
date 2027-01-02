import fs from 'node:fs'
import { join, dirname, basename, isAbsolute } from 'node:path'
import {
  check,
  managedProjectEnvironment,
  json,
  hash,
  atomic,
  userStudioHome,
  inside,
  exists,
  desktopInstances,
  watchDesktopInstances,
} from './sdk.mjs'

const invalid = 'Choose a folder.'
const conflict = 'Folder list changed. Please try again.'
function settingsPath() {
  const home = userStudioHome()
  const dir = join(home, 'data', 'launcher')
  for (const path of [home, dirname(dir), dir])
    if (exists(path)) check(fs.lstatSync(path).isDirectory(), 'Linked configuration rejected')
  return join(dir, 'settings.json')
}

export function validateFolder(root) {
  try {
    check(isAbsolute(root) && fs.realpathSync(root) === root && !inside(userStudioHome(), root))
    const stat = fs.lstatSync(root)
    check(stat.isDirectory())
    fs.accessSync(root, fs.constants.R_OK | fs.constants.X_OK)
    return root
  } catch {
    throw Error(invalid)
  }
}

export function readFolders() {
  const data = json(settingsPath(), { folders: [], startup: 'last' })
  check(
    Array.isArray(data.folders) && data.folders.every((x) => x && isAbsolute(x.path)),
    'Invalid directory settings',
  )
  return { ...data, recent: data.folders.map((x) => x.path), version: hash(JSON.stringify(data)) }
}
export function changeFolders(action, path, value, version) {
  const state = readFolders()
  if (version !== undefined) check(state.version === version, conflict)
  const { folders, recent, version: ignored, ...prefs } = state
  const i = recent.indexOf(path)
  if (action === 'add' || action === 'visit') {
    validateFolder(path)
    if (i < 0) folders.push({ path })
    if (action === 'visit') prefs.last = path
  } else if (action === 'startup') {
    check(['last', 'choose', 'fixed'].includes(value), 'Invalid startup mode')
    if (value === 'fixed') check(i >= 0, 'Unknown folder')
    prefs.startup = value
    prefs.fixed = value === 'fixed' ? path : undefined
  } else if (action === 'window') {
    check(['reuse', 'new'].includes(value), 'Invalid window mode')
    prefs.window = value
  } else {
    check(i >= 0, 'Unknown folder')
    if (action === 'remove' || action === 'relocate') {
      const replacement = action === 'relocate' ? validateFolder(value) : undefined
      if (replacement) {
        check(!recent.includes(replacement), 'Folder already listed')
        folders[i].path = replacement
      } else folders.splice(i, 1)
      if (prefs.last === path) prefs.last = replacement
      if (prefs.fixed === path) {
        prefs.fixed = replacement
        if (!replacement) prefs.startup = 'choose'
      }
    } else if (action === 'rename') {
      check(typeof value === 'string' && value.trim() && value.length <= 128, 'Invalid name')
      folders[i].name = value.trim()
    } else if (action === 'move') {
      check(Number.isInteger(value) && value >= 0 && value < folders.length, 'Invalid position')
      folders.splice(value, 0, folders.splice(i, 1)[0])
    } else throw Error('Invalid directory operation')
  }
  atomic(settingsPath(), { ...prefs, folders })
  return readFolders()
}
// Watch the parent so atomic replacements of the recent list remain observable.
export function waitForFolderChange(version, response) {
  return new Promise((resolve, reject) => {
    const watchers = []
    let reconcile
    function close() {
      clearInterval(reconcile)
      response.off('close', close)
      for (const watcher of watchers) watcher.close()
      resolve(false)
    }
    function changed() {
      resolve(true)
      close()
    }
    function failed(error) {
      reject(error)
      close()
    }
    if (response.destroyed) return close()
    response.once('close', close)
    try {
      const file = settingsPath()
      const dir = dirname(file)
      const present = exists(dir)
      watchers.push(
        fs
          .watch(present ? dir : dirname(dir), { persistent: false }, (_, name) => {
            if (!name || name === (present ? basename(file) : basename(dir))) changed()
          })
          .on('error', failed),
      )
      const instances = watchDesktopInstances(changed)
      if (instances) watchers.push(instances.on('error', failed))
      // A rapid replacement can be coalesced by the OS. Only reconcile the
      // small local list while a menu is open, without rediscovering servers.
      if (readFolders().version !== version) return changed()
      reconcile = setInterval(() => {
        try {
          if (readFolders().version !== version) changed()
        } catch (error) {
          failed(error)
        }
      }, 2000).unref()
    } catch (error) {
      failed(error)
    }
  })
}

export function rememberFolder(root, version) {
  changeFolders('visit', root, undefined, version)
}
export function lastFolder() {
  const state = readFolders()
  if (state.startup === 'choose') return
  const target = state.startup === 'fixed' ? state.fixed : (state.last ?? state.recent[0])
  if (target && state.recent.includes(target))
    try {
      return validateFolder(target)
    } catch {}
}
export function rememberOpened(root) {
  const state = readFolders()
  if (state.last !== root) rememberFolder(root, state.version)
}

export function compatibleInstances(instances, productHome) {
  return instances.filter(
    (x) =>
      x.clientId === 'launcher' &&
      !x.terminal &&
      (productHome ? x.product && x.environment === hash(productHome) : !x.product),
  )
}

export async function resolveInstance(root, instances, productHome, readonly = false) {
  validateFolder(root)
  const local = join(userStudioHome(), 'projects', hash(root))
  const home = managedProjectEnvironment(local) ? local : userStudioHome()
  const matches = compatibleInstances(instances ?? (await desktopInstances()), productHome).filter(
    (x) =>
      x.root === root && x.status.readonly === readonly && (x.product || x.environment === hash(home)),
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
  const { recent, version, folders, startup, fixed, window } = readFolders()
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
      name: folders.find((f) => f.path === path)?.name || basename(path) || path,
      missing: !fs.existsSync(path),
      current: path === root,
      terminal: !!instance?.terminal,
      readonly: !!instance?.status.readonly,
      url: instance?.url,
    })
  }
  for (const path of recent)
    add(
      path,
      instances.find((x) => x.root === path),
    )
  return { version, startup, fixed, window: window ?? 'reuse', rows: [...rows.values()] }
}
