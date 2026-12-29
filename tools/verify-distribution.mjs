// Black-box consumer. No Studio imports, workspace dependencies or precompiled extension assets.
import fs from 'node:fs'
import { join, resolve, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import assert from 'node:assert/strict'

const archive = resolve(process.argv[2])
const tmp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-independent-'))
const env = {
  HOME: tmp,
  PATH: process.env.PATH,
  TMPDIR: tmp,
  npm_config_cache: process.env.npm_config_cache ?? join(tmp, 'npm-cache'),
}
const run = (cwd, cmd, ...args) =>
  execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
const json = (path) => JSON.parse(fs.readFileSync(path))
try {
  const tools = join(tmp, 'toolchain'),
    product = join(tmp, 'product')
  fs.mkdirSync(tools)
  fs.mkdirSync(product)
  fs.copyFileSync(archive, join(tools, 'core.tgz'))
  const npm = [
    '--ignore-scripts',
    '--prefer-offline',
    '--no-audit',
    '--no-fund',
    '--fetch-retries=1',
  ]
  run(tools, 'npm', 'install', ...npm, './core.tgz')
  const kit = join(tools, 'node_modules/@yaocoreai/studio-core')
  const cli = join(tools, 'node_modules/.bin/studio')
  for (const path of [
    'plugins',
    'presets',
    'dist/plugins',
    'dist/providers',
    'dist/releases',
    'skills/official',
  ])
    assert(!fs.existsSync(join(kit, path)), path)
  assert.deepEqual(json(join(kit, 'dist/catalog.json')), {})
  assert.match(run(tmp, cli, 'extension', 'skill', 'studio'), /studio open/)
  assert.match(run(tmp, cli, 'extension', 'skill', 'studio/skill.md'), /SKILL.md/)
  run(tmp, cli, 'extension', 'create', 'probe', '--ui')
  const probe = join(tmp, 'probe')
  run(probe, 'npm', 'install', ...npm)
  const guide = fs.readFileSync(join(kit, 'README.md'), 'utf8')
  const example = guide
    .split('### Server entry and file contracts')[1]
    .split('```ts')[1]
    .split('```')[0]
  fs.writeFileSync(
    join(probe, 'server.ts'),
    example.replace(
      'const { path }',
      `
        // @ts-expect-error provider file methods must be type checked
        if (false) files.notAStudioMethod()
        const { path }`,
    ),
  )
  run(probe, 'npm', 'run', 'typecheck')
  console.log('Public server declaration and invalid method checks passed')
  const ids = json('presets/default.json')
  for (const id of ids) {
    const target = join(product, id)
    fs.cpSync(join('plugins', id), target, {
      recursive: true,
      filter: (file) => {
        if (['node_modules', 'dist', 'build', '.studio'].includes(basename(file))) return false
        assert(!fs.lstatSync(file).isSymbolicLink(), file)
        return true
      },
    })
    run(target, 'npm', 'ci', ...npm)
    assert(!fs.existsSync(join(target, 'node_modules/@studio/sdk')))
    console.log('Installed', id)
  }
  const manifests = new Map(ids.map(id => [id, json(join(product, id, 'plugin.json'))]))
  const settings = new Map(ids.map(id => [id, json(join(product, id, 'package.json')).studio]))
  const servers = ids.filter(id => {
    const meta = manifests.get(id)
    return meta.server || meta.provides?.some(s => s.runtime === 'server') ||
      settings.get(id).serverServices
  })
  const optionalNative = ids.filter(id => manifests.get(id).runtime === 'native')
  const verifier = servers.find(id => manifests.get(id).server?.verifier)
  fs.writeFileSync(
    join(product, 'distribution.json'),
    JSON.stringify({
      product: { id: 'org.example.independent', version: '1.0.0', name: 'Independent' },
      extensions: ids,
      servers,
      verifier,
      defaults: { viewGrants: json('presets/view-grants.json'), optionalNative },
    }),
  )
  const keys = generateKeyPairSync('ed25519')
  const privateKey = join(tmp, 'sign.pem'),
    publicKey = join(tmp, 'verify.pem')
  fs.writeFileSync(privateKey, keys.privateKey.export({ type: 'pkcs8', format: 'pem' }), {
    mode: 0o600,
  })
  fs.writeFileSync(publicKey, keys.publicKey.export({ type: 'spki', format: 'pem' }))
  const release = join(tmp, 'release')
  run(
    product,
    cli,
    'distribution',
    'build',
    'distribution.json',
    '--sign-key',
    privateKey,
    '--output',
    release,
  )
  fs.rmSync(product, { recursive: true })
  const report = JSON.parse(
    run(tmp, cli, 'distribution', 'verify', release, '--public-key', publicKey, '--json'),
  )
  assert.deepEqual(
    report.extensions.map((e) => e.id),
    ids,
  )
  assert(report.signed)
  assert(!fs.existsSync(join(release, 'runtime/dist/plugins')))
  for (const id of ids) {
    const manifest = json(join(release, 'extensions', id, 'plugin.json'))
    assert(manifest.viewBundle && manifest.contributes.slots.length)
    assert.equal(!!manifest.viewStyles, !!settings.get(id).styles, id)
    if (manifest.viewStyles)
      assert(fs.statSync(join(release, 'extensions', id, 'view.css')).size > 0)
    assert.equal(fs.existsSync(join(release, 'runtime/dist/providers', id + '.mjs')), servers.includes(id))
    if (optionalNative.includes(id))
      assert(fs.existsSync(join(release, 'extensions', id, manifest.host)))
  }
  if (verifier) {
    const bin = join(release, 'runtime/node')
    const cmd = join(release, 'runtime/packages/cli/index.mjs')
    const status = JSON.parse(run(tmp, bin, cmd, '--safe-mode', '--public-key', publicKey, '--json'))
    assert.equal(status.id, verifier)
    assert(status.active)
  }
  console.log('Signed isolated build verified', ids)
  if (process.argv.includes('--browser')) {
    execFileSync(
      process.execPath,
      ['--test', '--test-name-pattern=default preset', 'tests/e2e/three.test.mjs'],
      {
        env: { ...env, STUDIO_TEST_RELEASE: release, STUDIO_TEST_KEY: publicKey },
        stdio: 'inherit',
      },
    )
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}
