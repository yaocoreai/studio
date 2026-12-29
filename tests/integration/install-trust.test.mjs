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
    run(false, 'extension', 'create', 'runner', '--standalone')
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
    const { id } = JSON.parse(run(false, '--safe-mode', '--json'))
    env.toggle('plugin', id, false)
    assert.throws(() => run(false, '--safe-mode', 'restore'), /local terminal/)
    run(true, '--safe-mode', 'restore')
    assert(JSON.parse(run(false, '--safe-mode', '--json')).active)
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

test('Explicit confirmation echoes text while credentials remain hidden', async () => {
  const { PassThrough } = await import('node:stream')
  const { approvalTerminal } = await import('../../packages/services/install-trust.mjs')
  const input = new PassThrough()
  const output = new PassThrough()
  let visible = ''
  output.on('data', (chunk) => {
    visible += chunk.toString()
  })
  const { terminal, prompt } = approvalTerminal(input, output)
  try {
    const confirmation = prompt('Type ROTATE', { echo: true })
    for (const letter of 'ROTATE') input.write(letter)
    input.write('\r')
    assert.equal(await confirmation, 'ROTATE')
    assert.match(visible, /ROTATE.*ROTATE/s)
    const before = visible.length
    const password = prompt('Master password')
    for (const letter of 'Fictional Secret 2026') input.write(letter)
    input.write('\r')
    assert.equal(await password, 'Fictional Secret 2026')
    assert.equal(visible.slice(before), 'Master password: \n')
  } finally {
    terminal.close()
  }
})

test('Terminal plans display reviewable fields and escape foreign control characters', async () => {
  const { formatDevelopmentPlan, formatInstallPlan } =
    await import('../../packages/services/terminal-plan.mjs')
  const plan = {
    action: 'deploy',
    id: 'photos',
    version: '0.1.0',
    packageName: 'studio-plugin-photos',
    source: '/tmp/photos\n\x1b[31m',
    environment: '/tmp/work/.studio',
    permissions: ['read'],
    services: ['list', 'watch'],
    security: {
      origin: 'local',
      level: 'review',
      findings: [
        {
          level: 'review',
          code: 'FILE_OR_MANAGEMENT_ACCESS',
          message: 'File access',
          evidence: ['read'],
        },
      ],
      services: ['list'],
      action: 'Review source',
    },
  }
  const development = formatDevelopmentPlan(plan)
  assert.match(development, /^Studio · Extension deployment/)
  assert.match(development, /Extension: photos 0\.1\.0/)
  assert.match(development, /Source directory: \/tmp\/photos\\u000a\\u001b\[31m/)
  assert.match(development, /Granted services: list/)
  assert.match(development, /FILE_OR_MANAGEMENT_ACCESS/)
  assert(!development.includes('\x1b'))
  const install = formatInstallPlan(
    {
      action: 'install',
      home: plan.environment,
      root: '/tmp/work',
      members: [
        {
          type: 'plugin',
          id: 'photos',
          version: '0.1.0',
          hash: 'fictional-digest',
          packageName: plan.packageName,
          permissions: ['read'],
          consumes: ['files.query'],
          registry: 'https://registry.npmjs.org',
        },
      ],
    },
  )
  assert.match(install, /^Studio · Installation authorization/)
  assert.match(install, /Permissions: read/)
  assert.match(install, /Hash: fictional-digest/)
  assert.match(install, /Consumes: files.query/)
  assert.match(install, /Registry: https:\/\/registry\.npmjs\.org/)
  assert(!install.includes('"members"'))
  assert.match(
    formatInstallPlan({ action: 'restore', id: 'privacy', home: '/tmp/home' }),
    /^Studio · Installation authorization/,
  )
})
