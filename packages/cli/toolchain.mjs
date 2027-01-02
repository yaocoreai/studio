import fs from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { check } from '../contracts/index.mjs'
import { base, version, digest } from '../services/environment.mjs'
import { exists, hash, json, userStudioHome } from '../services/files.mjs'

export const toolNames = ['esbuild', 'react', 'react-dom', 'typescript']
export const prepareHint = 'Run studio extension toolchain to prepare the shared build tools.'
const nodeHint = 'Install Node.js 24 or later with npm from https://nodejs.org/ and reopen the terminal. Check node --version and npm --version.'
const bundled = createRequire(import.meta.url)

function included() {
  const mode = json(join(base, 'package.json')).studioToolchain
  return mode === 'bundled' || (!mode && exists(join(base, 'tools/build.mjs')))
}

function plan() {
  const versions = json(join(base, 'dist/plugin-types/dependencies.json'))
  const packages = Object.fromEntries(toolNames.map(name => [name, versions[name]]))
  if (included())
    return { status: 'bundled', packages }
  const key = hash(JSON.stringify([version, process.platform, process.arch, packages]))
  const path = join(userStudioHome(), 'toolchains', key)
  if (!exists(path)) return { status: 'missing', packages, path, hint: prepareHint }
  check(fs.realpathSync(path) === path && fs.lstatSync(path).isDirectory(), 'Invalid toolchain directory')
  const record = json(join(path, 'ready.json'))
  check(fs.lstatSync(join(path, 'node_modules')).isDirectory(), 'Invalid toolchain modules')
  check(record?.digest === digest(join(path, 'node_modules')), 'Shared toolchain has changed. Review ' + path)
  return { status: 'ready', packages, path }
}

// Only explicitly prepared dependencies may supplement project builds.
export function buildLoader(required = true) {
  if (included()) return bundled
  const info = plan()
  if (info.status === 'ready') return createRequire(join(info.path, 'package.json'))
  check(!required, prepareHint)
}

export function prepareToolchain(dry) {
  const info = plan()
  if (dry || info.status !== 'missing') return info
  const home = userStudioHome()
  const parent = join(home, 'toolchains')
  for (const dir of [home, parent]) {
    if (!exists(dir)) fs.mkdirSync(dir, { mode: 0o700 })
    check(fs.lstatSync(dir).isDirectory() && fs.realpathSync(dir) === dir, 'Invalid toolchain directory')
  }
  const stage = fs.mkdtempSync(join(parent, '.prepare-'))
  try {
    const options = { cwd: stage, encoding: 'utf8', timeout: 10000, stdio: ['ignore','pipe','pipe'] }
    const node = spawnSync('node', ['--version'], options)
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
    const npmOptions = { ...options, shell: process.platform === 'win32' }
    check(node.status === 0 && parseInt(node.stdout.slice(1), 10) >= 24 &&
      spawnSync(npm, ['--version'], npmOptions).status === 0, nodeHint)
    fs.writeFileSync(join(stage, 'package.json'), JSON.stringify({private: true, dependencies: info.packages}))
    const install = spawnSync(npm, [
      'install', '--ignore-scripts', '--no-bin-links', '--no-audit', '--no-fund',
      '--include=optional', '--global=false', '--workspaces=false',
    ], {...npmOptions, timeout: 180000})
    check(install.status === 0, 'Toolchain installation failed. Check npm registry access and retry.')
    const modules = join(stage, 'node_modules')
    check(fs.realpathSync(modules) === modules, 'Invalid toolchain modules')
    for (const [name, expected] of Object.entries(info.packages)) {
      const pkg = json(join(modules, name, 'package.json'))
      check(pkg.name === name && pkg.version === expected, 'Unexpected toolchain package: ' + name)
    }
    const native = '@esbuild/' + process.platform + '-' + process.arch
    check(json(join(modules, native, 'package.json'))?.version === info.packages.esbuild,
      'Missing native esbuild package: ' + native)
    fs.writeFileSync(join(stage, 'ready.json'), JSON.stringify({ digest: digest(modules) }))
    if (!exists(info.path)) fs.renameSync(stage, info.path)
    return plan()
  } finally {
    fs.rmSync(stage, {recursive:true, force:true})
  }
}
