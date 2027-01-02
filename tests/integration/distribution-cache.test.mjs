import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { create } from 'tar'

test('Distribution cache checks fail offline without modifying the kit or leaving a temporary project', (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), 'distribution-cache-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const pkg = join(root, 'package')
  const scratch = join(root, 'scratch')
  fs.mkdirSync(pkg)
  fs.mkdirSync(scratch)
  fs.writeFileSync(
    join(pkg, 'package.json'),
    JSON.stringify({
      name: 'fixture-kit',
      version: '1.0.0',
      dependencies: { 'fixture-unavailable': '1.0.0' },
    }),
  )
  const file = join(root, 'kit.tgz')
  create({ cwd: root, file, gzip: true, sync: true }, ['package'])
  const before = fs.readFileSync(file)
  const run = (mode, registry) =>
    spawnSync(process.execPath, ['tools/verify-distribution.mjs', mode, file], {
      encoding: 'utf8',
      timeout: 15000,
      env: {
        HOME: root,
        PATH: process.env.PATH,
        TMPDIR: scratch,
        npm_config_offline: 'false',
        npm_config_registry: registry,
        STUDIO_DISTRIBUTION_CACHE: join(root, 'cache'),
      },
    })
  const invalid = run('--prepare-cache', 'http://untrusted.invalid/')
  assert.equal(invalid.status, 1)
  assert.match(invalid.stderr, /Use an HTTPS registry/)
  assert(!fs.existsSync(join(root, 'cache')))
  const missing = run('--check-cache', 'http://127.0.0.1:1/')
  assert.equal(missing.status, 1)
  assert.match(missing.stderr, /ENOTCACHED/)
  assert.match(missing.stderr, /npm run cache:distribution/)
  assert.deepEqual(fs.readdirSync(scratch), [])
  assert.deepEqual(fs.readFileSync(file), before)
})
