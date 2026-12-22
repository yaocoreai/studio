import { check, hash } from '@studio/sdk/server.mjs'
import { crypt } from './grants.mjs'
import { modelEndpoint, sendMessages } from './local-review.mjs'

// Use the same vault-backed cipher as privacy.encrypt, with internal identities
// distinct from every installation namespace. Settings expose revisions only.
function ciphertext(db, scope) {
  return db
    .prepare("SELECT value FROM secrets WHERE id=? AND kind='model-key'")
    .pluck()
    .get('model:' + scope)
}
function revision(value) {
  return value ? hash(value) : ''
}
export function modelKeyRevisions(db) {
  return { text: revision(ciphertext(db, 'text')), vision: revision(ciphertext(db, 'vision')) }
}
function target(settings, scope) {
  const vision = scope === 'vision'
  const provider = vision ? 'ollama' : settings.provider
  return {
    provider,
    endpoint: modelEndpoint(provider, vision ? settings.visionEndpoint : settings.endpoint),
  }
}
function validate(key) {
  check(typeof key === 'string' && /^[\x21-\x7e]{1,4096}$/.test(key), 'Invalid API key')
  return key
}
function edit(value, patch = {}) {
  check((patch.revision ?? '') === revision(value), 'Model settings changed. Reload settings.')
  if (patch.remove === true) {
    check(!patch.value, 'Invalid API key')
    return ''
  }
  return patch.value ? validate(patch.value) : undefined
}
const changed = 'Replace or remove the saved API key before changing the provider or URL.'
export function saveModelKeys(db, previous, settings, edits) {
  for (const scope of ['text', 'vision']) {
    const old = ciphertext(db, scope)
    const key = edit(old, edits?.[scope])
    const { provider, endpoint } = target(settings, scope)
    if (key === undefined) {
      if (old) {
        const before = target(previous, scope)
        check(provider === before.provider && endpoint === before.endpoint, changed)
      }
      continue
    }
    if (!key) {
      db.prepare("DELETE FROM secrets WHERE id=? AND kind='model-key'").run('model:' + scope)
      continue
    }
    const data = Buffer.from(JSON.stringify({ provider, endpoint, key })).toString('base64')
    const encrypted = crypt(db, 'internal:model:' + scope, 'encrypt', data)
    db.prepare("INSERT OR REPLACE INTO secrets(id,kind,value) VALUES(?,'model-key',?)").run(
      'model:' + scope,
      encrypted,
    )
  }
}
function read(db, scope, value, provider, endpoint) {
  if (!value) return ''
  const bytes = Buffer.from(crypt(db, 'internal:model:' + scope, 'decrypt', value), 'base64')
  try {
    const record = JSON.parse(bytes.toString())
    check(record.provider === provider && record.endpoint === endpoint, changed)
    return validate(record.key)
  } finally {
    bytes.fill(0)
  }
}
export function modelKey(db, scope, { provider, endpoint }) {
  return read(db, scope, ciphertext(db, scope), provider, endpoint)
}

// A fixed blank PNG, never a screenshot or an attachment from the user.
const blank =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
export async function testModel(db, input) {
  const { scope, model, confirmed } = input
  check(
    confirmed === true && ['text', 'document', 'vision'].includes(scope),
    'Confirm the data to send',
  )
  const slot = scope === 'vision' ? 'vision' : 'text'
  const provider = slot === 'vision' ? 'ollama' : input.provider
  check(typeof input.endpoint === 'string' && input.endpoint.trim(), 'Enter a valid service URL')
  const endpoint = modelEndpoint(provider, input.endpoint)
  const value = ciphertext(db, slot)
  const apiKey = edit(value, input.credential) ?? read(db, slot, value, provider, endpoint)
  const messages = [
    {
      role: 'user',
      content: 'Studio connection test. Reply with OK.',
      ...(slot === 'vision' ? { images: [blank] } : {}),
    },
  ]
  const { result } = await sendMessages({ provider, endpoint, model, messages, apiKey })
  check(result.trim(), 'No text returned')
  return { ok: true }
}
