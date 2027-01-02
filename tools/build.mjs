import {packageMeta} from '../packages/contracts/package.mjs'
import { digest } from '../packages/services/extension-store.mjs'
import { stageProvider } from '../packages/cli/product-build.mjs'
import { cliText } from '../packages/services/language.mjs'
import { cached, changes, inputs, plan, remember } from './build-plan.mjs'
import { join, dirname } from 'node:path'
import fs from 'node:fs'
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { declarations } from '../packages/cli/types.mjs'
import { descriptor } from '../packages/contracts/descriptors.mjs'
import { manifest, compileArtifact } from '../packages/cli/artifact.mjs'
import { valid } from '../packages/contracts/index.mjs'
const coreOnly = process.argv.includes('--core') || !fs.existsSync('plugins')
const customUI = process.argv.indexOf('--ui-provider')
const provider = customUI < 0 ? null : (await import('./ui-provider.mjs')).uiProvider(process.argv[customUI + 1])
const snapshot = inputs(coreOnly)
const previous = !provider && !coreOnly && process.argv.includes('--incremental') && cached()
const changed = previous ? changes(previous.inputs, snapshot) : []
const graph = previous?.graph || {}
const work = plan(changed, !previous, graph)
const sources = (metafile) =>
  Object.keys(metafile.inputs).filter((path) => path.startsWith('packages/'))
