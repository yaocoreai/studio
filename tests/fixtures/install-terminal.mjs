// Simulate local terminal input in child-process fixtures. The real verifier,
// SQLCipher vault and one-use authorization path still run.
import { Interface } from 'node:readline/promises'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const temp = fs.realpathSync(tmpdir())
const home = fs.realpathSync(process.env.HOME)
assert(home.startsWith(temp + '/') || home.startsWith('/private/tmp/'))
const answers = [
  'APPROVE',
  'Fictional Vault 2026',
  fs.existsSync(join(home, '.studio/privacy/vault/vault.json')) ? '' : 'Fictional Vault 2026',
]
Object.defineProperty(process.stdin, 'isTTY', { value: true })
Object.defineProperty(process.stderr, 'isTTY', { value: true })
Interface.prototype.question = async function () {
  assert(answers.length)
  return answers.shift()
}
