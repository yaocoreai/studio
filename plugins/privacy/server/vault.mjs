import { modelKeyRevisions, saveModelKeys, modelKey, testModel } from './model-keys.mjs'
import { pluginAccess, pluginTable } from './grants.mjs'
import { readFilters } from './read-filters.mjs'
import { fileEnvelope, prefixSize } from './envelope.mjs'
import {
  fieldStore,
  validateRules,
  rangeGuard,
  presetRules,
  localMatches,
  eligible,
  hasFields,
  modelText,
} from './fields.mjs'
import { statistics } from './statistics.mjs'

import { isDeepStrictEqual } from 'node:util'
import {
  localReview,
  modelEndpoint,
  detectSensitive,
  modelSettings,
  reviewTarget,
} from './local-review.mjs'
// Studio v2 file credentials. Private state belongs to this server instance, never to the UI snapshot.
import { basename, dirname, join } from 'node:path'
import { createRequire } from 'node:module'
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  createHash,
  hkdfSync,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto'
import { check, keychain, privateStorage, inside, hash, userStudioHome } from '@studio/sdk/server'

const randomId = () => randomBytes(16).toString('base64url')
const derive = (material, id, purpose) =>
  Buffer.from(hkdfSync('sha256', material, id, 'Studio/V2/' + purpose, 32))
