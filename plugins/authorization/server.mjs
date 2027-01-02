import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { userStudioHome, privateStorage, check, hash } from '@studio/sdk/server'
import { authenticateOS } from './system.mjs'

const derive = (secret, salt) =>
  promisify(scrypt)(secret, Buffer.from(salt, 'hex'), 32, {
    N: 65536,
    r: 8,
    p: 1,
    maxmem: 128 * 1024 * 1024,
  })
export function createVerifier(os = authenticateOS) {
  function store() {
    const dir = join(userStudioHome(), 'authorization')
    const file = join(dir, 'method.json')
    const storage = privateStorage([dir], [userStudioHome()])
    const read = () => {
      if (!storage.exists(file)) return null
      const state = storage.json(file)
      check(
        state?.method === 'system' ||
          (state?.method === 'password' &&
            /^[a-f0-9]{32}$/.test(state.salt) &&
            /^[a-f0-9]{64}$/.test(state.key)),
        'Damaged authorization settings',
      )
      return state
    }
    const original = read()
    const revision = hash(JSON.stringify(original))
    function current() {
      check(hash(JSON.stringify(read())) === revision, 'Authorization changed. Try again.')
    }
    function save(state) {
      if (!storage.exists(dir)) {
        if (!storage.exists(userStudioHome())) storage.mkdir(userStudioHome())
        storage.mkdir(dir)
      }
      const lock = join(dir, 'changing')
      storage.create(lock, '')
      try {
        current()
        storage.atomic(file, state)
      } finally {
        storage.remove(lock)
      }
    }
    return { original, revision, current, save }
  }
  async function capabilities({ forVerification = false } = {}) {
    const { original, revision } = store()
    let available = false
    if (!forVerification || original?.method !== 'password') {
      try {
        available = (await os('probe')) === 'available'
      } catch {
        /* No supported local authentication service. */
      }
    }
    const method = original?.method ?? (available ? 'system' : 'setup')
    return {
      method,
      revision,
      interaction: method === 'system' ? 'system' : 'prompt',
      available: method !== 'system' || available,
      methods: [
        { id: 'system', title: 'System authentication', available },
        { id: 'password', title: 'Custom password', available: true },
      ],
    }
  }
  async function password(prompt) {
    const secret = await prompt('New authorization password', {
      repeat: 'Repeat authorization password',
    })
    check(
      typeof secret === 'string' &&
        secret.length >= 12 &&
        secret === (await prompt('Repeat authorization password')),
      'Passwords differ or contain fewer than 12 characters',
    )
    const salt = randomBytes(16).toString('hex')
    return { method: 'password', salt, key: (await derive(secret, salt)).toString('hex') }
  }
  async function verify(request) {
    const { digest, challenge, prompt, signal, action, valid } = request
    const { original, revision, current, save } = store()
    const info = request.capability ?? (await capabilities())
    check(!original || info.method === original.method, 'Authorization method changed')
    check(revision === info.revision && info.available, 'Authentication unavailable')
    if (info.method === 'system') {
      check(
        (await os('verify', 'Studio · ' + action + ' · ' + digest.slice(0, 12), signal)) === 'verified',
        'System authentication denied',
      )
    } else if (info.method === 'password') {
      const secret = await prompt('Authorization password')
      check(
        timingSafeEqual(await derive(secret, original.salt), Buffer.from(original.key, 'hex')),
        'Authentication denied',
      )
    } else check(!original && !request.recovery, 'Authentication unavailable')
    const target = request.method ?? info.method
    let next
    if (request.method || !original) {
      if (target === 'system') {
        if (info.method !== 'system')
          check(
            (await os('verify', 'Studio · Enable system authentication', signal)) === 'verified',
            'System authentication denied',
          )
        next = { method: 'system' }
      } else {
        check(target === 'password' || target === 'setup', 'Unknown authentication method')
        next = await password(prompt)
      }
    }
    valid?.()
    signal?.throwIfAborted()
    current()
    if (next) save(next)
    return { digest, challenge }
  }
  return { capabilities, verify }
}
export const { capabilities, verify } = createVerifier()
