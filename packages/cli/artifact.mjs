import { packageMeta } from '../contracts/package.mjs'
import { execFileSync } from 'node:child_process'
import { resources, verifyResources } from '../services/extension-resources.mjs'
import fs from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { createRequire } from 'node:module'
import { Script } from 'node:vm'
import { check, valid, idPattern } from '../contracts/index.mjs'
import { installedFormat, viewAssets } from '../contracts/project.mjs'
import { json } from '../services/files.mjs'
import { base, digest } from '../services/environment.mjs'
import { sourceFile, buildPlugin, viewDependencies } from './plugin.mjs'

export function createExtension(id, ui = false) {
  check(idPattern.test(id) && id !== 'studio', 'Invalid extension ID')
  fs.mkdirSync(id)
  const put = (name, data) =>
    fs.writeFileSync(join(id, name), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
  const pkg = {
    name: 'studio-extension-' + id,
    ...(ui
      ? {
          devDependencies: json(join(base, 'dist/plugin-types/dependencies.json')),
          scripts: { typecheck: 'tsc --noEmit' },
        }
      : {}),
    version: '1.0.0',
    studio: { id, type: 'plugin', apiVersion: 1, title: id },
  }
  if (!ui) return put('package.json', pkg)
  if (ui === 'dom' || ui === 'tab') {
    const tab = ui === 'tab'
    const types = join(base, 'dist/plugin-types')
    for (const entry of [
      'sdk/core',
      'sdk/dom',
      'sdk/overlay',
      'sdk/embed-runtime',
      'sdk/preview',
      'sdk/files',
      'sdk/file-events',
      'sdk/subscriptions',
      'sdk/visibility',
      'sdk/server',
      'contracts/links',
      'contracts/uri',
    ]) {
      const name = entry + (entry.startsWith('contracts/') ? '.d.mts' : '.d.ts')
      fs.cpSync(join(types, name), join(id, 'types', name))
    }
    put('package.json', {
      ...pkg,
      type: 'module',
      devDependencies: { typescript: pkg.devDependencies.typescript },
      studio: {
        ...pkg.studio,
        adapter: 'dom',
        entry: 'index.ts',
        viewBundle: 'view.js',
        contributes: { slots: tab ? [
          { slot: 'layout.navigation', id, title: id },
          { slot: 'layout.content', id, render: true },
        ] : [{ slot: 'dashboard.widgets', id, title: id, render: true }] },
      },
    })
    put('tsconfig.json', {
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'bundler',
        strict: true,
        types: [],
        paths: { '@studio/sdk': ['./types/sdk/core.d.ts'], '@studio/sdk/*': ['./types/sdk/*'] },
      },
      exclude: ['node_modules', 'build'],
    })
    fs.writeFileSync(
      join(id, 'index.ts'),
      tab ? `import type { View } from '@studio/sdk/dom'

export default [{
  slot: 'layout.content',
  id: '${id}',
  mount(element) {
    const heading = document.createElement('h1')
    heading.textContent = '${id}'
    heading.style.padding = '24px'
    element.append(heading)
  }
}] satisfies View[]
` : `import type { View } from '@studio/sdk/dom'

export default [{
  slot: 'dashboard.widgets',
  id: '${id}',
  mount(element, { signal }) {
    const button = document.createElement('button')
    button.textContent = '${id}'
    button.addEventListener('click', () => { button.textContent = 'Ready' }, { signal })
    element.append(button)
  }
}] satisfies View[]
`,
    )
    return
  }
  fs.cpSync(join(base, 'dist/plugin-types'), join(id, 'types'), {
    recursive: true,
    filter: (path) => !path.endsWith('/services.d.ts'),
  })
  put('tsconfig.json', {
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'bundler',
      jsx: 'react-jsx',
      strict: true,
      types: ['react', 'react-dom'],
      typeRoots: ['./node_modules/@types', './types/peers/@types', './types/peers'],
      skipLibCheck: false,
      paths: {
        '@studio/sdk/server': ['./types/sdk/server.d.ts'],
        '@studio/sdk/react': ['./types/sdk/index.d.ts'],
        '@studio/sdk': ['./types/sdk/core.d.ts'],
        '@studio/sdk/*': ['./types/sdk/*'],
        '@studio/ui': ['./types/ui/index.d.ts'],
      },
    },
    exclude: ['build', 'node_modules', 'types/peers'],
  })
  put('package.json', {
    ...pkg,
    studio: {
      ...pkg.studio,
      entry: 'index.tsx',
      viewBundle: 'view.js',
      contributes: { slots: [{ slot: 'shell.root', id, render: true }] },
    },
  })
  fs.writeFileSync(
    join(id, 'index.tsx'),
    `import {useStudio} from '@studio/sdk/react'
import {Button} from '@studio/ui'

function Shell() {
  const studio = useStudio()
  return <main><Button onClick={() => studio.reload()}>${id}</Button></main>
}

export default [{slot:'shell.root',id:'${id}',view:Shell}]
`,
    { flag: 'wx' },
  )
}

