import fs from 'node:fs'
import { dirname, join } from 'node:path'
import { check } from '../contracts/index.mjs'
import { atomic, hash, json, userStudioHome, inside } from './files.mjs'

// A grant belongs to a physical directory. A nearer refusal overrides a tree grant.
export function developmentTrust(root, home = userStudioHome()) {
  const cache = new Map()
  const file = (path) => join(home, 'development', hash(path) + '.json')
  function identity(path) {
    const s = fs.lstatSync(path, { bigint: true })
    check(s.isDirectory() && fs.realpathSync(path) === path, 'INVALID_LOCATION')
    return hash([path, s.dev, s.ino, s.birthtimeNs].join(':'))
  }
  function read(path) {
    const name = file(path)
    const stat = fs.lstatSync(name, { bigint: true, throwIfNoEntry: false })
    if (!stat) return
    check(stat.isFile() && stat.nlink === 1n && fs.realpathSync(name) === name, 'INVALID_LOCATION')
    const key = String(stat.ino) + '/' + stat.ctimeNs
    if (cache.get(path)?.key !== key) cache.set(path, { key, value: json(name) })
    const value = cache.get(path).value
    if (value.identity === identity(path)) return value
  }
  function current() {
    try {
      for (let path = root; path && dirname(path) !== path; path = dirname(path)) {
        const record = read(path)
        if (record && (path === root || record.tree)) return { ...record, path }
      }
    } catch {
      /* Fail closed on invalid grants. */
    }
    return { mode: 'ask', path: root }
  }
  function set(scope, mode) {
    check(
      ['folder', 'parent'].includes(scope) && ['ask', 'develop'].includes(mode),
      'INVALID_INPUT',
    )
    const path = scope === 'parent' ? dirname(root) : root
    check(
      dirname(path) !== path && (scope !== 'parent' || path !== dirname(home)),
      'INVALID_LOCATION',
    )
    identity(root)
    atomic(file(path), { mode, tree: scope === 'parent', identity: identity(path) })
    return current()
  }
  function allowsSource(source) {
    try {
      if (current().mode !== 'develop' || !inside(root, source)) return false
      if (fs.realpathSync(source) !== source || !fs.lstatSync(source).isDirectory()) return false
      for (let path = source; path !== root; path = dirname(path)) {
        if (dirname(path) === path || read(path)?.mode === 'ask') return false
      }
      return true
    } catch {
      return false
    }
  }
  return { current, set, allowsSource }
}

export function ordinaryBuild(plan) {
  return (
    !!plan &&
    !['server','host'].includes(plan.runtime) &&
    !plan.host && !plan.server &&
    !plan.rootView &&
    !plan.contributes?.slots?.some(row => row.slot === 'shell.root' && row.render) &&
    !plan.consumes?.length &&
    !plan.consumesSettings?.length &&
    !plan.tools?.length &&
    (plan.permissions ?? []).every((p) => ['read', 'write'].includes(p)) &&
    (plan.services ?? []).every((p) =>
      ['list', 'read', 'save', 'watch', 'pack', 'unpack'].includes(p),
    )
  )
}
