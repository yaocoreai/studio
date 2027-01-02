import { parse, serialize } from 'parse5'
import { build } from 'esbuild'
import { randomUUID } from 'node:crypto'
import { dirname, extname, relative, resolve } from 'node:path'
import { check, inside, embedRuntimeScript } from '@studio/sdk/server'

const mime = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
}
const loaders = {
  '.js': 'js',
  '.mjs': 'js',
  '.cjs': 'js',
  '.ts': 'ts',
  '.tsx': 'tsx',
  '.jsx': 'jsx',
  '.css': 'css',
  '.json': 'json',
}
export async function compilePage(files, root, path, transform) {
  const entry = files.locate(path).p,
    dir = dirname(entry)
  const dependencies = new Set()
  function local(file) {
    check(
      inside(root, file) &&
        !relative(root, file)
          .split('/')
          .some((p) => p.startsWith('.') && p !== '.pnpm'),
      'Outside preview',
    )
    const name = relative(root, file)
    dependencies.add(name)
    check(dependencies.size < 4096, 'Too many dependencies')
    return name
  }
  let size = 0
  function source(file) {
    const name = local(file),
      ext = extname(file).toLowerCase()
    if (Object.hasOwn(mime, ext)) {
      const { bytes } = files.snapshot(name, 16 * 1024 * 1024, false, false)
      const data = files.filter('file.beforeExport', name, bytes)
      size += data.length
      check(size <= 64 * 1024 * 1024, 'Preview too large')
      return 'data:' + mime[ext] + ';base64,' + data.toString('base64')
    }
    const result = files.read(name)
    check(typeof result.text === 'string' && !result.guarded, 'Module unavailable')
    size += result.text.length
    check(size <= 64 * 1024 * 1024, 'Preview too large')
    return result.text
  }
  const ext = extname(entry).toLowerCase()
  const html = ['.html', '.htm'].includes(ext)
  const component = ['.jsx', '.tsx'].includes(ext)
  const module = ['.js', '.mjs', '.ts'].includes(ext)
  check(html || component || module || (!loaders[ext] && !mime[ext] && /^\.[a-z0-9]+$/.test(ext) && transform?.(ext.slice(1))), 'Unsupported entry')
  const tree = parse(html ? source(entry) : '<!doctype html><div id="root"></div>')
  const imports = []
  const styles = []
  const addr = (v) =>
    resolve(
      v.startsWith('/') ? root : dir,
      decodeURIComponent(v.split(/[?#]/)[0].replace(/^\//, '')),
    )
  function walk(node) {
    const attr = (name) => node.attrs?.find((x) => x.name === name)
    const src = attr('src'),
      href = attr('href')
    const name = node.tagName
    const remote = (v) => /^(?:[a-z]+:|\/\/)/i.test(v)
    if (
      name === 'script' &&
      (!attr('type') ||
        ['module', 'text/javascript', 'application/javascript'].includes(attr('type').value))
    ) {
      if (src && remote(src.value)) return
      const code = node.childNodes.map((n) => n.value).join('\n')
      if (src) imports.push('import ' + JSON.stringify(addr(src.value)))
      else if (attr('type')?.value === 'module') imports.push(code)
      else return
      node.attrs = []
      node.childNodes = []
    } else if (
      name === 'link' &&
      attr('rel')?.value === 'stylesheet' &&
      href &&
      !remote(href.value)
    ) {
      imports.push('import ' + JSON.stringify(addr(href.value)))
      node.attrs = []
    } else if (
      name === 'img' &&
      src &&
      !remote(src.value) &&
      Object.hasOwn(mime, extname(addr(src.value)))
    )
      src.value = source(addr(src.value))
    for (const child of node.childNodes ?? []) walk(child)
  }
  walk(tree)
  if (!html && !component)
    imports.push('import * as entry from ' + JSON.stringify(entry) +
      ';const mount = Reflect.get(entry,"mount");if(typeof mount==="function")await mount(document.getElementById("root"))')
  if (component)
    imports.push(
      'import Component from ' +
        JSON.stringify(entry) +
        ';import {createElement} from "react";import {createRoot} from "react-dom/client";createRoot(document.getElementById("root")).render(createElement(Component))',
    )
  const result = await build({
    absWorkingDir: root,
    stdin: { contents: imports.join(';\n'), resolveDir: dir, loader: 'js' },
    outfile: 'preview.js',
    write: false,
    logLevel: 'silent',
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [
      {
        name: 'project',
        setup(b) {
          b.onResolve({ filter: /^react(-dom)?(\/|$)/ }, async (a) =>
            a.pluginData === 'pin'
              ? undefined
              : b.resolve(a.path, {
                  resolveDir: dir,
                  kind: a.kind,
                  pluginData: 'pin',
                }),
          )
          b.onLoad({ filter: /.*/, namespace: 'file' }, async (a) => {
            const ext = extname(a.path).toLowerCase()
            if (Object.hasOwn(mime, ext))
              return {
                contents: Buffer.from(source(a.path).split(',')[1], 'base64'),
                loader: 'dataurl',
              }
            const loader = loaders[ext]
            if (!loader) {
              check(/^\.[a-z0-9]+$/.test(ext), 'Invalid extension')
              const fn = transform?.(ext.slice(1))
              check(fn, 'No transformer for ' + ext)
              const out = await fn({
                path: local(a.path),
                source: source(a.path),
              })
              check(typeof out?.code === 'string', 'Invalid transformer')
              if (out.css) styles.push(out.css)
              return {
                contents: out.code,
                loader: 'js',
                resolveDir: dirname(a.path),
              }
            }
            return {
              loader,
              contents: source(a.path),
              resolveDir: dirname(a.path),
            }
          })
        },
      },
    ],
  })
  const js = result.outputFiles.find((f) => f.path.endsWith('.js')).text
  styles.push(result.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '')
  const body =
    '<script>' + embedRuntimeScript() + '</script><style>' +
    styles.join('\n').replace(/<\/style/gi, '<\\/style') +
    '</style><script type="module">' +
    js.replace(/<\/script/gi, '<\\/script') +
    '</script>'
  return {
    html: serialize(tree).replace(/<\/body><\/html>$/, () => body + '</body></html>'),
    dependencies: [...dependencies],
  }
}
export function activate({ root, pluginConfig = {} }) {
  let ctx, group
  const pages = new Map()
  let pageBytes = 0
  function publish(html) {
    check(group && typeof html === 'string', 'Inactive preview')
    const route = '/@studio/' + randomUUID()
    const length = Buffer.byteLength(html)
    check(length <= 32 * 1024 * 1024, 'Page too large')
    while (pages.size >= 32 || pageBytes + length > 64 * 1024 * 1024) {
      const key = pages.keys().next().value
      pageBytes -= Buffer.byteLength(pages.get(key))
      pages.delete(key)
    }
    pageBytes += length
    pages.set(route, html)
    return group.origin + route
  }
  async function open(path) {
    const { html, dependencies } = await compilePage(
      ctx.files,
      root,
      path,
      (ext) => ctx.provide('web.transform.' + ext) ?? ctx.contract?.('web.transform'),
    )
    return { url: publish(html), dependencies }
  }
  return {
    async invoke(command, { path }) {
      check(command === 'preview', 'Unsupported command')
      const { url } = await open(path)
      return { url }
    },
    requestLimit: 8192,
    async handle(files, body) {
      return open(JSON.parse(body).path)
    },
    host: {
      bind(context) {
        ctx = context
        group = ctx.origin('project')
        group.mount('/@studio/', (req, res, head) => {
          if (head !== undefined) return res.destroy()
          const body = pages.get(req.url)
          if (!body || !['GET', 'HEAD'].includes(req.method)) return res.writeHead(404).end()
          res.writeHead(200, {
            'cache-control': 'no-store',
            'content-type': 'text/html;charset=utf-8',
            'referrer-policy': 'no-referrer',
            'x-content-type-options': 'nosniff',
            'content-security-policy':
              "default-src 'self'; frame-ancestors " +
              ctx.ancestors().join(' ') +
              "; base-uri 'none'; form-action 'none'; object-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self' " +
              group.origin.replace('http:', 'ws:') +
              ' data: blob:',
          })
          res.end(body)
        })
        if (pluginConfig.service)
          group.mount('/', (req, res, head) => {
            const proxy = ctx.provide('service.forward', 'service.resolve')
            check(proxy, 'Unavailable proxy')
            return proxy(pluginConfig.service, req, res, head)
          })
      },
      exports: {
        'web.publish': publish,
        'web.enabled': () => !!pluginConfig.service || pluginConfig.enabled === true,
      },
      close() {
        group?.dispose()
        group = null
        pages.clear()
        pageBytes = 0
      },
      manage(action, [path]) {
        if (action === 'list') return [...pages.keys()].map((key) => group.origin + key)
        check(['resolve', 'open'].includes(action), 'Unknown operation')
        return open(path)
      },
    },
  }
}

export function execute(command, payload, context) {
  return context.invoke()
}
