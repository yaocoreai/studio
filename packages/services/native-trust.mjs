import fs from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { check } from '../contracts/index.mjs'
import { atomic, exists, hash, userStudioHome } from './files.mjs'

// Keep decisions outside workspaces and bind them to the actual executable bytes.
export function nativeTrust({ resolve, stop, available, home = userStudioHome() }) {
  const folder = join(dirname(home), '.studio-trust')
  const pending = new Map()
  let revision = 0
  const denied = 'NATIVE_AUTHORIZATION_REQUIRED'

  function inspect(id) {
    check(available, denied)
    const { version, source, identity, code, permissions, installed } = resolve(id)
    const digest = hash(code)
    const key = hash(JSON.stringify(['native', source, identity, id, version, permissions, digest]))
    const file = join(folder, 'native-' + key)
    if (exists(folder))
      check(fs.lstatSync(folder).isDirectory() && fs.realpathSync(folder) === folder, denied)
    let trusted = installed === true
    let blocked = false
    if (exists(file)) {
      const info = fs.lstatSync(file)
      check(info.isFile() && info.nlink === 1 && info.size < 256, denied)
      const value = fs.readFileSync(file, 'utf8')
      check(value === key || value === 'revoked', denied)
      trusted = value === key
      blocked = !trusted
    }
    return { file, key, details: { id, version, digest, source, binding: key, trusted, blocked } }
  }
  function cancel(id) {
    pending.get(id)?.finish(false)
  }
  function request(id, signal) {
    const { key, details } = inspect(id)
    if (details.trusted) return true
    check(!details.blocked && !signal?.aborted, denied)
    const prior = pending.get(id)
    if (prior?.key === key) return prior.promise
    cancel(id)
    const { promise, resolve: settle } = Promise.withResolvers()
    const abort = () => finish(false)
    const timer = setTimeout(abort, 120000).unref()
    function finish(allowed) {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      pending.delete(id)
      revision++
      settle(allowed)
    }
    revision++
    pending.set(id, { key, details: { ...details, ticket: randomUUID() }, promise, finish })
    signal?.addEventListener('abort', abort, { once: true })
    return promise
  }
  function manage({ action, id, ticket, digest, binding }, reviewer) {
    check(available, denied)
    if (action === 'pending') {
      const item = pending.values().next().value
      return item?.details ?? null
    }
    check(typeof id === 'string' && reviewer !== id, denied)
    const item = pending.get(id)
    if (action === 'decline') {
      check(item && item.details.ticket === ticket, denied)
      cancel(id)
      return true
    }
    const current = inspect(id)
    if (action === 'inspect') return current.details
    check(current.details.digest === digest && binding === current.key, denied)
    if (action === 'revoke') {
      atomic(current.file, 'revoked')
      cancel(id)
      stop(id)
    } else if (action === 'restore') {
      check(!item, denied)
      atomic(current.file, current.key)
    } else {
      check(action === 'approve' && item && item.details.ticket === ticket &&
        item.key === current.key && !current.details.blocked, denied)
      atomic(current.file, current.key)
      item.finish(true)
    }
    return inspect(id).details
  }
  return {
    get revision() { return revision },
    request, manage, cancel,
    trusted(id, code) {
      try {
        const { details } = inspect(id)
        return details.trusted && details.digest === hash(code)
      } catch {
        return false
      }
    },
    close() {
      for (const id of pending.keys()) cancel(id)
    },
  }
}
