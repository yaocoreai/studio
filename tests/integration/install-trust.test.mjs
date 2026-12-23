import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import fs from 'node:fs'
import { environment } from '../../packages/services/environment.mjs'

test(
  'CLI trust requires a local verifier and binds native installation to the approved source',
  { skip: process.platform === 'win32' },
  async (t) => {
    const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-approval-'))
    t.after(() => fs.rmSync(home, { recursive: true, force: true }))
    const previous = process.env.HOME
    process.env.HOME = home
    t.after(() => {
      process.env.HOME = previous
    })
    const cwd = join(home, 'explorer')
    fs.mkdirSync(cwd)
    const run = (terminal, ...args) =>
      execFileSync(
        process.execPath,
        [
          ...(terminal
            ? ['--import', new URL('../fixtures/install-terminal.mjs', import.meta.url).href]
            : []),
          resolve('packages/cli/index.mjs'),
          ...args,
        ],
        {
          cwd,
          encoding: 'utf8',
          stdio: 'pipe',
          env: { ...process.env, HOME: home, NODE_PATH: resolve('node_modules') },
        },
      )
    run(false, 'extension', 'create', 'runner')
    const file = join(cwd, 'runner/plugin.json')
    const meta = JSON.parse(fs.readFileSync(file))
    fs.writeFileSync(
      file,
      JSON.stringify({
        ...meta,
        host: 'host.mjs',
        runtime: 'native',
        permissions: ['system.native.run'],
      }),
    )
    fs.writeFileSync(
      join(cwd, 'runner/host.mjs'),
      'export async function execute(){return typeof process}',
    )
    run(false, 'extension', 'build', 'runner')
    run(false, 'extension', 'pack', 'runner')
    const install = ['extension', 'install', './runner-1.0.0.tgz', '--global', '--yes']
    assert.throws(() => run(false, ...install), /local terminal/)
    assert(!fs.existsSync(join(home, '.studio/privacy/vault')))
    assert(!fs.existsSync(environment({ home: join(home, '.studio') }).lock))
    run(true, ...install)
    const env = environment({ home: join(home, '.studio') })
    const row = () => env.inspect().find((r) => r.id === 'runner')
    assert.equal(row().active, true)
    assert.equal(row().runtime, 'native')
    assert.equal(
      environment({ home: join(home, '.studio'), readonly: true })
        .inspect()
        .find((r) => r.id === 'runner').active,
      false,
    )
    const { id } = JSON.parse(run(false, '--safe-mode'))
    env.toggle('plugin', id, false)
    assert.throws(() => run(false, '--safe-mode', 'restore'), /local terminal/)
    run(true, '--safe-mode', 'restore')
    assert(JSON.parse(run(false, '--safe-mode')).active)
    fs.renameSync(join(home, '.studio-trust'), join(home, 'lost'))
    assert(!row().active)
    assert.throws(() => env.toggle('plugin', 'runner', true), /local terminal/)
    assert.throws(() => run(false, 'extension', 'enable', 'runner', '--global'), /local terminal/)
    run(true, 'extension', 'enable', 'runner', '--global')
    assert(row().active)
    fs.appendFileSync(join(row().path, 'host.mjs'), ' ')
    assert(!row().active)
  },
)

test(
  'A running native host loses access on revocation even with unchanged code',
  { skip: process.platform === 'win32' },
  async (t) => {
    const { pool } = await import('../../packages/extension-host/index.mjs')
    let approved = true
    const hosts = pool({ native: () => approved })
    t.after(() => hosts.close())
    const run = () => hosts.run('runner', 'function execute(){return 42}', {})
    assert.equal(await run(), 42)
    approved = false
    await assert.rejects(run(), /approval revoked/)
    assert.equal(hosts.children.size, 0)
  },
)
