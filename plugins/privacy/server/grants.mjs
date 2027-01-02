import { transferPart } from './transfer.mjs'
import {objectBase} from './object-store.mjs'
import { bearerBase, sendBearer } from './bearer.mjs'
import { randomUUID, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { check } from '@studio/sdk/server'

export const pluginTable =
  'CREATE TABLE IF NOT EXISTS plugin_private (owner TEXT, name TEXT, value BLOB NOT NULL, revision TEXT NOT NULL, PRIMARY KEY(owner,name))'
const denied = 'PERMISSION_DENIED'
const invalid = 'INVALID_INPUT'
const operations = {
  encrypt: 'encrypt.run',
  decrypt: 'decrypt.run',
  'secret-set': 'secrets.write',
  'secret-remove': 'secrets.write',
  'secret-has': 'secrets.read',
}
const limit = 1024 * 1024

export function crypt(db, owner, command, data) {
  const encrypt = command === 'encrypt'
  const input = Buffer.from(data, 'base64')
  check(input.toString('base64') === data && input.length <= limit + (encrypt ? 0 : 28), invalid)
  if (encrypt) {
    db.exec(pluginTable)
    db.prepare("INSERT OR IGNORE INTO plugin_private VALUES(?, '', ?, '')").run(
      owner,
      randomBytes(32),
    )
  }
  const key = db
    .prepare("SELECT value FROM plugin_private WHERE owner=? AND name=''")
    .pluck()
    .get(owner)
  check(key?.length === 32, denied)
  try {
    const nonce = encrypt ? randomBytes(12) : input.subarray(0, 12)
    const aad = Buffer.from('Studio/plugin/v1/' + owner)
    if (encrypt) {
      const cipher = createCipheriv('aes-256-gcm', key, nonce)
      cipher.setAAD(aad)
      return Buffer.concat([
        nonce,
        cipher.update(input),
        cipher.final(),
        cipher.getAuthTag(),
      ]).toString('base64')
    }
    check(input.length >= 28, invalid)
    const cipher = createDecipheriv('aes-256-gcm', key, nonce)
    cipher.setAAD(aad)
    cipher.setAuthTag(input.subarray(-16))
    return Buffer.concat([cipher.update(input.subarray(12, -16)), cipher.final()]).toString(
      'base64',
    )
  } finally {
    key.fill(0)
  }
}

function secrets(db, owner, command, { key, value, revision }) {
  check(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(key), invalid)
  if (
    command === 'secret-has' &&
    !db.prepare("SELECT 1 FROM sqlite_master WHERE name='plugin_private'").get()
  )
    return { exists: false, revision: '' }
  if (command !== 'secret-has') db.exec(pluginTable)
  return db.transaction(() => {
    const old = db
      .prepare('SELECT revision FROM plugin_private WHERE owner=? AND name=?')
      .get(owner, key)
    if (command === 'secret-has') return { exists: !!old, revision: old?.revision ?? '' }
    check((old?.revision ?? '') === revision, 'VERSION_CONFLICT')
    if (command === 'secret-remove') {
      check(old, 'VERSION_CONFLICT')
      db.prepare('DELETE FROM plugin_private WHERE owner=? AND name=?').run(owner, key)
      return true
    }
    const bytes = Buffer.from(value)
    check(bytes.length <= 65536, invalid)
    const usage = db
      .prepare(
        "SELECT COUNT(*) AS count, TOTAL(length(value)) AS size FROM plugin_private WHERE owner=? AND name<>'' AND name<>?",
      )
      .get(owner, key)
    check(usage.count < 1024 && usage.size + bytes.length <= 64 * limit, invalid)
    const next = randomUUID()
    db.prepare('INSERT OR REPLACE INTO plugin_private VALUES(?,?,?,?)').run(owner, key, bytes, next)
    return next
  })()
}

export function pluginAccess({ now, unlocked, session, readonly }) {
  const bearer = new WeakMap()
  const pending = new Map(),
    grants = new Map(),
    log = []
  function audit({ id, scope }, event) {
    log.unshift({ id, scope, event, time: now() })
    log.length = Math.min(log.length, 100)
  }
  function prune(active) {
    for (const map of [pending, grants])
      for (const [key, item] of map)
        if (
          item.until <= now() ||
          (active && !active.some((p) => p.id === item.id && p.generation === item.generation))
        )
          map.delete(key)
  }
  function clear() {
    grants.clear()
    pending.clear()
  }
  function invoke(command, args, caller) {
    check(!readonly, 'READ_ONLY')
    prune()
    const { id, namespace, generation } = caller
    check(caller.permissions.includes('privacy.authorize.run'), denied)
    if (command === 'read-bearer' || command === 'download-bearer') {
      const method = command === 'read-bearer' ? 'GET' : 'GET_BINARY'
      command = 'request-bearer'
      args = {base: args.base, address: args.address, method, body: ''}
    }
    const transfer=command==='prepare-transfer'||command==='request-transfer'
    if (transfer || command === 'prepare-bearer' || command === 'request-bearer') {
      const scope = transfer?'transfer':'bearer'
      check(caller.permissions.includes('privacy.bearer.run') && caller.permissions.includes('write') &&
        ['prepare-'+scope,'request-'+scope,'approve-grant'].every(name=>caller.consumes.includes('privacy.'+name)),denied)
      const base = bearerBase(args.base)
      const key = JSON.stringify([namespace,generation,scope,base])
      if(command==='prepare-'+scope){
        check(pending.size<128 && ![...pending.values()].some(p=>p.namespace===namespace),denied)
        const ticket=randomUUID()
        pending.set(ticket,{id,namespace,generation,scope,key,source:caller.source,mode:'timed',
          minutes:15,title:base,until:now()+120000})
        return ticket
      }
      const grant=grants.get(key)
      const validate=()=>{
        unlocked()
        check(grant && grants.get(key)===grant && grant.until>now() && bearer.has(grant),denied)
      }
      validate()
      if (!transfer && args.method === 'POST_FILE_PART') {
        check(typeof bearer.get(grant) === 'string' && args.address.startsWith(base) &&
          args.address.length <= 8192 && Buffer.byteLength(args.body) <= 262144, invalid)
        const { fields, filename, offset, chunk } = JSON.parse(args.body)
        check(typeof chunk === 'string' && offset + Buffer.byteLength(chunk, 'base64') <= 8388608, invalid)
        const target = JSON.stringify([args.address, fields, filename])
        const file = transferPart(grant, target, args.body)
        if (!file) return {status:202, text:'{}'}
        args = {...args, method:'POST_FILE', body:JSON.stringify({fields, filename, base64:file.data.toString('base64')})}
      }
      audit(grant,'used')
      return sendBearer(base,bearer.get(grant),args,validate)
    }
    const operation = Object.hasOwn(operations, command)
    const scope = operation ? command : args.scope
    const key = JSON.stringify([namespace, generation, scope])
    if (operation || command === 'prepare-grant') {
      check(
        caller.consumes.includes('privacy.prepare-grant') &&
          caller.consumes.includes('privacy.approve-grant'),
        denied,
      )
      if (Object.hasOwn(operations, scope))
        check(
          caller.permissions.includes('privacy.' + operations[scope]) &&
            caller.consumes.includes('privacy.' + scope),
          denied,
        )
    }
    if (command === 'prepare-grant') {
      const { mode, minutes } = args
      const builtin = Object.hasOwn(operations, scope)
      check(scope !== 'bearer' && scope !== 'transfer', denied)
      const custom = caller.authorizations.find((a) => a.id === scope)
      check(builtin || (custom && caller.consumes.includes('privacy.consume-grant')), denied)
      check(
        ['once', 'session', 'timed'].includes(mode) &&
          (mode === 'timed'
            ? Number.isInteger(minutes) && minutes >= 1 && minutes <= 60
            : minutes === 0),
        invalid,
      )
      check(
        pending.size < 128 && ![...pending.values()].some((p) => p.namespace === namespace),
        denied,
      )
      const ticket = randomUUID()
      pending.set(ticket, {
        id,
        namespace,
        source: caller.source,
        generation,
        scope,
        key,
        mode,
        minutes,
        title: builtin ? '' : custom.title,
        until: now() + 120000,
      })
      return ticket
    }
    const grant = grants.get(key)
    if (command === 'revoke-grant') {
      for (const [ticket, item] of pending) if (item.key === key) pending.delete(ticket)
      if (grant) audit(grant, 'revoked')
      return grants.delete(key)
    }
    if (!grant) {
      if (command === 'grant-status') return false
      throw Error(denied)
    }
    const { db } = unlocked()
    if (command === 'grant-status') return true
    check(operation || (command === 'consume-grant' && !Object.hasOwn(operations, scope)), denied)
    if (grant.mode === 'once') grants.delete(key)
    audit(grant, 'used')
    if (!operation) return true
    if (command.startsWith('secret-')) return secrets(db, namespace, command, args)
    return crypt(db, namespace, command, args.data)
  }
  // Only the provider's authenticated view can decide a request.
  function manage({ action, token, ticket, confirmed, handle, credential }) {
    prune()
    if (action === 'grantPreview' || action === 'grantDecision') {
      const item = pending.get(ticket)
      check(item, denied)
      const { id, title, scope, mode, minutes, source } = item
      if (action === 'grantPreview') return { id, title, scope, mode, minutes, source }
      pending.delete(ticket)
      if (confirmed !== true) {
        audit(item, 'denied')
        return false
      }
      session(token)
      if(item.scope==='transfer') bearer.set(item,{transfer:true})
      if(item.scope==='bearer'){
        check(typeof credential==='string' && /^[a-zA-Z0-9._~+/-]{12,4096}=*$/.test(credential),invalid)
        if(objectBase.test(item.title)){
          check(/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(credential),invalid)
          bearer.set(item,{credential})
        }else {
          check(!/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(credential),invalid)
          bearer.set(item,credential)
        }
      }
      item.until = mode === 'session' ? Infinity : now() + (minutes || 2) * 60000
      item.handle = randomUUID()
      grants.set(item.key, item)
      audit(item, 'approved')
      return true
    }
    const { db } = session(token)
    if (action === 'grantRevoke') {
      const item = [...grants.values()].find((g) => g.handle === handle)
      if (!item) return false
      for (const [ticket, request] of pending) if (request.key === item.key) pending.delete(ticket)
      audit(item, 'revoked')
      return grants.delete(item.key)
    }
    if (action === 'grantClear') {
      for (const item of grants.values()) audit(item, 'revoked')
      clear()
      return true
    }
    check(action === 'grantList', invalid)
    const usage = db.prepare("SELECT 1 FROM sqlite_master WHERE name='plugin_private'").get()
      ? db
          .prepare(
            "SELECT owner, TOTAL(length(value)) AS bytes FROM plugin_private WHERE name<>'' GROUP BY owner",
          )
          .all()
      : []
    return {
      log,
      usage,
      grants: [...grants.values()].map(
        ({ id, scope, mode, until, title, minutes, source, handle }) => ({
          id,
          title,
          minutes,
          source,
          handle,
          scope,
          mode,
          until,
        }),
      ),
    }
  }
  return { invoke, manage, reconcile: prune, clear }
}
