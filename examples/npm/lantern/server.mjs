import { build } from 'esbuild'
import { randomUUID } from 'node:crypto'
import { relative, resolve } from 'node:path'
export function activate({ root, pluginConfig }) {
  let api, group
  const pages = new Map()
  function publish(html) {
    const path = '/render/' + randomUUID()
    if (pages.size >= 64) pages.delete(pages.keys().next().value)
    pages.set(path, html)
    return group.origin + path
  }
  async function open(path) {
    if (/\.html?$/.test(path)) {
      const dependencies = new Set([path])
      let html = api.files.read(path).text
      // Keep ordinary HTML intact and bundle local module entries in document order.
      const scripts = html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)
      for (const [tag, attributes, body] of scripts) {
        if (!/\btype\s*=\s*["']module["']/i.test(attributes)) continue
        const src = attributes.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1]
        if (src && /^(?:\/|[a-z]+:)/i.test(src)) continue
        const code = src ? 'import ' + JSON.stringify(src.startsWith('.') ? src : './' + src) : body
        const result = await bundle(code, resolve(root, path, '..'))
        for (const dep of result.dependencies) dependencies.add(dep)
        html = html.replace(tag, () => result.content)
      }
      return { url: publish(html), dependencies: [...dependencies] }
    }
    const component = /\.[jt]sx$/.test(path)
    const input = JSON.stringify('./' + path)
    const code = component
      ? 'import React from "react";import {createRoot} from "react-dom/client";import View from ' +
        input +
        ';createRoot(document.body).render(React.createElement(View))'
      : 'import {mount} from ' + input + ';mount(document.body)'
    const result = await bundle(code, root)
    return { url: publish('<body>' + result.content), dependencies: result.dependencies }
  }
  async function bundle(code, resolveDir) {
    const styles = []
    const out = await build({
      absWorkingDir: root,
      stdin: { contents: code, resolveDir },
      write: false,
      bundle: true,
      metafile: true,
      jsx: 'automatic',
      outdir: 'out',
      logLevel: 'silent',
      plugins: [
        {
          name: 'project',
          setup(b) {
            b.onLoad({ filter: /.*/ }, async ({ path }) => {
              const name = relative(root, path)
              if (name.startsWith('../')) throw Error('Outside project')
              if (name.startsWith('node_modules/')) return
              const ext = name.split('.').pop()
              const dir = resolve(path, '..')
              if (/^(png|gif|svg|jpe?g|webp|woff2?)$/.test(ext))
                return {
                  contents: api.files.snapshot(name, 5 * 1024 * 1024).bytes,
                  loader: 'dataurl',
                }
              const source = api.files.read(name).text
              const loader = /^(widget|mjs)$/.test(ext) ? 'js' : ext
              if (['js', 'jsx', 'ts', 'tsx', 'css', 'json'].includes(loader))
                return { contents: source, loader, resolveDir: dir }
              const transform = api.provide('web.transform.' + ext) ?? api.contract('web.transform')
              const result = await transform?.({ path: name, source })
              if (typeof result?.code !== 'string') throw Error('Missing transformer for ' + ext)
              if (result.css) styles.push(result.css)
              return { contents: result.code, loader: 'js', resolveDir: dir }
            })
          },
        },
      ],
    })
    const html =
      styles.map((css) => '<style>' + css + '</style>').join('') +
      out.outputFiles
        .map((f) =>
          f.path.endsWith('.css')
            ? '<style>' + f.text + '</style>'
            : '<script type="module">' + f.text.replace(/<\/script/gi, '<\\/script') + '</script>',
        )
        .join('')
    return {
      content: html,
      dependencies: Object.keys(out.metafile.inputs),
    }
  }
  return {
    invoke: async (cmd, p) => ({ url: (await open(p.path)).url }),
    handle: (files, body) => open(JSON.parse(body).path),
    host: {
      bind(ctx) {
        api = ctx
        group = ctx.origin('preview')
        group.mount('/render/', (req, res, head) => {
          if (head !== undefined) return res.destroy()
          if (!pages.has(req.url)) return res.writeHead(404).end()
          res.writeHead(200, {
            'content-type': 'text/html;charset=utf-8',
            'cache-control': 'no-store',
            'content-security-policy':
              "default-src 'self';img-src 'self' data:;font-src 'self' data:;script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; connect-src 'self' " +
              group.origin.replace('http:', 'ws:') +
              '; frame-ancestors ' +
              api.ancestors().join(' '),
          })
          res.end(pages.get(req.url))
        })
        if (pluginConfig.service)
          group.mount('/', (...args) =>
            api.provide('service.forward', 'service.resolve')(pluginConfig.service, ...args),
          )
      },
      manage: (cmd, [path]) =>
        cmd === 'list' ? [...pages.keys()].map((x) => group.origin + x) : open(path),
      exports: { 'web.enabled': () => true, 'web.publish': publish },
      close() {
        group.dispose()
        pages.clear()
      },
    },
  }
}
