import { generateKeyPair, privateDecrypt, createDecipheriv } from 'node:crypto'
import { promisify } from 'node:util'

const pending = new Map()
export function clearKeys() {
  for (const item of pending.values()) clearTimeout(item.timer)
  pending.clear()
}
export async function installationRequest(command, payload) {
  const { operation, project, revision, session, approval, role, envelope } = payload
  const scope = JSON.stringify([command, project, revision, session, approval, role])
  if (operation === 'seal') {
    if (pending.size >= 16) throw Error('busy')
    const { publicKey, privateKey } = await promisify(generateKeyPair)('rsa', {
      modulusLength: 2048,
    })
    clearTimeout(pending.get(scope)?.timer)
    const timer = setTimeout(() => pending.delete(scope), 60000)
    timer.unref()
    pending.set(scope, { privateKey, timer })
    return { key: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') }
  }
  const item = pending.get(scope)
  if (!item || !envelope || envelope.length > 16384) throw Error('stale')
  pending.delete(scope)
  clearTimeout(item.timer)
  const bytes = Buffer.from(envelope, 'base64')
  const key = privateDecrypt({ key: item.privateKey, oaepHash: 'sha256' }, bytes.subarray(0, 256))
  try {
    const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(256, 268))
    cipher.setAuthTag(bytes.subarray(-16))
    return JSON.parse(
      Buffer.concat([cipher.update(bytes.subarray(268, -16)), cipher.final()]).toString(),
    )
  } finally {
    key.fill(0)
  }
}
