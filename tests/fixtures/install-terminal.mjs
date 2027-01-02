// Simulate local terminal input in child-process fixtures. The real verifier,
// independent password storage and one-use authorization path still run.
import { Interface } from 'node:readline/promises'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const temp = fs.realpathSync(tmpdir())
import { seed } from './authorization.mjs'
const home = fs.realpathSync(process.env.HOME)
// Provision only when the test process loads the selected verifier. Dry-run and npm subprocesses leave HOME untouched.
import { registerHooks } from 'node:module'
registerHooks({
  load(url, context, next) {
    if (url.endsWith('/dist/providers/authorization.mjs')) seed(home)
    return next(url, context)
  },
})
assert(home.startsWith(temp + '/') || home.startsWith('/private/tmp/'))
const answers = ['Fictional Vault 2026']
Object.defineProperty(process.stdin, 'isTTY', { value: true })
Object.defineProperty(process.stderr, 'isTTY', { value: true })
Interface.prototype.question = async function () {
  assert(answers.length)
  return answers.shift()
}
