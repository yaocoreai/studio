import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomBytes, scryptSync } from 'node:crypto'
import assert from 'node:assert/strict'
export function seed(home, password = 'Fictional Vault 2026') {
  home = fs.realpathSync(home)
  assert(home.startsWith(fs.realpathSync(tmpdir()) + '/') || home.startsWith('/private/tmp/'))
  const dir = join(home, '.studio', 'authorization')
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const path = join(dir, 'method.json')
  if (fs.existsSync(path)) return
  const salt = randomBytes(16)
  const key = scryptSync(password, salt, 32, { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 })
  fs.writeFileSync(
    path,
    JSON.stringify({ method: 'password', key: key.toString('hex'), salt: salt.toString('hex') }),
    { flag: 'wx', mode: 0o600 },
  )
}
