import fs from 'node:fs'
import { join } from 'node:path'
import { atomic, hash, userStudioHome } from './files.mjs'
import { check } from '../contracts/index.mjs'

const approvals = new WeakMap()
export function grantServer(source) {
  approvals.set(source, source.row.hash)
}
export function approvedServer(source) {
  return approvals.has(source) && approvals.get(source) === source.row.hash
}

// A denial can narrow an existing grant. Removing it never creates a grant.
export function workerConsent(row, root, home = userStudioHome()) {
  const { id, version, permissions, runtime } = row.meta
  const binding = hash(
    JSON.stringify([
      runtime,
      id,
      version,
      row.packageName,
      row.source,
      row.distribution,
      row.global,
      root,
      permissions,
      row.hash,
    ]),
  )
  const file = join(home, 'trust', 'blocked-workers', binding)
  function allowed() {
    try {
      fs.lstatSync(file)
      return false
    } catch (error) {
      return error.code === 'ENOENT'
    }
  }
  return {
    binding,
    allowed,
    inspect: () => ({
      id,
      version,
      source: row.packageName ?? row.source,
      binding,
      digest: row.hash,
      trusted: allowed(),
    }),
    change(action, expected) {
      check(expected === binding, 'PERMISSION_DENIED')
      if (action === 'revoke') atomic(file, 'blocked')
      else {
        check(action === 'restore' && !allowed(), 'PERMISSION_DENIED')
        const stat = fs.lstatSync(file)
        check(
          stat.isFile() &&
            stat.nlink === 1 &&
            stat.size === 7 &&
            fs.realpathSync(file) === file &&
            fs.readFileSync(file, 'utf8') === 'blocked',
          'PERMISSION_DENIED',
        )
        fs.unlinkSync(file)
      }
    },
  }
}
