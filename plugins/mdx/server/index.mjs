import { dirname, extname, relative, resolve, sep } from 'node:path'
import { check, inside } from '@studio/sdk/server'

const media =
  /\.(?:png|jpe?g|gif|webp|avif|svg|woff2?|ttf|mp[34]|ogg|wav|webm|glb|gltf|bin|ktx2|hdr|wasm)$/i
const react = /^(?:react|react-dom)(?:\/.*)?$/
const languages = {
  '.js': 'jsx',
  '.mjs': 'js',
  '.cjs': 'js',
  '.jsx': 'jsx',
  '.ts': 'ts',
  '.mts': 'ts',
  '.cts': 'ts',
  '.tsx': 'tsx',
  '.json': 'json',
  '.css': 'css',
}
const specifier = JSON.stringify

function scrollTables() {
  return function visit(node) {
    if (!node.children) return
    node.children = node.children.map((child) => {
      visit(child)
      const table =
        (child.type === 'element' && child.tagName === 'table') ||
        (child.type === 'mdxJsxFlowElement' && child.name === 'table')
      if (!table) return child
      return {
        type: 'element',
        tagName: 'div',
        properties: { className: ['document-table-scroll'] },
        children: [child],
      }
    })
  }
}

// Replace only literal URL expressions in source, never matches inside strings or comments.
async function assetURLs(source) {
  if (!source.includes('import.meta.url')) return source
  const { parser } = await import('@lezer/javascript')
  const edits = []
  parser
    .configure({ dialect: 'ts jsx' })
    .parse(source)
    .iterate({
      enter({ type, from, to }) {
        if (type.name !== 'NewExpression') return
        const match = /^new\s+URL\(\s*(['"])(\.\.?\/[^'"\\]+)\1\s*,\s*import\.meta\.url\s*\)$/.exec(
          source.slice(from, to),
        )
        if (match) edits.push({ from, to, path: match[2] })
      },
    })
  for (const { from, to, path } of edits.reverse())
    source =
      source.slice(0, from) +
      'new URL(require(' +
      specifier(path + '?url') +
      '))' +
      source.slice(to)
  return source
}

async function compiler(files, root, entry, detached, transformModule) {
  const { context, transform } = await import('esbuild')
  const { compile } = await import('@mdx-js/mdx')
  const { default: remarkGfm } = await import('remark-gfm')
  const directory = dirname(resolve(root, entry))
  const dependencies = new Set(),
    blocks = new Map()
  let count, size
  function local(path) {
    check(inside(root, path), 'Module outside project')
    const name = relative(root, path).split(sep).join('/')
    check(!name.split('/').some(part=>['.studio','.git','.npmrc','.ssh'].includes(part)||/^\.env(?:\.|$)/.test(part)), 'Protected module')
    dependencies.add(name)
    return name
  }
  function text(path) {
    const name = local(path)
    const value = files.read(name).text
    check(typeof value === 'string', 'Module unavailable')
    return value
  }
  function manifest(name) {
    for (let dir = directory; inside(root, dir); dir = dirname(dir)) {
      const path = resolve(dir, name)
      try {
        return JSON.parse(text(path))
      } catch (err) {
        if (err.code !== 'ENOENT') throw err
      }
      if (dir === root) break
    }
  }
  // Live fences share the bundle but only execute in their own preview document.
  async function mdx(path, source) {
    function fences() {
      return async function visit(node) {
        if (node.children) {
          for (const child of node.children) await visit(child)
        } else if (
          node.type === 'code' &&
          node.meta?.trim() === 'live' &&
          /^(?:js|ts|jsx|tsx|javascript|typescript)$/i.test(node.lang ?? '')
        ) {
          const id = 'live:' + (blocks.size + 1)
          try {
            const contents = await assetURLs(node.value)
            await transform(contents, { loader: 'tsx', sourcefile: id })
            blocks.set(id, { contents, loader: 'tsx', resolveDir: dirname(path) })
            node.lang = 'studio-live'
            node.value = id
          } catch (error) {
            blocks.set(id, null)
            node.lang = 'text'
            node.value = 'SyntaxError: ' + error.message
          }
        }
      }
    }
    return assetURLs(
      String(
        await compile(
          { value: source, path: local(path) },
          { format: 'mdx', remarkPlugins: [remarkGfm, fences], rehypePlugins: [scrollTables] },
        ),
      ),
    )
  }
  const plugin = {
    name: 'mdx',
    setup(build) {
      let projectReact
      build.onStart(() => {
        dependencies.clear()
        blocks.clear()
        count = size = 0
        const a = manifest('node_modules/react/package.json'),
          b = manifest('node_modules/react-dom/package.json')
        const pkg=manifest('package.json')
        const declared={...pkg?.dependencies,...pkg?.devDependencies,...pkg?.peerDependencies}
        projectReact = !!(a && b && a.version === b.version && parseInt(a.version) >= 18)
        check(projectReact || (!a&&!b&&!declared.react&&!declared['react-dom']), 'Install matching project react and react-dom (18+) before previewing')
      })
      build.onResolve({ filter: /^studio:mdx$/ }, () => ({
        path: entry,
        namespace: 'mdx',
      }))
      build.onLoad({ filter: /.*/, namespace: 'mdx' }, async () => {
        const path = resolve(root, entry)
        const main = await mdx(path, text(path))
        blocks.set('main', { contents: main, loader: 'js', resolveDir: directory })
        const routes = [...blocks]
          .filter(([, v]) => v)
          .map(([id]) => specifier(id) + ':()=>import(' + specifier('studio:block/' + id) + ')')
        return {
          resolveDir: directory,
          loader: 'js',
          contents:
            'const entries={' +
            routes.join(',') +
            '};await globalThis.studioMount(entries,require("react"),require("react-dom/client").createRoot)',
        }
      })
      build.onResolve({ filter: /^studio:block\// }, (args) => ({
        path: args.path.slice('studio:block/'.length),
        namespace: 'block',
      }))
      build.onLoad({ filter: /.*/, namespace: 'block' }, (args) => blocks.get(args.path))
      build.onResolve({ filter: react }, async (args) => {
        if (args.pluginData === 'pinned') return
        if (!projectReact) return { path: args.path, namespace: 'fallback' }
        const resolved = await build.resolve(args.path, {
          kind: args.kind,
          resolveDir: directory,
          pluginData: 'pinned',
        })
        if (resolved.errors.length) return { errors: resolved.errors }
        return { path: resolved.path }
      })
      build.onLoad({ filter: /.*/, namespace: 'fallback' }, (args) => {
        check(
          ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'].includes(args.path),
          'Missing ' + args.path,
        )
        return { contents: 'module.exports=globalThis.studioReact[' + specifier(args.path) + ']' }
      })
      build.onLoad({ filter: /.*/, namespace: 'file' }, async (args) => {
        const name = local(args.path)
        const ext = extname(name).toLowerCase()
        let loader = languages[ext],
          contents
        if (media.test(name)) {
          const { bytes } = files.snapshot(name, 16 * 1024 * 1024, false, false)
          contents = files.filter('file.beforeExport', name, bytes)
          loader = 'dataurl'
        } else {
          if(!loader&&ext!=='.mdx'){
            const handler=/^\.[a-z0-9]+$/i.test(ext)&&transformModule?.(ext.slice(1))
            check(handler,'Unsupported module '+name)
            const result=await handler({path:name,source:text(args.path)})
            check(typeof result?.code==='string','Missing module transformation')
            size+=result.code.length
            check(++count<=4096 && size<=64*1024*1024,'Document bundle too large')
            return {contents:result.code,loader:'js',resolveDir:dirname(args.path)}
          }
          contents = text(args.path)
          if (ext === '.mdx') {
            loader = 'js'
            contents = await mdx(args.path, contents)
          } else if (
            !name.split('/').includes('node_modules') &&
            loader !== 'css' &&
            loader !== 'json'
          ) {
            contents = await assetURLs(contents)
          }
        }
        size += contents.length
        check(++count <= 4096 && size <= 64 * 1024 * 1024, 'Document bundle too large')
        return { loader, contents, resolveDir: dirname(args.path) }
      })
    },
  }
  const ctx = await context({
    ...(detached ? { tsconfigRaw: {} } : {}),
    absWorkingDir: root,
    entryPoints: ['studio:mdx'],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    write: false,
    outfile: 'document.js',
    logLevel: 'silent',
    minify: true,
    plugins: [plugin],
  })
  return {
    dispose: () => ctx.dispose(),
    async render() {
      try {
        const result = await ctx.rebuild()
        return {
          code: result.outputFiles.find((f) => f.path.endsWith('.js')).text,
          css: result.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '',
          dependencies: [...dependencies],
        }
      } catch (err) {
        const issue = err.errors?.[0],
          loc = issue?.location
        const message = issue?.text ?? err.message
        const at =
          loc && !loc.file.startsWith('../')
            ? loc.file + ':' + loc.line + ':' + (loc.column + 1) + ' '
            : ''
        const missing =
          /^Could not resolve "((?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*)(?:\/[^"]+)?"/i.exec(
            message,
          )
        const hint = missing ? ' · npm install ' + missing[1] : ''
        return {
          // An authorization or file-service failure must also retire an old preview.
          keepPreview: err.errors?.every((e) => !e.pluginName && !e.detail) === true,
          error: at + message.replaceAll(root + '/', '') + hint,
          dependencies: [...dependencies],
        }
      }
    },
  }
}

