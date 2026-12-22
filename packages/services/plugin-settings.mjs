import { check } from '../contracts/index.mjs'
import { matches } from '../contracts/descriptors.mjs'
import { json, atomic, hash, exists } from './files.mjs'
import fs from 'node:fs'
import { dirname } from 'node:path'

// Separate from the shared state and preferences transmitted to every view.
export function publicSettings(
  path,
  readonly,
  plugins,
  caller,
  { owner, key, action, value, revision },
) {
  const plugin = plugins.find((p) => p.active && p.id === owner)
  const field = plugin?.exposes?.settings?.find((f) => f.key === key)
  const id = owner + '.' + key
  check(field && caller?.active && ['read', 'write'].includes(action), 'Setting unavailable')
  check(
    caller.id === owner || caller.consumesSettings?.includes(id + ':' + action),
    'Setting access denied',
  )
  const folders = [dirname(dirname(path)), dirname(path)]
  for (const dir of folders)
    if (exists(dir))
      check(
        fs.lstatSync(dir).isDirectory() && fs.realpathSync(dir) === dir,
        'Invalid settings path',
      )
  const read = () => {
    const data = json(path, {})
    check(data && typeof data === 'object' && !Array.isArray(data), 'Invalid settings file')
    const stored = data[id]
    check(
      stored === undefined ||
        (Number.isSafeInteger(stored?.sequence) &&
          stored.sequence > 0 &&
          Object.hasOwn(stored, 'value')),
      'Invalid settings entry',
    )
    const value = stored && matches(field, stored.value) ? stored.value : field.default
    return { data, current: { value, revision: hash(JSON.stringify([stored, value])) } }
  }
  if (action === 'read') return read().current
  check(!readonly, "Read-only workspace")
  check(
    field.access === 'readwrite' && matches(field, value) && JSON.stringify(value).length <= 8192,
    'Invalid setting write',
  )
  for (const dir of folders) if (!exists(dir)) fs.mkdirSync(dir, { mode: 0o700 })
  check(fs.realpathSync(dirname(path)) === dirname(path))
  const lock = path + '.lock'
  fs.mkdirSync(lock)
  try {
    const { data, current } = read()
    check(revision === undefined || current.revision === revision, 'Setting changed')
    data[id] = { value, sequence: (data[id]?.sequence || 0) + 1 }
    atomic(path, data)
    return read().current
  } finally {
    fs.rmdirSync(lock)
  }
}