export function manifest(dir, servers = []) {
  const pkg = json(join(dir, 'package.json'))
  const meta = valid(packageMeta(pkg), 'plugin')
  check(
    pkg?.studio?.type === 'plugin' &&
      !Object.hasOwn(pkg.studio, 'manifest') &&
      typeof pkg.name === 'string' &&
      pkg.name &&
      pkg.version === meta.version,
    'Package and manifest mismatch',
  )
  check(meta.runtime !== 'server' || !servers.includes(meta.id), 'Workers cannot be in-process providers')
  installedFormat(meta, servers.includes(meta.id))
  check(
    servers.includes(meta.id) ||
      meta.runtime === 'server' ||
      (!meta.server && !meta.provides?.some((s) => s.runtime === 'server')),
    'Use a signed distribution for this build path. For npm packages use runtime "host" with stu host use or runtime "server" with worker approval.',
  )
  check(!meta.requires?.includes(meta.id), 'Self dependency')
  check(meta.viewBundle || (!meta.entry && !viewAssets(meta).length), 'Missing viewBundle')
  const chunks = pkg.studio.chunks ?? []
  check(
    Array.isArray(chunks) &&
      chunks.every((n) => typeof n === 'string' && /^chunk-[A-Z0-9]{8}\.js$/.test(n)),
    'Invalid view chunks',
  )
  return { pkg, meta, servers }
}

export function verifyArtifact(dir, servers = []) {
  const { meta, pkg } = manifest(dir, servers)
  const expected = new Set([
    'package.json',
    ...(meta.runtime === 'server' ? [meta.server.entry] : []),
    ...(meta.mount ? [meta.mount.entry] : []),
    ...resources(meta),
    ...(pkg.studio.chunks ?? []),
    ...(meta.viewStyles === true ? ['view.css'] : []),
    ...viewAssets(meta),
    ...[meta.host, meta.view, meta.viewScript, meta.viewBundle].filter(Boolean),
  ])
  let size = 0
  for (const name of expected) {
    const path = sourceFile(dir, name)
    size += fs.statSync(path).size
    check(size <= 64 * 1024 * 1024, 'Package too large')
    if (name === meta.host || name === meta.viewScript)
      new Script('"use strict";\n' + fs.readFileSync(path, 'utf8'), { filename: name })
  }
  verifyResources(dir, meta)
  const hash = digest(dir)
  for (const name of fs.readdirSync(dir, { recursive: true }))
    check(
      expected.has(name.split(sep).join('/')) || fs.statSync(join(dir, name)).isDirectory(),
      'Unexpected file: ' + name,
    )
  return { meta, pkg, hash }
}

