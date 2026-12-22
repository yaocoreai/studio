import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { check, idPattern, valid } from '../contracts/index.mjs'
import { installedFormat, viewAssets } from '../contracts/project.mjs'
import { base } from '../services/environment.mjs'
import { inside } from '../services/files.mjs'

export function createPlugin(id, parent = '.') {
  check(idPattern.test(id) && id.length <= 32, "Use a plugin ID starting with a lowercase letter, up to 32 characters")
  const dir = resolve(parent, id)
  fs.mkdirSync(dir)
  const write = (file, value) =>
    fs.writeFileSync(join(dir, file), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
  const version = '1.0.0'
  const suffix = '.' + id
  const match = { dir: true, extensions: [suffix] }
  write('package.json', {
    name: 'studio-plugin-' + id,
    version,
    files: ['plugin.json', 'view.js'],
    studio: { type: 'plugin', manifest: 'plugin.json' },
    scripts: { build: 'studio plugin build', typecheck: 'tsc --noEmit' },
    devDependencies: {
      typescript: '^5.9.3',
      '@types/react': '^19',
      '@types/react-dom': '^19',
      esbuild: '^0.28.2',
      react: '^19.0.0',
      'react-dom': '^19.0.0',
    },
  })
  fs.cpSync(join(base, 'dist/plugin-types'), join(dir, 'types'), { recursive: true })
  write('tsconfig.json', {
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'bundler',
      jsx: 'react-jsx',
      strict: true,
      skipLibCheck: true,
      resolveJsonModule: true,
      paths: { '@studio/sdk': ['./types/sdk/index.d.ts'], '@studio/ui': ['./types/ui/index.d.ts'] },
    },
  })
  write('plugin.json', {
    id,
    version,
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
  })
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
  check(inside(dir, file) && fs.realpathSync(file) === file, "Entry must be inside the plugin directory")
  const stat = fs.lstatSync(file)
  check(stat.isFile() && stat.nlink === 1 && stat.size <= 64 * 1024 * 1024, 'Invalid plugin entry')
  return file
}

export function bundleInputs(dir, meta) {
  check(meta.entry && /^[\w-]+\.js$/.test(meta.viewBundle), "Both entry and viewBundle are required")
  const input = sourceFile(dir, meta.entry)
  const assets = new Map(
    viewAssets(meta).map((name) => [name, sourceFile(dir, meta.assets[name].entry)]),
  )
  const sources = new Set([
    input,
    ...assets.values(),
    ...[meta.host, meta.view, meta.viewScript].filter(Boolean).map((name) => join(dir, name)),
  ])
  for (const name of [...assets.keys(), meta.viewBundle]) {
    const file = join(dir, name)
    const stat = fs.lstatSync(file, { throwIfNoEntry: false })
    check(!stat || (stat.isFile() && stat.nlink === 1 && !sources.has(file)), "Build output conflicts with entry")
  }
  return { input, assets }
}

export async function buildPlugin(directory, target, manifest) {
  const dir = fs.realpathSync(directory)
  const meta =
    manifest ?? valid(JSON.parse(fs.readFileSync(join(dir, 'plugin.json'), 'utf8')), 'plugin')
  installedFormat(meta)
  const { input, assets } = bundleInputs(dir, meta)
  const require = createRequire(join(dir, 'package.json'))
  const { build } = require('esbuild')
  const sdk = join(base, 'dist/plugin-sdk')
  const options = {
    bundle: true,
    external: ['/monaco/monaco.js'],
    minify: true,
    write: false,
    target: 'es2022',
    jsx: 'automatic',
    alias: {
      '@studio/sdk': join(sdk, 'sdk.js'),
      '@studio/ui': join(sdk, 'ui.js'),
      react: require.resolve('react'),
      'react-dom': require.resolve('react-dom'),
      'react/jsx-runtime': require.resolve('react/jsx-runtime'),
      'react-dom/client': require.resolve('react-dom/client'),
    },
    define: { 'process.env.NODE_ENV': '"production"' },
  }
  const outputs = new Map()
  for (const [name, file] of assets)
    outputs.set(name, await build({ ...options, entryPoints: [file] }))
  outputs.set(
    meta.viewBundle,
    await build({
      ...options,
      format: 'esm',
      stdin: {
        resolveDir: dir,
        contents:
          'import rows from ' +
          JSON.stringify(input) +
          ';import {start} from ' +
          JSON.stringify(join(sdk, 'runtime.js')) +
          ';start(' +
          JSON.stringify(meta.id) +
          ', rows)',
      },
    }),
  )
  for (const [name, result] of outputs)
    fs.writeFileSync(join(target ?? dir, name), result.outputFiles[0].contents)
}
