import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomBytes, scryptSync } from 'node:crypto'
if (!process.stdin.isTTY || !process.stderr.isTTY) throw Error('Use a local terminal')
const io = createInterface({
  input: process.stdin,
  output: new Writable({
    write(_, encoding, done) {
      done()
    },
  }),
  terminal: true,
  historySize: 0,
})
try {
  process.stderr.write('New Keygate passphrase (hidden): ')
  const secret = await io.question('')
  process.stderr.write('\nRepeat (hidden): ')
  if (secret.length < 12 || secret !== (await io.question('')))
    throw Error('Enter matching passphrases of at least 12 characters')
  const salt = randomBytes(16)
  const dir = join(homedir(), '.studio-trust')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  writeFileSync(
    join(dir, 'keygate.json'),
    JSON.stringify({ salt: salt.toString('hex'), key: scryptSync(secret, salt, 32).toString('hex') }),
    { flag: 'wx', mode: 0o600 },
  )
} finally {
  io.close()
  process.stderr.write('\n')
}
