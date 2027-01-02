import fs from 'node:fs'
import { join, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { check, idPattern, valid } from '../contracts/index.mjs'
import { atomic, hash, json, userStudioHome, exists } from './files.mjs'
import { digest } from './extension-store.mjs'

const records = new WeakMap()
export const hostSignature = (catalog) =>
  JSON.stringify(
    Object.values(catalog)
      .map((m) => records.get(m)?.hash)
      .filter(Boolean),
  )
export const hostRoot = () => join(dirname(userStudioHome()), '.studio-trust', 'hosts')
export const profilePath = () => join(hostRoot(), 'active.json')
export function profile() {
  const list = json(profilePath(), [])
  check(Array.isArray(list), 'Invalid host profile')
  return list
}
export const hostRecord = (meta) => records.get(meta)
export function pinnedModule(meta) {
  const row = records.get(meta)
  check(row && digest(row.path) === row.hash, 'Host build changed. Repair the approved package.')
  return import(pathToFileURL(join(row.path, meta.server.entry)).href)
}
export function orderProviders(catalog) {
  const ordered = [],
    stack = new Set(),
    seen = new Set()
  function visit(meta) {
    if (seen.has(meta.id)) return
    check(!stack.has(meta.id), 'Circular startup dependency: ' + meta.id)
    stack.add(meta.id)
    for (const dependency of meta.server?.after ?? []) {
      check(Object.hasOwn(catalog, dependency), 'Missing startup dependency: ' + dependency)
      visit(catalog[dependency])
    }
    for (const dep of meta.server?.needs ?? []) {
      const owners = Object.values(catalog).filter((x) =>
        x.provides?.some((s) => s.implements === dep.contract && (s.version ?? 1) === dep.version),
      )
      check(owners.length === 1, 'Missing or ambiguous startup contract ' + dep.contract)
      visit(owners[0])
    }
    seen.add(meta.id)
    stack.delete(meta.id)
    ordered.push(meta)
  }
  for (const m of Object.values(catalog).sort(
    (a, b) => Number(!!b.server?.verifier) - Number(!!a.server?.verifier),
  ))
    visit(m)
  return ordered
}
export function withHosts(original, list = profile()) {
  if (!list.length) return original
  const result = { ...original },
    removed = new Set()
  for (const rec of list) {
    check(idPattern.test(rec.id) && /^[a-f0-9]{64}$/.test(rec.hash), 'Invalid host approval')
    const path = join(hostRoot(), rec.hash)
    check(exists(path) && fs.realpathSync(path) === path, 'Required host package unavailable: ' + rec.id)
    const meta = json(join(path, 'manifest.json'))
    check(
      meta?.id === rec.id && meta.runtime === 'host' && hash(JSON.stringify(meta)) === rec.manifest,
      'Invalid host manifest',
    )
    check(
      !Object.hasOwn(original, meta.id) && !Object.hasOwn(result, meta.id),
      'Conflicting host ' + meta.id,
    )
    const replacement = meta.server.replaces
    if (replacement) {
      const prior = Object.hasOwn(original, replacement) && original[replacement]
      check(
        (prior || !Object.keys(original).length) && !removed.has(replacement),
        'Unknown or duplicate replacement ' + replacement,
      )
      check(!prior?.server?.verifier || meta.server.verifier, 'Replacement verifier required')
      check(
        !prior?.server?.filesystem || meta.server.filesystem === prior?.server.filesystem,
        'Replacement filesystem required',
      )
      check(!prior?.server?.filters || meta.server.filters, 'Replacement filters required')
      removed.add(replacement)
      delete result[replacement]
    }
    records.set(meta, { ...rec, path })
    result[meta.id] = meta
  }
  check(
    Object.values(result).filter((m) => m.server?.verifier).length <= 1,
    'Multiple identity verifiers',
  )
  check(
    Object.values(result).filter((m) => m.server?.filesystem === 'file').length <= 1,
    'Multiple primary filesystems',
  )
  orderProviders(result)
  return result
}
export function saveProfile(rows, previous) {
  check(JSON.stringify(profile()) === JSON.stringify(previous), 'Host selection changed during approval')
  atomic(profilePath(), rows)
}
