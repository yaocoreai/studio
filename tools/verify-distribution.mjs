// Black-box consumer. No Studio imports, workspace dependencies or precompiled extension assets.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import assert from 'node:assert/strict'

const args = process.argv.slice(2)
const prepare = args[0] === '--prepare-cache'
const checkCache = args[0] === '--check-cache'
const cacheOnly = prepare || checkCache
if (cacheOnly) args.shift()
const input = args.shift()
assert(
  input &&
    !input.startsWith('-') &&
    args.every((arg) => !cacheOnly && ['--offline', '--browser'].includes(arg)),
  'Expected a kit archive and supported flags',
)
const archive = resolve(input)
const offline = checkCache || args.includes('--offline')
const browser = cacheOnly || args.includes('--browser')
const registry = process.env.npm_config_registry
if (prepare) {
  assert(registry, 'Set npm_config_registry to a trusted mirror before preparing the cache')
  const url = new URL(registry)
  assert(
    !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))),
    'Use an HTTPS registry or a local test mirror without credentials',
  )
}
const cache =
  cacheOnly || offline
    ? resolve(process.env.STUDIO_DISTRIBUTION_CACHE || 'node_modules/.cache/studio-distribution')
    : process.env.npm_config_cache

function verify(offlineMode) {
  const tmp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-independent-'))
  const env = {
    HOME: tmp,
    PATH: process.env.PATH,
    TMPDIR: tmp,
    npm_config_registry: registry,
    npm_config_update_notifier: 'false',
    npm_config_logs_dir: join(tmp, 'npm-logs'),
    npm_config_offline: offlineMode ? 'true' : (process.env.npm_config_offline ?? 'false'),
    npm_config_cache: cache ?? join(tmp, 'npm-cache'),
  }
  const run = (cwd, cmd, ...args) => {
    try {
      return execFileSync(cmd, args, {
        cwd,
        env,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'inherit'],
      })
    } catch (error) {
      if (cmd === 'npm' && offlineMode)
        console.error(
          'Offline install failed in',
          basename(cwd),
          '- check the registry URL and rerun npm run cache:distribution -- <kit.tgz>',
        )
      throw error
    }
  }
  const json = (path) => JSON.parse(fs.readFileSync(path))
  try {
    const tools = join(tmp, 'toolchain'),
      product = join(tmp, 'product')
    fs.mkdirSync(tools)
    fs.mkdirSync(product)
    fs.copyFileSync(archive, join(tools, 'core.tgz'))
    const npm = [
      '--ignore-scripts',
      '--include=optional',
      '--include=dev',
      '--prefer-offline',
      '--no-audit',
      '--no-fund',
      '--fetch-retries=1',
    ]
    run(tools, 'npm', 'install', ...npm, './core.tgz')
    if (offlineMode) checkNativePackages(tools)
    const kit = join(tools, 'node_modules/@yaocoreai/studio-core')
    const ids = json('presets/default.json')
    // Preserve relative file dependencies for the isolated source build.
    fs.cpSync('tools/sitenera', join(product, 'tools/sitenera'), {
      recursive: true,
      filter: (file) => !['node_modules', '.studio', '.git'].includes(basename(file)),
    })
    for (const id of ids) {
      const target = join(product, 'plugins', id)
      fs.cpSync(json('presets/sources.json')[id] ?? join('plugins', id), target, {
        recursive: true,
        filter: (file) => {
          if (['node_modules', 'dist', 'build', '.studio'].includes(basename(file))) return false
          assert(!fs.lstatSync(file).isSymbolicLink(), file)
          return true
        },
      })
      if (fs.existsSync(join(target, 'package-lock.json'))) {
        run(target, 'npm', 'ci', ...npm)
        if (offlineMode) checkNativePackages(target)
      } else assert(!json(join(target, 'package.json')).devDependencies)
      assert(!fs.existsSync(join(target, 'node_modules/@studio/sdk')))
      console.log('Installed', id)
    }
    const modules = join(tmp, 'browser-fixtures')
    if (browser) {
      fs.mkdirSync(modules)
      const dependencies = ids
        .map((id) => json(join(product, 'plugins', id, 'package.json')))
        .map((pkg) => ({ ...pkg.dependencies, ...pkg.devDependencies }))
      const packages = ['esbuild', '@mdx-js/mdx', 'react', 'react-dom', 'three'].map((name) => {
        const version = dependencies.find((deps) => deps[name])?.[name]
        assert(version, name)
        return name + '@' + version
      })
      run(modules, 'npm', 'install', ...npm, ...packages)
      if (offlineMode) checkNativePackages(modules)
    }
    if (cacheOnly && !offlineMode) return
    const cli = join(tools, 'node_modules/.bin/studio')
    for (const entry of Object.values(json(join(kit, 'package.json')).bin))
      assert(fs.statSync(join(kit, entry)).isFile(), entry)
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
    const tsc = createRequire(join(kit, 'package.json')).resolve('typescript/bin/tsc')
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
    run(probe, process.execPath, tsc, '--noEmit')
    run(tmp, cli, 'extension', 'build', 'probe')
    assert(!fs.existsSync(join(probe, 'node_modules')))
    console.log('Dependency-free React build and public server declaration checks passed')
    if (cacheOnly) {
      console.log(
        'Offline cache verified for',
        ids.length,
        'plugins and browser fixtures in',
        cache,
      )
      return
    }
    const manifests = new Map(
      ids.map((id) => [id, json(join(product, 'plugins', id, 'package.json')).studio]),
    )
    const settings = new Map(
      ids.map((id) => [id, json(join(product, 'plugins', id, 'package.json')).studio]),
    )
    const servers = ids.filter((id) => {
      const meta = manifests.get(id)
      if (meta.runtime === 'server') return false
      return (
        meta.server ||
        meta.provides?.some((s) => s.runtime === 'server') ||
        settings.get(id).serverServices
      )
    })
    const workers = ids.filter((id) => manifests.get(id).runtime === 'server')
    const verifier = servers.find((id) => manifests.get(id).server?.verifier)
    fs.writeFileSync(
      join(product, 'distribution.json'),
      JSON.stringify({
        product: {
          id: 'org.example.independent',
          version: '1.0.0',
          name: 'Independent',
        },
        extensions: ids.map((id) => 'plugins/' + id),
        servers,
        verifier,
        defaults: { viewGrants: json('presets/view-grants.json') },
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
    // The same public browser entry must survive removal of all product sources.
    const runtimeRoot = join(release, 'runtime')
    const embedded = run(
      runtimeRoot,
      process.execPath,
      '--input-type=module',
      '-e',
      "import {embedRuntimeScript} from './packages/sdk/server.mjs';process.stdout.write(embedRuntimeScript())",
    )
    assert.match(embedded, /studio\.embed\.v1/)
    assert.equal(embedded, fs.readFileSync(join(kit, 'dist/embed.js'), 'utf8'))
    assert(!fs.existsSync(join(release, 'runtime/dist/plugins')))
    for (const id of ids) {
      const manifest = json(join(release, 'extensions', id, 'package.json')).studio
      if (manifest.viewBundle) assert(manifest.contributes.slots.length)
      else if (servers.includes(id) || workers.includes(id)) {
        assert.deepEqual(manifest.server, manifests.get(id).server, id)
      } else if (manifest.contracts?.length) {
        assert.deepEqual(manifest.contracts, manifests.get(id).contracts, id)
      } else {
        const slots = manifest.contributes?.slots
        assert(
          slots?.length &&
            slots.every((s) =>
              ['ui.languages', 'ui.themes', 'ui.icons', 'ui.fonts'].includes(s.slot),
            ),
          id,
        )
        assert.deepEqual(
          slots.map((s) => s.slot),
          manifests.get(id).contributes.slots.map((s) => s.slot),
          id,
        )
      }
      assert.equal(!!manifest.viewStyles, !!settings.get(id).styles, id)
      if (manifest.viewStyles)
        assert(fs.statSync(join(release, 'extensions', id, 'view.css')).size > 0)
      assert.equal(
        fs.existsSync(join(release, 'runtime/dist/providers', id + '.mjs')),
        servers.includes(id),
      )
      if (workers.includes(id))
        assert(fs.existsSync(join(release, 'extensions', id, manifest.server.entry)))
    }
    if (verifier) {
      const bin = join(release, 'runtime/node')
      const cmd = join(release, 'runtime/packages/cli/index.mjs')
      const status = JSON.parse(
        run(tmp, bin, cmd, '--safe-mode', '--public-key', publicKey, '--json'),
      )
      assert.equal(status.id, verifier)
      assert(status.active)
    }
    console.log('Signed isolated build verified', ids)
    if (browser) {
      const testEnv = {
        ...env,
        STUDIO_PUBLIC_KIT: kit,
        STUDIO_PUBLIC_DEPS: join(tools, 'node_modules'),
        STUDIO_PUBLIC_MODULES: join(modules, 'node_modules'),
        STUDIO_TEST_MODULES: join(modules, 'node_modules'),
        STUDIO_TEST_RELEASE: release,
        STUDIO_TEST_KEY: publicKey,
      }
      execFileSync(
        process.execPath,
        ['--test', '--test-name-pattern=default preset', 'tests/e2e/three.test.mjs'],
        { env: testEnv, stdio: 'inherit' },
      )
      execFileSync(process.execPath, ['--test', 'tests/e2e/distribution.test.mjs'], {
        env: testEnv,
        stdio: 'inherit',
      })
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

function checkNativePackages(root) {
  // npm can silently skip optional native binaries when their tarballs are absent.
  const lock = JSON.parse(fs.readFileSync(join(root, 'package-lock.json')))
  const libc =
    process.platform === 'linux'
      ? process.report.getReport().header.glibcVersionRuntime
        ? 'glibc'
        : 'musl'
      : undefined
  const matches = (list, value) =>
    !list ||
    list.includes(value) ||
    (list.every((item) => item.startsWith('!')) && !list.includes('!' + value))
  for (const [name, pkg] of Object.entries(lock.packages)) {
    if (
      !pkg.optional ||
      !pkg.cpu ||
      !matches(pkg.cpu, process.arch) ||
      !matches(pkg.os, process.platform) ||
      !matches(pkg.libc, libc)
    )
      continue
    assert(fs.existsSync(join(root, name, 'package.json')), 'Missing native dependency: ' + name)
  }
}

if (cacheOnly || offline) console.log('Distribution cache:', cache)
if (prepare) {
  verify(false)
  console.log('Repeating installation offline in a clean directory')
}
verify(offline || prepare)