export function activate({ root, detached }) {
  let services
  const cache = new Map()
  function release(path) {
    const job = cache.get(path)
    if (!job) return
    cache.delete(path)
    clearTimeout(job.timer)
    void job.tail.then(() => job.compiler?.dispose())
  }
  return {
    host:{bind(ctx){services=ctx},close(){services=undefined}},
    requestLimit: 32*1024*1024,
    dispose() {
      for (const path of cache.keys()) release(path)
    },
    async handle(files, body) {
      const { path, close, html } = JSON.parse(body)
      check(typeof path === 'string' && /\.mdx$/i.test(path), 'Expected MDX entry')
      if (close) {
        release(path)
        return {}
      }
      const {p} = files.locate(path)
      const publish=services?.provide('web.publish', 'web.preview')
      if(html!==undefined){
        check(publish&&typeof html==='string'&&root&&inside(root,p),'Preview environment unavailable')
        return {url:await publish(html)}
      }
      const base = root && inside(root,p) ? root : dirname(p)
      if (!cache.has(path)) {
        if (cache.size >= 12) release(cache.keys().next().value)
        cache.set(path, { tail: Promise.resolve() })
      }
      const job = cache.get(path)
      clearTimeout(job.timer)
      job.timer = setTimeout(() => release(path), 60000).unref()
      const result = job.tail.then(async () => {
        job.compiler ??= await compiler(files,base,p,detached,ext=>services?.provide('web.transform.'+ext)??services?.contract?.('web.transform'))
        const result=await job.compiler.render()
        return {...result, web:!!(publish && root && inside(root,p) && await services.provide('web.enabled', 'web.preview')?.())}
      })
      job.tail = result.catch(() => {})
      return result
    },
  }
}