async function waitForPublish(restart) {
  if (!process.send) return
  await new Promise((resolve, reject) => {
    const canceled = () => reject(Error('Development launcher disconnected'))
    if (!process.connected) return canceled()
    process.once('disconnect', canceled)
    process.once('message', (message) => {
      process.off('disconnect', canceled)
      if (message === 'publish' && process.connected) resolve()
      else canceled()
    })
    process.send({ ready: true, restart }, (error) => {
      if (error) canceled()
    })
  })
}
const reload = process.argv.includes('--restart-server')
if (previous && !changed.length) {
  if (reload) await waitForPublish(true)
  console.log(cliText('Build cache valid, skipping build'))
} else {
  fs.mkdirSync('node_modules/.cache/studio', { recursive: true })
  const output = fs.mkdtempSync('node_modules/.cache/studio/build-')
  try {
    await compileChanges(output)
    await waitForPublish(reload || work.restart)
    if (coreOnly) {
      const dest = 'studio-core'
      if (fs.existsSync(dest)) throw Error('Output exists: ' + dest)
      fs.mkdirSync(dest)
      const { copyModules } = await import('../packages/cli/distribution-files.mjs')
      copyModules(dest)
      fs.copyFileSync('packages/cli/kit.md', join(dest, 'README.md'))
      if (fs.existsSync('examples/independent'))
        fs.cpSync('examples/independent', join(dest, 'examples/independent'), {
          recursive: true,
          filter: (file) => !file.split('/').includes('node_modules'),
        })
      fs.cpSync(output, join(dest, 'dist'), { recursive: true })
      for (const name of ['packages', 'languages'])
        fs.cpSync(name, join(dest, name), {
          recursive: true,
          filter: (file) =>
            !file.includes('node_modules') &&
            (fs.statSync(file).isDirectory() ||
              name === 'languages' ||
              file.endsWith('.mjs') || file.includes('cli/guides/') ||
              /cli\/project-template.txt$/.test(file)),
        })
      const { name, version, type, engines, bin, dependencies, devDependencies } = JSON.parse(
        fs.readFileSync('package.json'),
      )
      fs.writeFileSync(
        join(dest, 'package.json'),
        JSON.stringify(
          {
            name: name + '-core',
            version,
            type,
            engines,
            bin: Object.fromEntries(Object.entries(bin).filter(([, entry]) => entry === bin.studio)),
            studioToolchain: 'bundled',
            dependencies: {
              ...dependencies,
              ...Object.fromEntries(['esbuild', 'react', 'react-dom', 'typescript'].map(name => [name, devDependencies[name]])),
            },
          },
          null,
          2,
        ),
      )
    } else {
      publish(output)
      if (!provider) remember(snapshot, graph)
    }
  } finally {
    fs.rmSync(output, { recursive: true, force: true })
  }
}
async function compileChanges(output) {
  if (work.shared || changed.some((path) => /^packages\/(sdk|ui|core|runtime)\//.test(path))) {
    execFileSync(
      process.execPath,
      ['node_modules/typescript/bin/tsc', '-p', 'tools/plugin-types.json', '--outDir', output + '/plugin-types'],
      { stdio: 'inherit' },
    )
    const { generateDocs } = await import('./generate-docs.mjs')
    const packages = JSON.parse(fs.readFileSync('package-lock.json')).packages
    const types = join(output, 'plugin-types')
    fs.mkdirSync(join(types,'contracts'),{recursive:true})
    for (const file of ['uri.d.mts', 'mappings.d.mts', 'links.d.mts'])
      fs.copyFileSync(join('packages/contracts', file), join(types, 'contracts', file))
    fs.copyFileSync('packages/sdk/server.d.ts', join(types, 'sdk/server.d.ts'))
    const deps = new Set([
      'react',
      'react-dom',
      '@types/react',
      '@types/react-dom',
      'typescript',
      'esbuild',
    ])
    for (const file of fs.readdirSync(types, { recursive: true })) {
      if (!file.endsWith('.d.ts')) continue
      const source = fs.readFileSync(join(types, file), 'utf8')
      for (const [, name] of source.matchAll(/(?:from |import\()["']([^"']+)["']/g)) {
        if (!name.startsWith('.') && !name.startsWith('@studio/'))
          deps.add(
            name
              .split('/')
              .slice(0, name.startsWith('@') ? 2 : 1)
              .join('/'),
          )
      }
    }
    const dependencies = Object.fromEntries(
      [...deps].sort().map((name) => [name, packages['node_modules/' + name].version]),
    )
    generateDocs(output)
    fs.writeFileSync(join(types, 'dependencies.json'), JSON.stringify(dependencies, null, 2))
    await build({
      entryPoints: ['packages/sdk/core.ts','packages/sdk/dom.ts'],
      outdir: output + '/plugin-sdk', bundle:true, splitting:true, format:'esm', minify:true,target:'es2022'
    })
    await build({
      entryPoints: ['packages/sdk/embed-entry.ts'], outfile: output + '/embed.js',
      bundle: true, format: 'iife', minify: true, target: 'es2022',
      supported: { 'inline-script': true },
    })
    // Ship the browser SDK with one shared React context across all three entry points.
    await build({
      entryPoints: {
        sdk: 'packages/sdk/index.tsx',
        ui: provider ? 'studio:product-ui' : 'packages/ui/index.tsx',
        runtime: 'packages/runtime/index.tsx',
      },
      plugins: provider ? [provider] : [],
      outdir: output + '/plugin-sdk',
      bundle: true,
      splitting: true,
      format: 'esm',
      // CommonJS UI dependencies must resolve the same external React as ESM imports.
      banner: {
        js: 'import ReactPeer from "react"; const require = name => { if (name === "react") return ReactPeer; throw Error(name) }',
      },
      external: ['react', 'react-dom'],
      minify: true,
      target: 'es2022',
      define: { 'process.env.NODE_ENV': '"production"' },
    })
  }
  if (fs.existsSync(join(output, 'plugin-sdk')))
    fs.copyFileSync('packages/ui/shadcn/theme.css', join(output, 'plugin-sdk/theme.css'))
  if (work.full) await (await import('./monaco.mjs')).monaco(output + '/monaco')
  const ids = coreOnly ? [] : JSON.parse(fs.readFileSync('presets/default.json', 'utf8'))
  if (work.shared || work.styles) {
    if (!coreOnly && fs.existsSync('presets/product-logo.svg'))
      fs.copyFileSync('presets/product-logo.svg', output + '/product-logo.svg')
    fs.copyFileSync('packages/ui/shadcn/Geist-LICENSE.txt', output + '/Geist-LICENSE.txt')
    for (const family of ['sans', 'mono']) {
      const font = 'geist-' + family + '-latin.woff2'
      fs.copyFileSync('packages/ui/shadcn/' + font, output + '/' + font)
    }
  }
  const index = work.full ? {} : JSON.parse(fs.readFileSync('dist/catalog.json', 'utf8'))
  const views = work.shared || work.plugins.size > 0
  for (const id of Object.keys(index)) if (!ids.includes(id)) delete index[id]
  for (const id of ids) {
    const base = JSON.parse(fs.readFileSync('presets/sources.json', 'utf8'))[id] ?? 'plugins/' + id
    const m = packageMeta(JSON.parse(fs.readFileSync(base + '/package.json')))
    valid(m, 'plugin')
    if (m.id !== id) throw Error(id)
    if (
      m.runtime !== 'server' && (m.server ||
        JSON.parse(fs.readFileSync(base + '/package.json')).studio.serverServices ||
        m.provides?.some((s) => s.runtime === 'server')) &&
      (work.full || work.providers.has('*') || work.providers.has(id) || work.plugins.has(id))
    ) {
      console.log(cliText('Building service'), id)
      await stageProvider({
        source: base,
        root: process.cwd(),
        output: join(output, 'providers'),
        id,
      })
    }
    if (!work.shared && !work.plugins.has(id)) continue
    console.log(cliText('Building plugin'), id)
    const target = join(output, 'plugins', id)
    fs.mkdirSync(target, { recursive: true })
    const source = fs.realpathSync(base)
    const sdk = fs.existsSync(join(output, 'plugin-sdk'))
      ? join(output, 'plugin-sdk')
      : 'dist/plugin-sdk'
    const { meta, metafile } = await compileArtifact(source, target, manifest(source, m.runtime === 'server' ? [] : ids), { sdk })
    graph[id] = metafile ? sources(metafile) : []
    index[id] = { ...meta, contributions: meta.contributes?.slots ?? [] }
    if (meta.runtime === 'server')
      index[id].workerDigest = digest(target)
  }
  if (views) {
    fs.writeFileSync(output + '/catalog.json', JSON.stringify(index))
    if (!coreOnly) {
      const preset='presets/desktop.json'
      for(const id of fs.existsSync(preset)?JSON.parse(fs.readFileSync(preset)).clients:[]){
        const source=join('clients',id,'view')
        if(!fs.existsSync(source))continue
        const target=join(output,'clients',id)
        fs.mkdirSync(target,{recursive:true})
        const sdk=fs.existsSync(join(output,'plugin-sdk'))?join(output,'plugin-sdk'):'dist/plugin-sdk'
        await compileArtifact(fs.realpathSync(source),target,manifest(fs.realpathSync(source),ids),{sdk})
      }
      const verifier = ids.find((id) => index[id].server?.verifier)
      const product = {
        name: 'Studio',
        id: 'studio.default',
        version: JSON.parse(fs.readFileSync('package.json')).version,
      }
      fs.writeFileSync(
        join(output, 'distribution.json'),
        JSON.stringify(
          {
            product,
            toolchain: 'bundled',
            extensions: ids.map((id) => 'plugins/' + id),
            serverRoot: 'providers',
            servers: ids.filter(
              (id) => index[id].runtime !== 'server' && (index[id].server || index[id].provides?.some((s) => s.runtime === 'server')),
            ),
            verifier,
            defaults: {
              viewGrants: JSON.parse(fs.readFileSync('presets/view-grants.json')),
            },
          },
          null,
          2,
        ),
      )
    }
    fs.mkdirSync(output + '/plugin-types', { recursive: true })
    const catalog = Object.values(index).map(descriptor)
    fs.writeFileSync(output + '/plugin-types/services.d.ts', declarations(catalog))
    fs.writeFileSync(output + '/capabilities.json', JSON.stringify(catalog, null, 2))
  }
  if (work.shell) {
    const input = 'import {start} from "./packages/runtime/index.tsx";start()'
    const shell = await build({
      metafile: true,
      stdin: { contents: input, resolveDir: process.cwd(), loader: 'tsx' },
      bundle: true,
      format: 'esm',
      target: 'es2022',
      minify: true,
      outfile: output + '/app.js',
      define: { 'process.env.NODE_ENV': '"production"' },
    })
    graph['app.js'] = sources(shell.metafile)
  }
  if (work.styles) {
    const stylesheet = 'packages/ui/style.css'
    execFileSync(
      process.execPath,
      ['node_modules/@tailwindcss/cli/dist/index.mjs', '-i', stylesheet, '-o', output + '/style.css', '--minify'],
      { stdio: 'inherit' },
    )
  }
}

// Keep serving the previous bundles until every compiler has succeeded.
function publish(output) {
  // Replace complete owner trees so removing a dependency cannot leave it loadable.
  const providers = join(output, 'providers')
  if (work.full) {
    const old = output + '-previous'
    if (fs.existsSync('dist')) fs.renameSync('dist', old)
    try {
      fs.renameSync(output, 'dist')
    } catch (error) {
      if (fs.existsSync(old)) fs.renameSync(old, 'dist')
      throw error
    }
    fs.rmSync(old, { recursive: true, force: true })
    return
  }
  for (const id of new Set([...work.plugins, ...work.providers])) {
    if (id === '*') continue
    for (const suffix of ['', '.mjs', '.public.mjs'])
      fs.rmSync(join('dist/providers', id + suffix), { recursive: true, force: true })
  }
  if (fs.existsSync(providers)) {
    fs.mkdirSync('dist/providers', { recursive: true })
    for (const child of fs.readdirSync(providers, { withFileTypes: true })) {
      if (!child.isDirectory()) continue
      const dest = join('dist/providers', child.name)
      fs.rmSync(dest, { recursive: true, force: true })
      fs.renameSync(join(providers, child.name), dest)
    }
  }
  const peers = join(output, 'plugin-types/peers')
  if (fs.existsSync(peers)) {
    fs.rmSync('dist/plugin-types/peers', { recursive: true, force: true })
    fs.renameSync(peers, 'dist/plugin-types/peers')
  }
  const views = join(output, 'plugins')
  if (fs.existsSync(views)) {
    for (const id of fs.readdirSync(views)) {
      const dest = join('dist/plugins', id)
      fs.rmSync(dest, { recursive: true, force: true })
      fs.renameSync(join(views, id), dest)
    }
  }
  const files = fs
    .readdirSync(output, { recursive: true })
    .filter((name) => fs.statSync(join(output, name)).isFile())
  const directories = new Set()
  for (const name of files.sort(
    (a, b) => Number(a === 'catalog.json') - Number(b === 'catalog.json'),
  )) {
    const target = join('dist', name)
    fs.mkdirSync(dirname(target), { recursive: true })
    directories.add(dirname(name))
    fs.renameSync(join(output, name), target)
  }
  for (const dir of directories) {
    if (!/^plugins\//.test(dir) && dir !== 'monaco' && dir !== 'plugin-sdk') continue
    for (const name of fs.readdirSync(join('dist', dir))) {
      const file = join(dir, name)
      if (!files.includes(file) && /\.m?js$/.test(name)) fs.unlinkSync(join('dist', file))
    }
  }
}
