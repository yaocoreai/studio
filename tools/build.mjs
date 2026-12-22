import { cliText } from '../packages/services/language.mjs'
import { cached, changes, inputs, plan, remember } from './build-plan.mjs'
import { join, dirname } from 'node:path'
import fs from 'node:fs'
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { declarations } from '../packages/cli/types.mjs'
import { descriptor } from '../packages/contracts/descriptors.mjs'
import { capabilities } from './capabilities.mjs'
import { valid } from '../packages/contracts/index.mjs'
const snapshot = inputs()
const previous = process.argv.includes('--incremental') && cached()
const changed = previous ? changes(previous.inputs, snapshot) : []
const graph = previous?.graph || {}
const work = plan(changed, !previous, graph)
const sources = (metafile) =>
  Object.keys(metafile.inputs).filter((path) => path.startsWith('packages/'))
async function waitForPublish(restart) {
  if (!process.send) return
  await new Promise((resolve) => {
    process.once('message', resolve)
    process.send({ ready: true, restart })
  })
}
const reload = process.argv.includes('--restart-server')
if (previous && !changed.length) {
  if (reload) await waitForPublish(true)
  console.log(cliText("Build cache valid, skipping build"))
} else {
  fs.mkdirSync('node_modules/.cache/studio', { recursive: true })
  const output = fs.mkdtempSync('node_modules/.cache/studio/build-')
  try {
    await compileChanges(output)
    await waitForPublish(reload || work.restart)
    publish(output)
    remember(snapshot, graph)
  } finally {
    fs.rmSync(output, { recursive: true, force: true })
  }
}
async function compileChanges(output) {
  if (work.full || changed.some((path) => /^packages\/(sdk|ui|core|runtime)\//.test(path))) {
    execFileSync(
      'node_modules/.bin/tsc',
      ['-p', 'tools/plugin-types.json', '--outDir', output + '/plugin-types'],
      { stdio: 'inherit' },
    )
    const { generateDocs } = await import('./generate-docs.mjs')
    generateDocs(output)
    // Ship the browser SDK with one shared React context across all three entry points.
    await build({
      entryPoints: {
        sdk: 'packages/sdk/index.tsx',
        ui: 'packages/ui/index.tsx',
        runtime: 'packages/runtime/index.tsx',
      },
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
  if (work.full) await (await import('./monaco.mjs')).monaco(output + '/monaco')
  const ids = fs
    .readdirSync('plugins')
    .filter((id) => fs.existsSync('plugins/' + id + '/plugin.json'))
    .sort()
  if (work.shared || work.styles) {
    fs.copyFileSync('packages/ui/sitenera-logo.svg', output + '/sitenera-logo.svg')
    fs.copyFileSync('packages/ui/shadcn/Geist-LICENSE.txt', output + '/Geist-LICENSE.txt')
    for (const family of ['sans', 'mono']) {
      const font = 'geist-' + family + '-latin.woff2'
      fs.copyFileSync('packages/ui/shadcn/' + font, output + '/' + font)
    }
  }
  const index = work.full ? {} : JSON.parse(fs.readFileSync('dist/official.json', 'utf8'))
  const views = work.shared || work.plugins.size > 0
  for (const id of Object.keys(index)) if (!ids.includes(id)) delete index[id]
  for (const id of ids) {
    const base = 'plugins/' + id
    const m = JSON.parse(fs.readFileSync(base + '/plugin.json'))
    if (fs.existsSync(base + '/capabilities.mjs')) {
      capabilities(m, (await import('../' + base + '/capabilities.mjs')).default)
      if (work.full || work.providers.has('*') || work.providers.has(id) || work.plugins.has(id))
        await build({
          entryPoints: [base + '/server/capabilities.mjs'],
          outfile: output + '/providers/' + id + '.public.mjs',
          platform: 'node',
          format: 'esm',
          bundle: true,
          packages: 'external',
          alias: { '@studio/sdk/server.mjs': './packages/sdk/server.mjs' },
        })
    }
    valid(m, 'plugin')
    if (m.id !== id) throw Error(id)
    if (m.server && (work.full || work.providers.has('*') || work.providers.has(id))) {
      console.log(cliText("Building service"), id)
      await build({
        entryPoints: [base + '/server/index.mjs'],
        outfile: output + '/providers/' + id + '.mjs',
        platform: 'node',
        format: 'esm',
        bundle: true,
        packages: 'external',
        alias: { '@studio/sdk/server.mjs': './packages/sdk/server.mjs' },
      })
    }
    if (!work.shared && !work.plugins.has(id)) continue
    console.log(cliText("Building plugin"), id)
    fs.mkdirSync(output + '/plugins/' + id, { recursive: true })
    fs.writeFileSync(output + '/plugins/' + id + '/plugin.json', JSON.stringify(m))
    if (m.host) fs.copyFileSync(base + '/' + m.host, output + '/plugins/' + id + '/' + m.host)
    for (const [name, asset] of Object.entries(m.assets || {})) {
      if (!/^[a-z0-9.-]+\.m?js$/.test(name) || /^(view|activation)\.js$/.test(name))
        throw Error(name)
      const outfile = output + '/plugins/' + id + '/' + name
      if (asset.module) fs.copyFileSync(new URL(import.meta.resolve(asset.module)), outfile)
      else
        await build({
          entryPoints: [base + '/' + asset.entry],
          outfile,
          minify: true,
          bundle: true,
          platform: 'browser',
          define: { 'process.env.NODE_ENV': '"production"' },
        })
    }
    const { compile } = await import('./official.mjs')
    const { rows, metafile } = await compile(id, m, output)
    graph[id] = sources(metafile)
    index[id] = { ...m, contributions: rows }
  }
  if (views) {
    fs.writeFileSync(output + '/official.json', JSON.stringify(index))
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
  if (work.styles)
    execFileSync(
      'node_modules/.bin/tailwindcss',
      ['-i', 'packages/ui/style.css', '-o', output + '/style.css', '--minify'],
      { stdio: 'inherit' },
    )
}

// Keep serving the previous bundles until every compiler has succeeded.
function publish(output) {
  const files = fs
    .readdirSync(output, { recursive: true })
    .filter((name) => fs.statSync(join(output, name)).isFile())
  const directories = new Set()
  for (const name of files.sort(
    (a, b) => Number(a === 'official.json') - Number(b === 'official.json'),
  )) {
    const target = join('dist', name)
    fs.mkdirSync(dirname(target), { recursive: true })
    directories.add(dirname(name))
    fs.renameSync(join(output, name), target)
  }
  for (const dir of directories) {
    if (!/^(plugins|releases)\//.test(dir) && dir !== 'monaco' && dir !== 'plugin-sdk') continue
    for (const name of fs.readdirSync(join('dist', dir))) {
      const file = join(dir, name)
      if (!files.includes(file) && /\.m?js$/.test(name)) fs.unlinkSync(join('dist', file))
    }
  }
}
