// macOS: node tests/independent/run.mjs /absolute/path/to/studio.tgz
// Stage only the CLI tarball, the fixture and test driver. All npm traffic stays on loopback.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { create } from 'tar'

const archive = fs.realpathSync(process.argv[2])
assert(process.platform === 'darwin' && fs.statSync(archive).isFile())
const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-game-'))
const packages = new Map()
let registry
const server = createServer((req, res) => {
  let name
  try {
    name = decodeURIComponent(req.url.slice(1))
  } catch {
    res.writeHead(400).end()
    return
  }
  const entry = packages.get(name.replace(/\.tgz$/, ''))
  if (!entry) return res.writeHead(404).end('{}')
  if (name.endsWith('.tgz')) return fs.createReadStream(entry.file).pipe(res)
  const { pkg, integrity } = entry
  const dist = { tarball: registry + name + '.tgz', integrity }
  res.setHeader('content-type', 'application/json')
  res.end(
    JSON.stringify({
      name,
      'dist-tags': { latest: pkg.version },
      versions: { [pkg.version]: { ...pkg, dist } },
    }),
  )
})
try {
  const names = new Set([
    'tar',
    'fflate',
    'react',
    'esbuild',
    '@types/react',
    '@types/react-dom',
    'react-dom',
    'typescript',
    '@esbuild/darwin-' + process.arch,
  ])
  for (const name of names) {
    assert(/^(?:@[\w.-]+\/)?[\w-][\w.-]*$/.test(name))
    const cwd = resolve('node_modules', name)
    assert.equal(fs.realpathSync(cwd), cwd)
    const pkg = JSON.parse(fs.readFileSync(join(cwd, 'package.json')))
    assert.equal(pkg.name, name)
    for (const dependency of Object.keys(pkg.dependencies ?? {})) names.add(dependency)
    const file = join(temp, packages.size + '.tgz')
    await create(
      { file, cwd, prefix: 'package', gzip: true },
      fs.readdirSync(cwd).filter((f) => f !== 'node_modules' && !f.startsWith('.')),
    )
    const integrity = 'sha512-' + createHash('sha512').update(fs.readFileSync(file)).digest('base64')
    packages.set(name, { pkg, file, integrity })
  }
  await new Promise((accept, reject) => server.once('error', reject).listen(0, '127.0.0.1', accept))
  registry = 'http://127.0.0.1:' + server.address().port + '/'
  const env = {
    HOME: temp,
    TMPDIR: temp,
    PATH: process.env.PATH,
    npm_config_registry: registry,
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_update_notifier: 'false',
  }
  const run = (cmd, args) => promisify(execFile)(cmd, args, { cwd: temp, env, timeout: 180000 })
  await run('npm', ['install', '--prefix', temp, '--ignore-scripts', archive])
  fs.cpSync(resolve('node_modules/playwright-core'), join(temp, 'node_modules/playwright-core'), {
    recursive: true,
  })
  for (const name of ['game.mjs', 'terminal.py'])
    fs.copyFileSync(new URL('./' + name, import.meta.url), join(temp, name))
  const { stdout } = await run(process.execPath, ['game.mjs', join(temp, 'node_modules/.bin/studio')])
  process.stdout.write(stdout)
} finally {
  server.close()
  server.closeAllConnections()
  fs.rmSync(temp, { recursive: true, force: true })
}
