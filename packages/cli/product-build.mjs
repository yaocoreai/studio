import fs from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { join, dirname, relative } from 'node:path'
import { check, idPattern } from '../contracts/index.mjs'
import { inside, json } from '../services/files.mjs'
import { sourceFile } from './plugin.mjs'

// Preserve npm's installed layout, including nested versions and platform-specific
// optional packages. Never execute package code or resolve from NODE_PATH.
export function stageDependencies(
  source,
  destination,
  root,
  dependencies,
  optionalDependencies = {},
) {
  const installed = new Map()
  const lookup = new Map([
    [source, destination],
    [root, destination],
  ])
  function copy(name, from, optional) {
    check(
      /^(?:@[a-z0-9_.-]+\/)?[a-z0-9_][a-z0-9_.-]*$/i.test(name) &&
        !name.startsWith('@../') &&
        !name.startsWith('@./'),
      'Invalid dependency: ' + name,
    )
    for (let dir = from; inside(root, dir); dir = dirname(dir)) {
      const pkg = join(dir, 'node_modules', name)
      if (!fs.existsSync(pkg)) {
        if (dir === root) break
        continue
      }
      check(
        fs.realpathSync(pkg) === pkg && fs.statSync(pkg).isDirectory(),
        'Linked runtime dependency: ' + name,
      )
      if (installed.has(pkg)) return
      const parent = lookup.get(dir)
      check(parent, 'Unexpected dependency location: ' + name)
      const out = join(parent, 'node_modules', name)
      check(!fs.existsSync(out), 'Conflicting dependency: ' + name)
      const meta = json(sourceFile(pkg, 'package.json'))
      check(typeof meta.version === 'string', 'Missing dependency version: ' + name)
      fs.cpSync(pkg, out, {
        recursive: true,
        filter(file) {
          const path = relative(pkg, file)
          if (
            path
              .split(/[\\/]/)
              .some(
                (p) =>
                  ['node_modules', '.git', '.npmrc', '.env'].includes(p) || p.startsWith('.env.'),
              )
          )
            return false
          const stat = fs.lstatSync(file)
          check(
            stat.isFile() || stat.isDirectory(),
            'Invalid dependency file: ' + name + '/' + path,
          )
          return true
        },
      })
      installed.set(pkg, out)
      lookup.set(pkg, out)
      const optionalNames = meta.optionalDependencies ?? {}
      for (const dep of Object.keys({
        ...meta.dependencies,
        ...meta.peerDependencies,
        ...optionalNames,
      }))
        copy(
          dep,
          pkg,
          Object.hasOwn(optionalNames, dep) || meta.peerDependenciesMeta?.[dep]?.optional === true,
        )
      return
    }
    check(optional, 'Missing runtime dependency: ' + name + ' (run npm install)')
  }
  for (const name of Object.keys({ ...dependencies, ...optionalDependencies }))
    copy(name, source, Object.hasOwn(optionalDependencies, name))
}

// Both the default preset and standalone distributions stage the same server tree.
export async function stageProvider({ source, root, output, id }) {
  check(idPattern.test(id), 'Invalid server owner')
  source = fs.realpathSync(source)
  root = fs.realpathSync(root)
  if (!inside(root, source)) root = source
  const pkg = json(sourceFile(source, 'package.json'))
  const entries = {}
  if (pkg.studio?.serverServices) entries['.public'] = pkg.studio.serverServices
  if (pkg.studio?.serverEntry || !entries['.public']) entries[''] = pkg.studio?.serverEntry ?? 'server.mjs'
  const dependencies = { ...pkg.dependencies, ...pkg.optionalDependencies }
  const assets = pkg.studio?.serverFiles ?? []
  check(
    Array.isArray(assets) &&
      assets.every(
        (x) =>
          typeof x === 'string' &&
          /^[\w.-]+(?:\/[\w.-]+)*$/.test(x) &&
          !x
            .split('/')
            .some((p) => p.startsWith('.') || p === 'node_modules' || p === 'package.json'),
      ),
    'Invalid server files',
  )
  const folder = join(output, id)
  fs.mkdirSync(output, { recursive: true })
  const isolated = assets.length || Object.keys(dependencies).length
  if (isolated) {
    fs.mkdirSync(folder)
    stageDependencies(source, folder, root, dependencies, pkg.optionalDependencies)
    for (const asset of assets) {
      const file = sourceFile(source, asset)
      const dest = join(folder, asset)
      fs.mkdirSync(dirname(dest), { recursive: true })
      fs.copyFileSync(file, dest, fs.constants.COPYFILE_EXCL)
    }
  }
  for (const [suffix, input] of Object.entries(entries)) {
    const entry = sourceFile(source, input)
    const file = join(output, id + suffix + '.mjs')
    const target = isolated ? join(folder, suffix ? 'public.mjs' : 'server.mjs') : file
    check(!fs.existsSync(target), 'Conflicting server file: ' + input)
    if (pkg.studio?.serverEntry || pkg.studio?.serverServices) {
      const { build } = createRequire(join(source, 'package.json'))('esbuild')
      await build({
        entryPoints: [entry],
        outfile: target,
        platform: 'node',
        format: 'esm',
        bundle: true,
        packages: 'external',
        define: { 'import.meta.studioEmbedPath': JSON.stringify(isolated ? '../../embed.js' : '../embed.js') },
        alias: {
          '@studio/sdk/server': fileURLToPath(new URL('../sdk/server.mjs', import.meta.url)),
        },
      })
    } else fs.copyFileSync(entry, target, fs.constants.COPYFILE_EXCL)
    if (isolated)
      fs.writeFileSync(
        file,
        "export * from './" + id + '/' + (suffix ? 'public' : 'server') + ".mjs'\n",
        { flag: 'wx' },
      )
  }
  if (entries['.public']) {
    const file = join(output, id + '.mjs')
    fs.appendFileSync(file, "\nexport {execute} from './" + id + ".public.mjs'\n")
  }
}