const mac = (key, value) => createHmac('sha256', key).update(value).digest('base64url')
const failed = "Incorrect credentials or damaged vault"
function decode(value, length) {
  check(typeof value === 'string' && value.length <= 128, failed)
  const buf = Buffer.from(value, 'base64url')
  check(buf.length === length && buf.toString('base64url') === value, failed)
  return buf
}
function stretch(password, salt) {
  check(typeof password === 'string' && password.length > 0, "Enter the master password")
  return scryptSync(password, decode(salt, 16), 32, { N: 65536, r: 8, p: 1, maxmem: 100663296 })
}
function seal(key, plain, nonce, aad) {
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  if (aad) cipher.setAAD(Buffer.from(aad))
  return Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()])
}
function open(key, data, nonce, aad) {
  const cipher = createDecipheriv('aes-256-gcm', key, nonce)
  if (aad) cipher.setAAD(Buffer.from(aad))
  cipher.setAuthTag(data.subarray(-16))
  return Buffer.concat([cipher.update(data.subarray(0, -16)), cipher.final()])
}
function envelope(key, aad, value) {
  try {
    if (typeof value === 'string') {
      const bytes = decode(value, 60)
      return open(key, bytes.subarray(12), bytes.subarray(0, 12), aad)
    }
    const iv = randomBytes(12)
    return Buffer.concat([iv, seal(key, value, iv, aad)]).toString('base64url')
  } finally {
    key.fill(0)
  }
}
function masterKey(a, b, id) {
  const combined = Buffer.concat([a, b])
  try {
    return derive(combined, id, 'master')
  } finally {
    combined.fill(0)
    a.fill(0)
  }
}
function sign(data, master) {
  const { tag, ...rest } = data
  return mac(master, 'metadata/' + JSON.stringify(rest))
}
const newFactor = (kind) => ({ kind, id: randomId(), key: randomBytes(32).toString('base64url') })
function credentials(password, factor, recovery, data, registration) {
  const creating = !data
  if (creating) {
    check(
      ['home', 'file', 'keychain'].includes(factor?.kind) &&
        recovery?.kind === 'recovery' &&
        factor.id !== recovery.id &&
        factor.key !== recovery.key,
      "Use two separate keys",
    )
    data = { version: 2, id: randomId(), kdf: 'scrypt-65536-8-1', salt: randomId(), slots: [] }
  }
  check(data.version === 2 && data.kdf === 'scrypt-65536-8-1' && Array.isArray(data.slots), failed)
  decode(data.id, 16)
  const a = creating
    ? randomBytes(32)
    : envelope(stretch(password, data.salt), data.id, data.password)
  let b, master
  try {
    if (creating) {
      data.password = envelope(stretch(password, data.salt), data.id, a)
      b = randomBytes(32)
      master = masterKey(a, b, data.id)
    } else {
      const method = data.slots.find((slot) => slot.id === factor?.id && slot.kind === factor.kind)
      check(method && ['file', 'recovery', 'home', 'keychain'].includes(method.kind), failed)
      const bytes = decode(factor.key, 32)
      try {
        b = envelope(
          derive(bytes, data.id, 'factor/' + method.id),
          data.id + '/' + method.id,
          method.box,
        )
      } finally {
        bytes.fill(0)
      }
      master = masterKey(a, b, data.id)
      check(timingSafeEqual(decode(data.tag, 32), decode(sign(data, master), 32)), failed)
    }
    if (creating || registration) {
      check(data.slots.length < 64, "Device limit reached")
      for (const { kind, id, key } of creating ? [recovery, factor] : [registration]) {
        decode(id, 16)
        const bytes = decode(key, 32)
        try {
          check(new Set(bytes).size >= 8, "Use a random key")
          const box = envelope(derive(bytes, data.id, 'factor/' + id), data.id + '/' + id, b)
          data.slots.push({ id, kind, label: '', fingerprint: mac(master, bytes), box })
        } finally {
          bytes.fill(0)
        }
      }
      data.tag = sign(data, master)
    }
    return { data, master }
  } catch (e) {
    master?.fill(0)
    throw e
  } finally {
    a.fill(0)
    b?.fill(0)
  }
}
function connect(storage, file, state, create) {
  let Database
  try {
    Database = createRequire(import.meta.url)('better-sqlite3-multiple-ciphers')
  } catch {
    throw Error("Missing SQLCipher driver")
  }
  const key = derive(state.master, state.data.id, 'sqlcipher')
  let db
  try {
    const info = storage.stat(file)
    check(
      info.isFile() &&
        info.nlink === 1 &&
        storage.canonical(file) === file &&
        (create || info.size > 0),
      failed,
    )
    db = new Database(file, { fileMustExist: true })
    db.pragma("cipher='sqlcipher'")
    db.pragma('legacy=4')
    check(
      db.pragma('cipher', { simple: true }) === 'sqlcipher' && db.key(key) === 0,
      "Encryption driver unavailable",
    )
    db.pragma('trusted_schema=OFF')
    db.pragma('temp_store=MEMORY')
    if (create) {
      db.exec(
        'PRAGMA user_version=2; CREATE TABLE meta(salt BLOB NOT NULL); CREATE TABLE secrets(id TEXT PRIMARY KEY,kind TEXT NOT NULL,value TEXT NOT NULL,fingerprint BLOB UNIQUE);CREATE TABLE released(document BLOB PRIMARY KEY,revision BLOB NOT NULL)',
      )
      db.prepare('INSERT INTO meta VALUES (?)').run(randomBytes(32))
    }
    check(
      db.pragma('user_version', { simple: true }) === 2 &&
        db.prepare('SELECT salt FROM meta').get()?.salt?.length === 32,
      failed,
    )
    return db
  } catch (e) {
    db?.close()
    throw e
  } finally {
    key.fill(0)
  }
}
const digest = (code) => createHash('sha256').update(code).digest('hex')
function stepFor(seed, code, last) {
  if (!/^\d{6}$/.test(code)) return
  const now = Math.floor(Date.now() / 30000)
  for (const tick of [now, now - 1, now + 1]) {
    const counter = Buffer.alloc(8)
    counter.writeBigUInt64BE(BigInt(tick))
    const bytes = createHmac('sha1', seed).update(counter).digest()
    const value = (bytes.readUInt32BE(bytes[19] & 15) & 0x7fffffff) % 1000000
    if (
      tick > last &&
      timingSafeEqual(Buffer.from(String(value).padStart(6, '0')), Buffer.from(code))
    )
      return tick
  }
}
function verifyCode(db, code, onCodeRequired) {
  if (
    !db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='studio_factor'").get()
  )
    return
  if (code === undefined) onCodeRequired?.()
  db.transaction(() => {
    const { seed, last, recovery } = db.prepare('SELECT * FROM studio_factor WHERE id=1').get()
    const tick = stepFor(seed, code, last)
    if (tick !== undefined) db.prepare('UPDATE studio_factor SET last=? WHERE id=1').run(tick)
    else {
      const hashes = JSON.parse(recovery),
        index = hashes.indexOf(digest(String(code).toLowerCase()))
      check(index >= 0, "Valid authentication or recovery code required")
      hashes.splice(index, 1)
      db.prepare('UPDATE studio_factor SET recovery=? WHERE id=1').run(JSON.stringify(hashes))
    }
  }).immediate()
}
const chunk = 1024 * 1024
function nonce(i) {
  const iv = Buffer.alloc(12)
  iv.writeUInt32BE(i, 8)
  return iv
}
function safeName(name) {
  check(
    typeof name === 'string' &&
      name &&
      name.length <= 255 &&
      !/[\\/\0-\x1f]/.test(name) &&
      !['.', '..'].includes(name),
    "Invalid filename",
  )
}
export function vault({ root, readonly, keyBase, now = Date.now, onCodeRequired }) {
  function localKey(id, slot, method, kind = 'home') {
    decode(id, 16)
    decode(slot, 16)
    const folder = join(userHome, 'keys')
    check(!inside(root, folder), "Store keys outside the project")
    for (const dir of [userHome, folder]) {
      if (method && !exists(dir)) storage.mkdir(dir)
      check(storage.canonical(dir) === dir && storage.stat(dir).isDirectory(), "Invalid key directory")
    }
    const path = join(
      folder,
      id + '-' + slot + (kind === 'recovery' ? '.recovery' : '') + '.studio-key',
    )
    if (method) storage.create(path, JSON.stringify({ ...method, version: 2, vault: id }))
    const stat = storage.stat(path)
    check(stat.isFile() && stat.size <= 8192 && !(stat.mode & 0o077), "Check local key permissions")
    const data = json(path)
    check(
      data?.version === 2 && data.vault === id && data.kind === kind && data.id === slot,
      failed,
    )
    return data
  }
  function registered(metadata) {
    for (const slot of metadata.slots.filter((m) => m.kind === 'home').reverse()) {
      try {
        return localKey(metadata.id, slot.id)
      } catch {}
    }
  }
  // One vault per OS user. Explorer selection only scopes the file statistics.
  const userHome = userStudioHome(keyBase)
  const privacy = join(userHome, 'privacy')
  const dir = join(privacy, 'vault')
  const meta = join(dir, 'vault.json')
  const file = join(dir, 'vault.sqlite')
  const objects = join(dir, 'objects')
  const storage = privateStorage([privacy, join(userHome, 'keys')], [userHome])
  const { exists, json, atomic } = storage
  let current, timer
  const present = () => [dir, file, objects].some(exists)
  const access = pluginAccess({ now, session, readonly, unlocked: () => session(current?.token) })
  function lock() {
    access.clear()
    clearTimeout(timer)
    current?.master.fill(0)
    current?.seed?.fill(0)
    current?.db.close()
    current = undefined
  }
  function renew(state) {
    state.expiresAt = state.idleMinutes ? now() + state.idleMinutes * 60000 : 0
    resetTimer()
    return {
      expiresAt: state.expiresAt,
      idleMinutes: state.idleMinutes,
      revision: ++state.revision,
    }
  }
  function resetTimer() {
    clearTimeout(timer)
    if (!current?.expiresAt) return
    const remaining = current.expiresAt - now()
    if (remaining <= 0) return lock()
    timer = setTimeout(resetTimer, Math.min(remaining, 2147483647))
    timer.unref()
  }
  function driver() {
    const DB = createRequire(import.meta.url)('better-sqlite3-multiple-ciphers')
    const test = new DB(':memory:')
    try {
      test.pragma("cipher='sqlcipher'")
      return test.pragma('cipher', { simple: true }) === 'sqlcipher'
    } finally {
      test.close()
    }
  }
  function load() {
    check(storage.canonical(dir) === dir && storage.stat(meta).size <= 65536, failed)
    return json(meta)
  }
  function checkFolder() {
    if (exists(objects))
      check(storage.stat(objects).isDirectory() && storage.canonical(objects) === objects, failed)
  }
  function session(token) {
    if (current?.expiresAt && now() >= current.expiresAt) lock()
    check(current && token === current.token, "Vault locked")
    try {
      const disk = load()
      check(
        disk.tag === current.data.tag &&
          sign(disk, current.master) === disk.tag &&
          storage.stat(file).ino === current.inode,
        failed,
      )
      checkFolder()
    } catch {
      lock()
      throw Error("Vault changed and was locked")
    }
    return current
  }
  function readObject(state, id, headerOnly = false, folder = objects, source) {
    check(/^[a-f0-9]{48}$/.test(id), failed)
    const path = source ?? join(folder, id + '.bin')
    const info = source ? { size: source.length } : storage.stat(path)
    const offset = source ? prefixSize : 0
    check(source ? Buffer.isBuffer(source) : info.isFile() && info.nlink === 1, failed)
    const key = derive(state.master, state.data.id, 'file/' + id)
    const reader = source ? null : storage.reader(path)
    try {
      const read = (size, index) => {
        const buf = Buffer.alloc(size + 16)
        const position = offset + (index ? 4112 + (index - 1) * (chunk + 16) : 0)
        check(
          (source
            ? source.copy(buf, 0, position, position + buf.length)
            : reader.read(buf, position)) === buf.length,
          failed,
        )
        return open(key, buf, nonce(index))
      }
      const { version, name, size } = JSON.parse(read(4096, 0).toString())
      safeName(name)
      check(
        version === 1 &&
          Number.isSafeInteger(size) &&
          size >= 0 &&
          info.size === offset + 4112 + size + 16 * Math.ceil(size / chunk),
        failed,
      )
      if (headerOnly) return { id, name, size }
      check(size <= 64 * chunk, "Original previews limited to 64 MB")
      const parts = []
      for (let i = 0; i < size; i += chunk)
        parts.push(read(Math.min(chunk, size - i), 1 + i / chunk))
      return Buffer.concat(parts)
    } finally {
      reader?.close()
      key.fill(0)
    }
  }
  function importObject(
    state,
    name,
    bytes,
    folder = objects,
    id = randomBytes(24).toString('hex'),
  ) {
    safeName(name)
    check(bytes.length <= 64 * chunk, "Imports limited to 64 MB")
    if (!exists(folder)) storage.mkdir(folder)

    const key = derive(state.master, state.data.id, 'file/' + id)
    const target = join(folder, id + '.bin'),
      temp = join(folder, '.' + id)
    try {
      const header = Buffer.alloc(4096, 32)
      header.write(JSON.stringify({ version: 1, name, size: bytes.length }))
      storage.create(temp, seal(key, header, nonce(0)))
      for (let i = 0; i < bytes.length; i += chunk)
        storage.append(temp, seal(key, bytes.subarray(i, i + chunk), nonce(i / chunk + 1)))
      storage.commit(temp, target)
      return { id }
    } finally {
      key.fill(0)
      if (exists(temp)) storage.remove(temp)
    }
  }
  // Write-only transformation. A normal file caller can never request a reveal.
  function protectOnWrite(path, text, option, context) {
    if (context?.reviewed) {
      const store = fieldStore(session(context.token).db)
      check(text === context.source, 'Selection changed')
      const result = store.protect(path, text, context.extra, context.selection, context.excluded)
      check(result.count, "No rules matched. Check the selection or add rules.")
      return context.accept(result)
    }
    if (!current) {
      check(
        !hasFields(text) && modelText(text, {}, path) === text && !load().customRules,
        "Unlock the vault first to prevent plaintext writes",
      )
      return text
    }
    const store = fieldStore(session(current.token).db)
    if (!store.settings()[option] && !hasFields(text)) return text
    return store.protect(path, text).text
  }
  const previewSettings = () => {
      if (!current && present()) check(!load().customRules, "Unlock the vault to load custom rules")
      return current ? fieldStore(session(current.token).db).settings() : {}
    }
  const filters = [
    ...readFilters(previewSettings),
    ...['beforeWrite', 'beforeImport'].map((kind) => ({
      slot: 'file.' + kind,
      match: (path) => eligible(path) && present(),
      createRangeGuard: path => rangeGuard(path,previewSettings),
      apply: (path, text, context) =>
        protectOnWrite(path, text, kind === 'beforeWrite' ? 'save' : 'import', context),
    })),
    {
      slot: 'file.beforeExport',
      chunkSafe: true,
      match: eligible,
      apply: (_, bytes) => {
        check(Buffer.isBuffer(bytes), "Only the saved version can be exported")
        return bytes
      },
    },
  ]
  function run(input) {
    const { action, token, password, factor, recovery, code } = input
    if (action === 'rulePresets') return { presetRules }
    if (action === 'modelSettings') {
      const db = token ? session(token).db : undefined
      const saved = db ? fieldStore(db).settings() : {}
      const options = modelSettings(saved)
      const provider = options.provider || input.provider || 'ollama'
      return {
        ...options,
        provider,
        aiEnabled: saved.aiEnabled === true,
        providerSaved: !!options.provider,
        ...(db && { keyRevisions: modelKeyRevisions(db) }),
        endpoint:
          options.endpoint ||
          (provider === 'ollama' ? 'http://127.0.0.1:11434' : 'http://127.0.0.1:1234'),
        target: modelEndpoint(provider, options.endpoint),
        visionTarget: modelEndpoint('ollama', options.visionEndpoint),
      }
    }
    if (action === 'redact' || action === 'scan') {
      const options = token ? fieldStore(session(token).db).settings() : {}
      if (!token && present() && load().customRules) throw Error("Unlock the vault to load custom rules")
      check(
        typeof input.content === 'string' && Buffer.byteLength(input.content) <= 512000,
        "Content too long",
      )
      const matches = localMatches(input.content, options, input.path)
      if (action === 'scan') return { matches }
      check(token && !input.vision, "Unlock the vault first")
      check(options.aiEnabled, "Enable AI redaction first")
      const target = reviewTarget(options, input)
      return detectSensitive({
        ...input,
        ...target,
        apiKey: modelKey(session(token).db, 'text', target),
        rules: options,
      }).then((result) => {
        if (token !== undefined) session(token)
        return {
          matches: [
            ...matches,
            ...result.matches.filter((m) => !matches.some((n) => n.text === m.text)),
          ],
        }
      })
    }
    if (action === 'status') {
      let ready = false
      try {
        ready = driver()
      } catch {}
      let local = false,
        device = false
      if (exists(dir))
        try {
          device = load().slots.some((m) => m.kind === 'keychain')
          local = !!registered(load())
        } catch {}
      return { exists: present(), ready, local, device, mac: process.platform === 'darwin' }
    }
    if (action === 'lock') {
      if (current && current.token === token) lock()
      return true
    }
    check(!readonly, "Vault unavailable in read-only mode")
    if (action === 'create' || action === 'unlock') {
      check(driver(), "SQLCipher driver unavailable")
      const create = action === 'create'
      check(!create || !present(), "Vault already exists. Cannot overwrite.")
      // First unlock may be part of a pending confirmation. Replacing a live session revokes it.
      if (current) lock()
      let state, db
      try {
        const metadata = create ? null : load()
        const automatic = create && input.local === true && !recovery
        const backup = automatic ? newFactor('recovery') : recovery
        if (create && input.local !== true && !input.device) check(factor?.kind === 'file', failed)
        let daily = factor
        if (input.device) {
          check(process.platform === 'darwin' && !input.local, "System keychain unavailable")
          daily = create
            ? { kind: 'keychain', id: randomId(), key: randomBytes(32).toString('base64url') }
            : keychain(metadata.id, metadata.slots.find((m) => m.kind === 'keychain')?.id)
        } else if (create && input.local === true) daily = newFactor('home')
        else if (!create && !daily) daily = registered(metadata)
        const registration =
          !create &&
          input.register === true &&
          ['file', 'recovery', 'home'].includes(factor?.kind) &&
          !registered(metadata)
            ? newFactor('home')
            : undefined
        const priorTag = metadata?.tag
        state = credentials(password, daily, backup, metadata, registration)
        if (automatic) localKey(state.data.id, backup.id, backup, 'recovery')
        if (create && input.device) keychain(state.data.id, daily.id, daily.key)
        if (create && input.local === true) localKey(state.data.id, daily.id, daily)
        if (create) {
          for (const parent of [userHome, privacy]) {
            if (!exists(parent)) storage.mkdir(parent)
            check(storage.stat(parent).isDirectory(), "Invalid vault directory")
          }
          storage.mkdir(dir)
          storage.create(file, '')
        }
        db = connect(storage, file, state, create)
        if (create) storage.create(meta, JSON.stringify(state.data))
        else {
          verifyCode(db, code, onCodeRequired)
          if (registration) {
            check(load().tag === priorTag, "Vault changed")
            localKey(state.data.id, registration.id, registration)
            atomic(meta, state.data)
          }
        }
        current = {
          ...state,
          db,
          token: randomId(),
          revision: 0,
          idleMinutes: fieldStore(db).settings().idleMinutes,
          inode: storage.stat(file).ino,
        }
        return { token: current.token, ...renew(current) }
      } catch (e) {
        db?.close()
        state?.master.fill(0)
        throw Error(create ? e.message : "Check the master password, key, code and vault integrity")
      }
    }
    const state = session(token)
    if (action === 'activity') return renew(state)
    if (action === 'setIdleMinutes') {
      check(Number.isSafeInteger(input.minutes) && input.minutes >= 0, "Enter a nonnegative whole number of minutes")
      const store = fieldStore(state.db)
      store.configure({ ...store.settings(), idleMinutes: input.minutes })
      state.idleMinutes = input.minutes
      return renew(state)
    }
    if (action === 'rules') {
      const { save, import: onImport, words, regexRules } = fieldStore(state.db).settings()
      return { save, import: onImport, words, regexRules, presetRules }
    }
    if (action === 'setAiEnabled') {
      check(typeof input.enabled === 'boolean', "Invalid switch value")
      const store = fieldStore(state.db)
      store.configure({ ...store.settings(), aiEnabled: input.enabled })
      return { saved: true }
    }
    if (action === 'testModel') {
      check(!readonly, 'Read-only window')
      return testModel(state.db, input).then((result) => {
        session(token)
        return result
      })
    }
    if (action === 'setRules' || action === 'setModels') {
      check(!readonly, 'Read-only window')
      const previous = fieldStore(state.db).settings()
      const keys =
        action === 'setModels'
          ? Object.keys(modelSettings())
          : ['save', 'import', 'words', 'patterns', 'regexRules']
      const patch = Object.fromEntries(
        keys
          .filter((key) => Object.hasOwn(input.settings, key))
          .map((key) => [key, input.settings[key]]),
      )
      if (Object.hasOwn(patch, 'patterns') && !Object.hasOwn(patch, 'regexRules'))
        delete previous.regexRules
      const settings = validateRules({
        ...previous,
        ...(action === 'setModels' ? modelSettings(previous) : {}),
        ...patch,
      })
      if (action === 'setModels') {
        check(
          settings.endpoint.trim() && settings.prompt.trim() && settings.visionPrompt.trim(),
          "Enter service URL and prompt",
        )
        modelEndpoint(settings.provider, settings.endpoint)
        modelEndpoint('ollama', settings.visionEndpoint)
        for (const name of [settings.model, settings.documentModel, settings.visionModel])
          check(!name || /^[a-zA-Z0-9_./:-]{1,120}$/.test(name), "Check model name")
      }
      const next = {
        ...state.data,
        customRules: !!settings.words || !isDeepStrictEqual(settings.regexRules, presetRules),
      }
      next.tag = sign(next, state.master)
      state.db.transaction(() => {
        if (action === 'setModels') saveModelKeys(state.db, previous, settings, input.credentials)
        fieldStore(state.db).configure(settings)
        atomic(meta, next)
      })()
      state.data = next
      return { saved: true }
    }
    if (action === 'fieldCandidates')
      return fieldStore(state.db).candidates(
        input.path,
        input.content,
        input.extra,
        input.selection,
      )
    if (action === 'revealFields')
      return { text: fieldStore(state.db).reveal(input.path, input.content, input.selected) }
    if (action === 'session') return { expiresAt: state.expiresAt }
    if (action === 'describe') return readObject(state, input.id, true)
    if (action === 'list')
      return exists(objects)
        ? storage
            .list(objects)
            .filter((n) => /^[a-f0-9]{48}\.bin$/.test(n))
            .map((n) => readObject(state, n.slice(0, -4), true))
        : []
    if (action === 'model') {
      const options = fieldStore(state.db).settings()
      check(options.aiEnabled, "Enable AI redaction first")
      const target = reviewTarget(options, input)
      return localReview({
        ...input,
        ...target,
        apiKey: modelKey(state.db, input.vision === true ? 'vision' : 'text', target),
        rules: options,
      }).then((result) => {
        session(token)
        return result
      })
    }
    if (action === 'read') return readObject(state, input.id)
    if (action === 'import') return importObject(state, input.name, input.bytes)
    if (action === 'enroll') {
      check(
        !state.db.prepare("SELECT name FROM sqlite_master WHERE name='studio_factor'").get(),
        "Authenticator enabled",
      )
      state.seed?.fill(0)
      state.seed = randomBytes(20)
      state.until = Date.now() + 300000
      const bits = [...state.seed].map((v) => v.toString(2).padStart(8, '0')).join('')
      return {
        key: bits
          .match(/.{5}/g)
          .map((v) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[parseInt(v, 2)])
          .join(''),
      }
    }
    if (action === 'confirm') {
      check(state.seed && state.until > Date.now(), "Pair again")
      const tick = stepFor(state.seed, code, -1)
      check(tick !== undefined, "Invalid authentication code")
      const codes = Array.from({ length: 8 }, () => randomBytes(12).toString('hex'))
      state.db
        .transaction(() => {
          state.db.exec(
            'CREATE TABLE studio_factor(id INTEGER PRIMARY KEY CHECK(id=1),seed BLOB NOT NULL,last INTEGER NOT NULL,recovery TEXT NOT NULL)',
          )
          state.db
            .prepare('INSERT INTO studio_factor VALUES(1,?,?,?)')
            .run(state.seed, tick, JSON.stringify(codes.map(digest)))
        })
        .immediate()
      state.seed.fill(0)
      state.seed = null
      return { codes }
    }
    if (action === 'password') {
      check(typeof input.next === 'string' && input.next.length > 0, "Enter a new password")
      const share = envelope(stretch(password, state.data.salt), state.data.id, state.data.password)
      try {
        verifyCode(state.db, code)
        const next = { ...state.data, salt: randomId() }
        next.password = envelope(stretch(input.next, next.salt), next.id, share)
        next.tag = sign(next, state.master)
        check(load().tag === state.data.tag, "Vault changed")
        atomic(meta, next)
        lock()
        return true
      } finally {
        share.fill(0)
      }
    }
    throw Error("Unknown privacy action")
  }
  // CLI-only. Rebuild a separate encrypted database and keep object IDs stable.
  function rotate({ destination, password, factor, code, next, daily, recovery }) {
    check(!readonly && !current && factor?.kind === 'recovery', "Rotate offline with the recovery key")
    check(
      dirname(destination) === privacy &&
        !inside(root, destination) &&
        !['vault', 'stats'].includes(basename(destination)),
      "Use a separate directory under ~/.studio/privacy/",
    )
    check(!exists(destination), "Invalid destination")
    const { token } = run({ action: 'unlock', password, factor, code })
    let fresh, output
    try {
      const source = session(token)
      const names = source.db
        .prepare("SELECT name FROM sqlite_master WHERE type='table'")
        .pluck()
        .all()
      check(
        names.every((n) => ['meta', 'secrets', 'released', 'studio_factor', 'plugin_private'].includes(n)),
        "Cannot migrate unknown table",
      )
      check(
        storage.list(dir).every((n) => ['vault.json', 'vault.sqlite', 'objects'].includes(n)),
        "Unrecognized private files",
      )
      const items = run({ action: 'list', token })
      check(
        !exists(objects) || items.length === storage.list(objects).length,
        "Unrecognized files in protected directory",
      )
      fresh = credentials(next, daily, recovery)
      if (source.data.customRules) {
        fresh.data.customRules = true
        fresh.data.tag = sign(fresh.data, fresh.master)
      }
      for (const key of [daily, recovery]) credentials(next, key, null, fresh.data).master.fill(0)
      storage.mkdir(destination)
      const destFile = join(destination, 'vault.sqlite')
      storage.create(destFile, '')
      output = connect(storage, destFile, fresh, true)
      output.transaction(() => {
        output.exec('DELETE FROM meta')
        if (names.includes('plugin_private')) output.exec(pluginTable)
        if (names.includes('studio_factor'))
          output.exec(
            'CREATE TABLE studio_factor(id INTEGER PRIMARY KEY CHECK(id=1),seed BLOB NOT NULL,last INTEGER NOT NULL,recovery TEXT NOT NULL)',
          )
        for (const name of names) {
          const cols = { meta: 1, secrets: 4, released: 2, studio_factor: 4, plugin_private: 4 }[name]
          const insert = output.prepare(
            'INSERT INTO ' + name + ' VALUES(' + Array(cols).fill('?').join(',') + ')',
          )
          for (const row of source.db
            .prepare('SELECT * FROM ' + name)
            .raw()
            .iterate())
            insert.run(...row)
        }
      })()
      output.close()
      output = connect(storage, destFile, fresh, false)
      for (const name of names) {
        const sql = 'SELECT * FROM ' + name + (name === 'plugin_private' ? ' ORDER BY 1,2' : ' ORDER BY 1')
        check(
          isDeepStrictEqual(source.db.prepare(sql).all(), output.prepare(sql).all()),
          "Database verification failed",
        )
      }
      const folder = join(destination, 'objects')
      for (const { name, id } of items) {
        const bytes = readObject(source, id)
        try {
          importObject(fresh, name, bytes, folder, id)
          const checkBytes = readObject(fresh, id, false, folder)
          try {
            check(bytes.equals(checkBytes), "File verification failed")
          } finally {
            checkBytes.fill(0)
          }
        } finally {
          bytes.fill(0)
        }
      }
      session(token)
      atomic(join(destination, 'vault.json'), fresh.data)
      return { files: items.length }
    } finally {
      if (output?.open) output.close()
      fresh?.master.fill(0)
      lock()
    }
  }
  const statsFile = join(privacy, 'stats', hash(root) + '.json')
  let provisional
  function cachedStatistics() {
    return readStatistics() ?? provisional ?? null
  }
  function readStatistics() {
    try {
      const info = storage.stat(statsFile)
      if (info.size > 512 || info.mode & 0o077) return null
      const { encrypted, masked, parameters, updatedAt } = json(statsFile)
      if (![encrypted, masked, parameters].every((n) => Number.isSafeInteger(n) && n >= 0))
        return null
      if (typeof updatedAt !== 'string' || new Date(updatedAt).toISOString() !== updatedAt)
        return null
      return { encrypted, masked, parameters, updatedAt }
    } catch {
      return null
    }
  }
  async function summary(token, files, changes) {
    const active = session(token)
    const job = (active.pendingStats ?? Promise.resolve()).then(() => scan(token, files, changes))
    active.pendingStats = job.catch(() => {})
    return job
  }
  async function scan(token, files, changes) {
    const active = session(token)
    const rules = files.indexRulesKey()
    if (active.statsRules !== rules) active.statsIndex = undefined
    const index =
      Array.isArray(changes) && active.statsIndex ? new Map(active.statsIndex) : new Map()
    const result = await statistics(
      files,
      () => session(token),
      () => {
        const state = session(token)
        if (!exists(objects)) return []
        return storage
          .list(objects)
          .filter((name) => /^[a-f0-9]{48}\.bin$/.test(name))
          .map((name) => {
            try {
              return readObject(state, name.slice(0, -4), true).id
            } catch {
              // Only the statistics scan can skip an unreadable object.
              return null
            }
          })
      },
      index,
      active.statsIndex ? changes : undefined,
    )
    session(token)
    active.statsRules = rules
    active.statsIndex = result.partial ? undefined : index
    const { encrypted, masked, parameters } = result
    const snapshot = { encrypted, masked, parameters, updatedAt: new Date(now()).toISOString() }
    // Keep incomplete counts in memory only, and prefer any prior complete snapshot.
    if (result.partial) {
      provisional = { ...snapshot, partial: true }
      return result
    }
    try {
      atomic(statsFile, snapshot)
      provisional = undefined
    } catch {
      provisional = { ...snapshot, unsaved: true }
      return { ...result, unsaved: true }
    }
    return result
  }
  function sealedBytes(token, id) {
    readObject(session(token), id, true)
    return fileEnvelope(id, storage.read(join(objects, id + '.bin')))
  }
  function unseal(token, id, p) {
    return readObject(session(token), id, false, objects, p)
  }
  function selectionLabels(token, label, remove) {
    const store = fieldStore(session(token).db)
    return label === undefined ? store.labels() : store.updateLabel(label, remove)
  }
  return { selectionLabels, access, run, lock, rotate, filters, summary, cachedStatistics, sealedBytes, unseal }
}
