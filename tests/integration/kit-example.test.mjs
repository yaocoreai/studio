import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { resolve } from 'node:path'

test('Developer kit UI example ships a complete SDK and produces the documented archive', t => {
  const home = fs.mkdtempSync(resolve(tmpdir(), 'studio-kit-docs-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const cwd = resolve(home, 'lab')
  fs.mkdirSync(cwd)
  const options = { cwd, env: { ...process.env, HOME: home }, encoding: 'utf8' }
  const extension = (...args) => execFileSync(process.execPath,
    [resolve('packages/cli/index.mjs'), 'extension', ...args], options)
  extension('create', 'vendor', '--ui')
  fs.symlinkSync(resolve('node_modules'), resolve(cwd, 'node_modules'), 'junction')
  execFileSync(process.execPath, [resolve('node_modules/typescript/bin/tsc'), '--noEmit', '-p', 'vendor'], options)
  extension('build', 'vendor')
  extension('verify', 'vendor')
  const { file } = JSON.parse(extension('pack', 'vendor', '--json'))
  assert.equal(file, resolve(cwd, 'vendor-1.0.0.tgz'))
  assert(fs.existsSync(file))
})
