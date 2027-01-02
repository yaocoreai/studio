// Simulate local terminal input in child-process fixtures. The real verifier,
// independent password store and one-use authorization path still run.
import { Interface } from 'node:readline/promises'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const temp = fs.realpathSync(tmpdir())
import { seed } from './authorization.mjs'
const home = fs.realpathSync(process.env.HOME)
seed(home)
assert(home.startsWith(temp + '/') || home.startsWith('/private/tmp/'))
Object.defineProperty(process.stdin, 'isTTY', { value: true })
Object.defineProperty(process.stderr, 'isTTY', { value: true })
Interface.prototype.question = async (label) =>
  label.includes('1 Trust') ? process.env.CHOICE || '1' : 'Fictional Vault 2026'
