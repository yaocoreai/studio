import {packageMeta} from '../contracts/package.mjs'
import { localize } from './localize.mjs'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { basename, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { check, idPattern, valid } from '../contracts/index.mjs'
import { installedFormat, viewAssets } from '../contracts/project.mjs'
import { base } from '../services/environment.mjs'
import { inside } from '../services/files.mjs'

import { buildLoader, prepareHint } from './toolchain.mjs'
const peers = ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client']

function available(loader, name) {
  if (!loader) return false
  try {
    loader.resolve(name)
    return true
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error
    return false
  }
}

// Dry runs resolve paths only. Never retry a failing local module with another version.
export function viewDependencies(dir) {
  const local = createRequire(join(dir, 'package.json'))
  // Keep React, JSX and the renderer together, including SDK imports.
  let cached
  const shared = () => (cached ??= buildLoader(false) ?? null)
  const projectReact = peers.some(name => available(local, name))
  const react = () => projectReact ? local : shared()
  const tool = name => available(local, name) ? local : shared()
  return {
    aliases() {
      const loader = react()
      check(loader, prepareHint)
      return Object.fromEntries(peers.map(name => [name, loader.resolve(name)]))
    },
    load(name) {
      const loader = tool(name)
      check(loader, prepareHint)
      return loader(name)
    },
    missing: (dom = false) => [
      ...(dom ? [] : peers.filter(name => !available(react(), name))),
      ...(dom ? ['esbuild'] : ['esbuild', 'typescript']).filter(name => !available(tool(name), name)),
    ],
  }
}

export function createPlugin(id, parent = '.') {
  check(
    idPattern.test(id) && id !== 'studio' && id.length <= 32,
    'Use a plugin ID starting with a lowercase letter, up to 32 characters',
  )
  const dir = resolve(parent, id)
  fs.mkdirSync(dir)
  const write = (file, value) =>
    fs.writeFileSync(join(dir, file), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
  fs.writeFileSync(join(dir, '.gitignore'), 'node_modules/\nbuild/\ndist/\n*.tgz\n*.log\n.DS_Store\n.env\n.env.*\n', { flag: 'wx' })
  const version = '1.0.0'
  const suffix = '.' + id
  const match = { dir: true, extensions: [suffix] }
  const pkg = {
    name: 'studio-plugin-' + id,
    version,
    files: ['view.js', 'skill/'],
    scripts: { build: 'studio extension build .', typecheck: 'tsc --noEmit' },
    devDependencies: {
      typescript: '^5.9.3',
      '@types/react': '^19',
      '@types/react-dom': '^19',
      esbuild: '^0.28.2',
      react: '^19.0.0',
      'react-dom': '^19.0.0',
    },
  }
  fs.cpSync(join(base, 'dist/plugin-types'), join(dir, 'types'), { recursive: true })
  write('tsconfig.json', {
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'bundler',
      jsx: 'react-jsx',
      strict: true,
      skipLibCheck: true,
      types: ['react', 'react-dom'],
      typeRoots: ['./node_modules/@types', './types/peers/@types', './types/peers'],
      resolveJsonModule: true,
      paths: { '@studio/sdk/react': ['./types/sdk/index.d.ts'], '@studio/sdk':['./types/sdk/core.d.ts'], '@studio/sdk/*':['./types/sdk/*'], '@studio/ui': ['./types/ui/index.d.ts'] },
    },
    exclude: ['build', 'node_modules', 'types/peers'],
  })
  fs.mkdirSync(join(dir, 'skill'))
  fs.writeFileSync(join(dir, 'skill/SKILL.md'), `---
name: ${id}
description: Inspect and edit .${id} projects using the ${id} plugin.
---

Use Studio to open the .${id} directory. Read index.md before editing.
Preserve other resources and check the revision before saving.
`, { flag: 'wx' })
  write('package.json', {...pkg, studio:{
    skill: 'skill/SKILL.md',
    id,
    title: id,
    apiVersion: 1,
    type: 'plugin',
    entry: 'index.tsx',
    viewBundle: 'view.js',
    permissions: ['read', 'write'],
    exposes: {
      settings: [
        {
          key: 'showTitle',
          title: 'Show project title',
          type: 'boolean',
          default: true,
          access: 'readwrite',
        },
      ],
    },
    services: ['list', 'read', 'save', 'watch', 'pack', 'unpack'],
    portable: { extension: suffix, entry: 'index.md' },
    contributes: {
      slots: [
        {
          slot: 'project.types',
          id,
          match,
          template: { 'index.md': '# ' + id + '\n', 'info.json': { id: '$id', title: '$title' } },
        },
        { slot: 'project.templates', id, title: id, suffix },
        { slot: 'resource.views', id, title: id, match, render: true, order: -10 },
      ],
    },
  }})
  fs.copyFileSync(
    join(base, 'packages/cli/project-template.txt'),
    join(dir, 'index.tsx'),
    fs.constants.COPYFILE_EXCL,
  )
}

// Validate the declared inputs without loading any project dependencies.
export function sourceFile(dir, name) {
  check(typeof name === 'string' && name.length > 0, 'Invalid plugin entry')
  const file = resolve(dir, name)
  check(
    inside(dir, file) && fs.realpathSync(file) === file,
    'Entry must be inside the plugin directory',
  )
  const stat = fs.lstatSync(file)
  check(stat.isFile() && stat.nlink === 1 && stat.size <= 64 * 1024 * 1024, 'Invalid plugin entry')
  return file
}

export function bundleInputs(dir, meta) {
  check(
    meta.entry && /^[\w-]+\.js$/.test(meta.viewBundle),
    'Both entry and viewBundle are required',
  )
  const input = sourceFile(dir, meta.entry)
  const assets = new Map(
    viewAssets(meta).map((name) => [
      name,
      meta.assets[name].module
        ? createRequire(join(dir, 'package.json')).resolve(meta.assets[name].module)
        : sourceFile(dir, meta.assets[name].entry),
    ]),
  )
  const sources = new Set([
    input,
    ...assets.values(),
    ...[meta.host, meta.server?.entry, meta.mount?.entry, meta.view, meta.viewScript].filter(Boolean).map((name) => join(dir, name)),
  ])
  for (const name of [...assets.keys(), meta.viewBundle]) {
    const file = join(dir, name)
    const stat = fs.lstatSync(file, { throwIfNoEntry: false })
    check(
      !stat || (stat.isFile() && stat.nlink === 1 && !sources.has(file)),
      'Build output conflicts with entry',
    )
  }
  return { input, assets }
}

export async function buildPlugin(directory, target, manifest, optionsForBuild = {}) {
  const dir = fs.realpathSync(directory)
  const meta =
    manifest ?? valid(packageMeta(JSON.parse(fs.readFileSync(join(dir, 'package.json'), 'utf8'))), 'plugin')
  installedFormat(meta, optionsForBuild.product === true)
  const { input, assets } = bundleInputs(dir, meta)
  const local = createRequire(join(dir, 'package.json'))
  const deps = viewDependencies(dir)
  const { build } = deps.load('esbuild')
  const sdk = resolve(optionsForBuild.sdk ?? join(base, 'dist/plugin-sdk'))
  const options = {
    bundle: true,
    external: ['/monaco/monaco.js'],
    minify: true,
    write: false,
    target: 'es2022',
    jsx: 'automatic',
    alias: {
      '@studio/sdk': join(sdk, 'core.js'),
      '@studio/sdk/core': join(sdk, 'core.js'),
      '@studio/sdk/dom': join(sdk, 'dom.js'),
      ...(meta.adapter !== 'dom' ? {
        '@studio/sdk/react': join(sdk, 'sdk.js'),
        '@studio/ui': join(sdk, 'ui.js'),
        ...deps.aliases(),
      } : {}),
    },
    define: { 'process.env.NODE_ENV': '"production"' },
  }
  const outputs = new Map()
  for (const [name, file] of assets)
    if (meta.assets[name].module) {
      check(
        /^(?:@[\w-]+\/)?[\w-]+(?:\/[\w.-]+)*\.m?js$/.test(meta.assets[name].module) &&
          !meta.assets[name].module.includes('..'),
        'Invalid asset module',
      )
      fs.copyFileSync(file, join(target ?? dir, name))
    } else outputs.set(name, await build({ ...options, entryPoints: [file] }))
  outputs.set(
    meta.viewBundle,
    await build({
      ...options,
      format: 'esm',
      ...(optionsForBuild.registration
        ? {
            plugins: [...(meta.adapter==='dom'?[]:[localize(dir, deps.load('typescript'))]), {
              name: 'mdx',
              setup(build) {
                build.onLoad({ filter: /\.mdx$/ }, async ({ path }) => {
                  const { compile } = await import(pathToFileURL(local.resolve('@mdx-js/mdx')))
                  const source = fs.readFileSync(path, 'utf8')
                  return { contents: String(await compile({ value: source, path })), loader: 'js' }
                })
              },
            }],
            splitting: true,
            outdir: resolve(target),
            entryNames: meta.viewBundle.slice(0, -3),
            chunkNames: 'chunk-[hash]',
          }
        : {}),
      metafile: true,
      stdin: {
        resolveDir: dir,
        contents:
          'import rows from ' +
          JSON.stringify(input) +
          ';import {start} from ' +
          JSON.stringify(join(sdk, meta.adapter === 'dom' ? 'dom.js' : 'runtime.js')) +
          ';start(' +
          JSON.stringify(meta.id) +
          ', rows)',
      },
    }),
  )
  const chunks = []
  for (const [name, result] of outputs) {
    for (const file of result.outputFiles) {
      const out = basename(file.path)
      if (out !== name && out !== '<stdout>') {
        check(/^chunk-[A-Z0-9]{8}\.js$/.test(out), 'Unexpected view output: ' + out)
        chunks.push(out)
      }
      fs.writeFileSync(join(target ?? dir, out === '<stdout>' ? name : out), file.contents)
    }
  }
  return { chunks, metafile: outputs.get(meta.viewBundle).metafile }
}
