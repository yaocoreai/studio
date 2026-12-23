// A vendor-owned browser compiler. No Studio implementation imports.
import { build } from 'esbuild'
import { compile } from '@mdx-js/mdx'
import { dirname } from 'node:path'

export function activate() {
  return {
    endpoint: '/render-mdx',
    requestLimit: 4096,
    async handle(files, body) {
      const uri = new URL(JSON.parse(body).uri)
      if (uri.protocol !== 'studio:' || uri.host !== 'file') throw Error('Invalid URI')
      const path = decodeURIComponent(uri.pathname)
      if (!path.endsWith('.mdx')) throw Error('Expected MDX')
      const text = files.read(path).text
      const code = String(await compile({ value: text, path }, { format: 'mdx' }))
      const result = await build({
        absWorkingDir: dirname(path),
        bundle: true,
        write: false,
        minify: true,
        platform: 'browser',
        stdin: {
          resolveDir: dirname(path),
          loader: 'jsx',
          contents: `import {createRoot} from 'react-dom/client'
            import Page from 'vendor:page'
            createRoot(document.getElementById('app')).render(<Page/>)`,
        },
        jsx: 'automatic',
        plugins: [
          {
            name: 'local-files',
            setup(ctx) {
              ctx.onResolve({ filter: /^vendor:page$/ }, () => ({ path, namespace: 'mdx' }))
              ctx.onLoad({ filter: /.*/, namespace: 'mdx' }, () => ({
                contents: code,
                resolveDir: dirname(path),
              }))
              ctx.onLoad({ filter: /.*/, namespace: 'file' }, (args) => {
                const name = args.path
                const loader = name.endsWith('.tsx') ? 'tsx' : name.endsWith('.ts') ? 'ts' : 'js'
                return { contents: files.read(name).text, loader, resolveDir: dirname(args.path) }
              })
            },
          },
        ],
      })
      return { script: result.outputFiles[0].text }
    },
  }
}
