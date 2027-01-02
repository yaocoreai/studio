import {validConsumption,validateResources} from './resources.mjs'
import { validateBindings } from './keybindings.mjs'
import { validateDescriptors } from './descriptors.mjs'
import { validateContributions } from './contributions.mjs'
export const idPattern = /^[a-z][a-z0-9-]{0,62}$/
export function check(value, msg = "Invalid request") {
  if (!value) throw Error(msg)
}
export function valid(meta, type) {
  check(['plugin', 'toolkit'].includes(type) && idPattern.test(meta?.id) && meta.type === type && meta.id !== 'studio', "Invalid extension ID or type")
  check(
    meta.apiVersion === 1 && /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(meta.version),
    "Incompatible extension version",
  )
  if (meta.tools !== undefined)
    check(
      Array.isArray(meta.tools) &&
        meta.tools.length <= 32 &&
        meta.tools.every(
          (t) => typeof t === 'string' && /^[A-Za-z0-9][A-Za-z0-9._+-]{0,62}$/.test(t),
        ),
      "Invalid tool name",
    )
  for (const id of meta.requires || []) check(idPattern.test(id), "Invalid dependency")
  for (const perm of meta.permissions || [])
    check(
      ['read', 'write', 'manage'].includes(perm) ||
        (typeof perm === 'string' &&
          /^[a-z][a-z0-9-]*(?:[.][a-z][a-z0-9-]*){1,4}[.](read|write|run)$/.test(perm)),
      "Unknown permission",
    )
  if (meta.description !== undefined) check(typeof meta.description === 'string', "Invalid extension description")
  if (meta.title !== undefined) check(typeof meta.title === 'string', "Invalid title")
  check(!Object.hasOwn(meta, 'layout'), 'Declare the shell.root contribution instead of layout')
  check(!Object.hasOwn(meta, 'manifest'), 'Declare plugin metadata in package.json studio')
  if (meta.viewScript !== undefined)
    check(meta.view && typeof meta.viewScript === 'string', "Missing interactive view")
  for (const field of ['view', 'host', 'viewScript', 'viewBundle'])
    if (meta[field] !== undefined)
      check(
        typeof meta[field] === 'string' && /^[a-zA-Z0-9_-]+[.][a-z]+$/.test(meta[field]),
        "Invalid entry name",
      )
  if (meta.commands !== undefined) {
    check(Array.isArray(meta.commands) && meta.host, "Command requires a host")
    const ids = new Set()
    for (const c of meta.commands) {
      check(
        typeof c?.id === 'string' &&
          idPattern.test(c.id) &&
          !ids.has(c.id) &&
          typeof c.title === 'string',
        "Invalid or duplicate command",
      )
      ids.add(c.id)
    }
  }
  if (type === 'plugin') {
    check(meta.adapter === undefined || ['dom','react'].includes(meta.adapter), 'Invalid view adapter')
    validateBindings(meta)
    validateContributions(meta)
    validateDescriptors(meta)
    validateResources(meta)
    for (const service of meta.provides || []) {
      check(
        idPattern.test(service.id) &&
          idPattern.test(service.command) &&
          (meta.host || meta.runtime === 'server' || ['server', 'view'].includes(service.runtime)),
        "Invalid service declaration",
      )
      // A service-only host must not need a second, unguarded commands entry.
    }
    for (const service of meta.consumes || [])
      check(validConsumption(service), "Invalid service reference")
  }
  return meta
}
