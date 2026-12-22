import { dirname } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { eligible, fieldReferences } from './fields.mjs'

// Count live references, never historical values left by edits or cancelled imports.
export async function statistics(files, authorize, objectIds, index = new Map(), changes) {
  const db = authorize().db
  const known = db.prepare('SELECT 1 FROM secrets WHERE id=? AND kind=?')
  // The index lives only in the authorized session. Never trust reported deletions.
  const changed =
    Array.isArray(changes) &&
    changes.length <= 2048 &&
    changes.every(
      (path) =>
        typeof path === 'string' &&
        path &&
        path.split('/').every((part) => part && part !== '..' && part !== '.'),
    )
      ? new Set(changes)
      : null
  if (!changed) index.clear()
  const dirs = changed
    ? [...new Set([...changed].map((p) => (dirname(p) === '.' ? '' : dirname(p))))]
    : ['']
  if (changed) for (const path of changed) index.delete(path)
  let partial = false
  let remainingBytes = 128 * 1024 * 1024
  let visited = 0
  const encrypted = new Set()
  for (const id of objectIds()) {
    if (id === null) partial = true
    else encrypted.add(id)
  }
  for (const dir of dirs) {
    let rows
    try {
      if (dir && (dir.split('/').some((n) => files.indexExcluded(n, true)) || files.locate(dir).managed))
        continue
      rows = files.list(dir, files.indexExcluded)
    } catch {
      if (changed) return statistics(files, authorize, objectIds, index)
      partial = true
      continue
    }
    for (const row of rows) {
      if (changed && !changed.has(row.path)) continue
      if (++visited % 64 === 0) {
        await setImmediate()
        authorize()
      }
      if (row.blocked) continue
      try {
        if (row.guarded) {
          const { id, preview } = files.publicView(row.path)
          if (preview && encrypted.has(id)) index.set(row.path, [])
          continue
        }
        if (row.dir) {
          if (changed) continue
          if (files.locate(row.path).managed) continue
          if (dirs.length >= 1000) partial = true
          else dirs.push(row.path)
          continue
        }
        if (!eligible(row.path)) continue
        if (remainingBytes <= 0) {
          partial = true
          continue
        }
        const { text } = files.read(row.path)
        remainingBytes -= Buffer.byteLength(text)
        const found = new Set()
        for (const [, kind, id] of fieldReferences(text)) {
          if (!known.get(id, kind)) continue
          found.add(id)
        }
        if (found.size) index.set(row.path, found)
      } catch {
        partial = true
      }
    }
  }
  authorize()
  const parameters = new Set()
  for (const ids of index.values()) for (const id of ids) parameters.add(id)
  return { encrypted: encrypted.size, masked: index.size, parameters: parameters.size, partial }
}
