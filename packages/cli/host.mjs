import fs from 'node:fs'
import { join } from 'node:path'
import { check, valid } from '../contracts/index.mjs'
import { packageMeta } from '../contracts/package.mjs'
import {
  hostRoot,
  profile,
  saveProfile,
  withHosts,
  hostRecord,
  pinnedModule,
} from '../services/host-profile.mjs'
import { userStudioHome, json, hash, mkdir } from '../services/files.mjs'
import { base, digest } from '../services/environment.mjs'
import { pluginPath, approve } from './workspace.mjs'

async function stage(name) {
  check(!name.startsWith('.'), 'Use a global npm package name')
  const folder = pluginPath(userStudioHome(), name)
  check(fs.realpathSync(folder) === folder, 'Linked host package')
  const pkg = json(join(folder, 'package.json'))
  check(pkg.name === name && pkg.studio?.runtime === 'host', 'Expected a host package')
  const meta = valid(packageMeta(pkg), 'plugin')
  const { buildLoader } = await import('./toolchain.mjs')
  const { build } = buildLoader()('esbuild')
  const entry = join(folder, meta.server.entry)
  check(fs.realpathSync(entry) === entry, 'Linked entry')
  const built = await build({
    entryPoints: [entry],
    absWorkingDir: folder,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    bundle: true,
    write: false,
    metafile: true,
    alias: { '@studio/sdk/server': join(base, 'packages/sdk/server.mjs') },
    banner: {
      js: 'import {createRequire as __requireHost} from "node:module"; const require=__requireHost(import.meta.url);',
    },
  })
  const exports = Object.values(built.metafile.outputs)[0].exports
  if (meta.server.verifier) check(exports.includes('verify')&&exports.includes('capabilities'), 'Missing verifier export')
  if (meta.server.filesystem || meta.server.filters)
    check(exports.includes('activate'), 'Missing activate export')
  mkdir(hostRoot())
  check(fs.realpathSync(hostRoot()) === hostRoot(), 'Linked host store')
  const tmp = fs.mkdtempSync(join(hostRoot(), 'build-'))
  try {
    fs.writeFileSync(join(tmp, meta.server.entry), built.outputFiles[0].contents)
    fs.writeFileSync(join(tmp, 'manifest.json'), JSON.stringify(meta))
    const key = digest(tmp)
    const dest = join(hostRoot(), key)
    if (!fs.existsSync(dest)) fs.renameSync(tmp, dest)
    check(digest(dest) === key, 'Damaged host build')
    return {
      id: meta.id,
      packageName: name,
      version: pkg.version,
      hash: key,
      manifest: hash(JSON.stringify(meta)),
    }
  } finally {
    fs.rmSync(tmp, { force: true, recursive: true })
  }
}
export async function manageHosts(args) {
  const [action, ...names] = args.filter((v) => v !== '--json')
  const current = profile()
  if (action === 'list' && !names.length) {
    console.log(JSON.stringify(current))
    return true
  }
  check(
    ['use', 'remove'].includes(action) && names.length,
    'stu host use PACKAGE... | remove ID... | list',
  )
  const before = json(join(base, 'dist/catalog.json'), {})
  const active = withHosts(before, current)
  const added = action === 'use' ? await Promise.all(names.map(stage)) : []
  const changed = added.length ? added.map((r) => r.id) : names
  check(new Set(changed).size === changed.length, 'Duplicate host')
  if (!added.length)
    check(
      names.every((id) => current.some((r) => r.id === id)),
      'Unknown host',
    )
  const slots = new Set(
    added.map((r) => json(join(hostRoot(), r.hash, 'manifest.json')).server.replaces).filter(Boolean),
  )
  const next = [
    ...current.filter((r) => !changed.includes(r.id) && !slots.has(active[r.id].server.replaces)),
    ...added,
  ]
  const candidate = withHosts(before, next)
  const plan = Object.values(candidate)
    .filter(hostRecord)
    .map((m) => [hostRecord(m).packageName, m.id, m.permissions, m.server, hostRecord(m).hash])
  const details = [
    'GLOBAL HOST CHANGE. In-process code can read all user data and control future authorization. Restart all sessions.',
    JSON.stringify({ action, names, previous: current.map((r) => r.id), plan }),
  ]
  await approve(base, details, true, {
    host: true,
    digest: hash(JSON.stringify([current, next])),
    async persist() {
      for (const meta of Object.values(candidate).filter(hostRecord)) {
        if (added.some((rec) => rec.id === meta.id)) {
          const module = await pinnedModule(meta)
          if (meta.server.verifier) check(typeof module.verify === 'function'&&typeof module.capabilities==='function', 'Invalid verifier')
          await module.prepareHost?.()
        }
      }
      for (const meta of Object.values(candidate).filter(hostRecord)) {
        const r = hostRecord(meta)
        check(digest(r.path) === r.hash, 'Build changed during authorization')
      }
      saveProfile(next, current)
    },
  })
  console.log(JSON.stringify(next))
  return true
}
