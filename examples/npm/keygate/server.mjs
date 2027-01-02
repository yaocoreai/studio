import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { scryptSync, timingSafeEqual } from 'node:crypto'
export function prepareHost() {
  const record = JSON.parse(readFileSync(join(homedir(), '.studio-trust', 'keygate.json'), 'utf8'))
  if (!/^[a-f0-9]{32}$/.test(record.salt) || !/^[a-f0-9]{64}$/.test(record.key))
    throw Error('Enroll Keygate first')
  return record
}
export function capabilities() {
  return { method: 'keygate', available: true, interaction: 'prompt', methods: [] }
}
export async function verify({ prompt, challenge, digest }) {
  const record = prepareHost()
  const password = await prompt('Keygate passphrase')
  const supplied = scryptSync(password, Buffer.from(record.salt, 'hex'), 32)
  if (!timingSafeEqual(supplied, Buffer.from(record.key, 'hex'))) throw Error('Keygate denied')
  return { challenge, digest }
}
