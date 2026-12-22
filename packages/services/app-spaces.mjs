import fs from 'node:fs'
import { join, basename, isAbsolute } from 'node:path'
import { check } from '../contracts/index.mjs'
import { json, hash, atomic, userStudioHome, inside, exists } from './files.mjs'
import { desktopInstances } from './control.mjs'
import { selectionOnly } from './project-skills.mjs'

const invalid = 'Choose a writable workspace folder.'
const conflict = 'Workspace list changed. Please try again.'
function settingsPath() {
  const home = userStudioHome()
  const dir = join(home, 'app')
  for (const path of [home, dir])
    if (exists(path)) check(fs.lstatSync(path).isDirectory(), 'Linked configuration rejected')
  return join(dir, 'workspaces.json')
}

export function validateSpace(root) {
  try {
    check(isAbsolute(root) && fs.realpathSync(root) === root && !inside(userStudioHome(), root))
    const stat = fs.lstatSync(root)
    check(stat.isDirectory() && stat.mode & 0o222)
    fs.accessSync(root, fs.constants.R_OK | fs.constants.W_OK | fs.constants.X_OK)
    const local = join(root, '.studio')
    if (exists(local)) check(fs.lstatSync(local).isDirectory())
    return root
  } catch {
    throw Error(invalid)
  }
}

export function readSpaces() {
  const data = json(settingsPath(), { defaultWorkspace: null, recent: [] })
  check(
    data &&
      (data.defaultWorkspace === null ||
        (typeof data.defaultWorkspace === 'string' && isAbsolute(data.defaultWorkspace))) &&
      Array.isArray(data.recent) &&
      data.recent.every((x) => typeof x === 'string' && isAbsolute(x)),
    'Invalid setting option',
  )
  return { ...data, version: hash(JSON.stringify(data)) }
}

export function saveSpace(root, asDefault, version) {
  validateSpace(root)
  const path = settingsPath()
  const before = readSpaces()
  check(before.version === version, conflict)
  const defaultWorkspace = asDefault ? root : before.defaultWorkspace
  check(defaultWorkspace, invalid)
  const recent = [...new Set([root, before.defaultWorkspace, ...before.recent])]
    .filter((x) => x && x !== defaultWorkspace)
    .slice(0, 12)
  atomic(path, { defaultWorkspace, recent })
}

export function defaultSpace() {
  const { defaultWorkspace } = readSpaces()
  try {
    return validateSpace(defaultWorkspace)
  } catch {
    return null
  }
}

export async function resolveInstance(root, instances = undefined) {
  validateSpace(root)
  const local = join(root, '.studio')
  const home = exists(local) && !selectionOnly(local) ? local : userStudioHome()
  const matches = (instances ?? (await desktopInstances())).filter(
    (x) => x.workspace === hash(root) && x.environment === hash(home) && !x.status.readonly,
  )
  return matches.find((x) => !x.terminal) ?? matches[0]
}

function spaceId(path, instance) {
  return hash(JSON.stringify([path, instance?.instanceId]))
}

export async function spaceMenu(root, port, instances) {
  const { defaultWorkspace, recent, version } = readSpaces()
  instances ??= await desktopInstances()
  const rows = new Map()
  function add(path, instance) {
    if (!path) return
    const old = rows.get(path)
    if (old?.url && (!instance || instance.status.port !== port)) return
    // A restarted server can reuse the same port with different permissions.
    rows.set(path, {
      id: spaceId(path, instance),
      path,
      name: basename(path) || path,
      current: path === root,
      primary: path === defaultWorkspace,
      terminal: !!instance?.terminal,
      readonly: !!instance?.status.readonly,
      url: instance?.url,
    })
  }
  add(defaultWorkspace)
  add(root)
  for (const instance of instances) if (instance.root) add(instance.root, instance)
  for (const path of recent) add(path)
  return { version, rows: [...rows.values()] }
}