// Both development and release builds consume this exact allowlist.
export async function compileArtifact(dir, target, descriptor = manifest(dir), options = {}) {
  const { pkg, meta } = descriptor
  if (pkg.studio.compiled === true) {
    verifyArtifact(dir, descriptor.servers)
    fs.cpSync(dir, target, { recursive: true })
    return verifyArtifact(target, descriptor.servers)
  }
  const put = (name, data) => {
    fs.mkdirSync(dirname(join(target, name)), { recursive: true })
    fs.writeFileSync(join(target, name), data, { flag: 'wx' })
  }
  const output = structuredClone(meta)
  const registration = pkg.studio.registration === true
  let activation
  if (registration)
    activation = await (await import('./registration.mjs')).registration(dir, output)
  const view =
    meta.viewBundle &&
    (await buildPlugin(dir, target, meta, {
      product: descriptor.servers?.includes(meta.id),
      registration,
      sdk: options.sdk,
    }))
  if (pkg.studio.styles !== undefined) {
    const folder = pkg.studio.styles
    check(
      meta.viewBundle && typeof folder === 'string' && /^[\w-]+(?:\/[\w-]+)*$/.test(folder),
      'Invalid view styles',
    )
    const root = join(dir, folder)
    check(
      fs.realpathSync(root) === root && fs.statSync(root).isDirectory(),
      'Invalid style directory',
    )
    const require = createRequire(join(dir, 'package.json'))
    const cli = join(dirname(require.resolve('@tailwindcss/cli/package.json')), 'dist/index.mjs')
    const theme = resolve(options.sdk ?? join(base, 'dist/plugin-sdk'), 'theme.css')
    const css = execFileSync(process.execPath, [cli, '-i', '-', '--minify'], {
      cwd: dir,
      stdio: ['pipe', 'pipe', 'pipe'],
      input: `@reference "tailwindcss"; @reference ${JSON.stringify(theme)}; @layer utilities { @tailwind utilities; } @source "./${folder}";`,
    })
    put('view.css', css)
    output.viewStyles = true
  }
  const studio = {
    type: 'plugin',
    compiled: true,
    chunks: view?.chunks ?? [],
  }
  delete output.entry
  if (output.assets)
    output.assets = Object.fromEntries(viewAssets(meta).map((name) => [name, { entry: name }]))
  for (const name of new Set([meta.view, meta.viewScript, ...resources(meta)].filter(Boolean)))
    put(name, fs.readFileSync(sourceFile(dir, name)))
  if (meta.runtime === 'server' || meta.mount) {
    const entry = meta.mount?.entry ?? meta.server.entry
    const { build } = viewDependencies(dir).load('esbuild')
    const bundle = await build({
      absWorkingDir: dir,
      entryPoints: [sourceFile(dir, entry)],
      platform: 'node',
      // Resolve host APIs in the installed worker, never bake the build machine's paths into packages.
      external: ['esbuild', '@studio/sdk/server'],
      bundle: true,
      write: false,
      format: 'esm',
      target: 'node24',
      banner: {
        js: 'import {createRequire as __createRequire} from "node:module";const require=__createRequire(import.meta.url);',
      },
    })
    put(entry, bundle.outputFiles[0].contents)
  }
  if (activation && meta.host) {
    output.host = 'activation.js'
    put(output.host, activation)
  } else if (meta.host) {
    const file = sourceFile(dir, meta.host)
    if (meta.host.endsWith('.mjs')) {
      const { build } = viewDependencies(dir).load('esbuild')
      const result = await build({
        entryPoints: [file],
        bundle: true,
        platform: 'neutral',
        format: 'iife',
        globalName: 'studioModule',
        write: false,
      })
      put(
        meta.host,
        result.outputFiles[0].text +
          '\nasync function execute(req,ctx){if(req.kind==="lifecycle")return studioModule[req.command]?.(ctx);return studioModule.execute(req,ctx)}',
      )
      output.lifecycle = { activate: 'activate', deactivate: 'deactivate' }
    } else put(meta.host, fs.readFileSync(file))
  }
  delete output.version
  put(
    'package.json',
    JSON.stringify(
      { name: pkg.name, version: pkg.version, studio: { ...output, ...studio } },
      null,
      2,
    ),
  )
  return { ...verifyArtifact(target, descriptor.servers), metafile: view?.metafile }
}
