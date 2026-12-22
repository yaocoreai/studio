import { build } from 'esbuild'
import { copyFileSync } from 'node:fs'

const root = 'node_modules/monaco-editor'
const vs = root + '/esm/vs'
export async function monaco(dir) {
  await build({
    entryPoints: {
      monaco: vs + '/editor/editor.main.js',
      editor: vs + '/editor/editor.worker.js',
      ts: vs + '/language/typescript/ts.worker.js',
      json: vs + '/language/json/json.worker.js',
      css: vs + '/language/css/css.worker.js',
      html: vs + '/language/html/html.worker.js',
    },
    outdir: dir,
    bundle: true,
    format: 'esm',
    target: 'es2022',
    loader: { '.ttf': 'file' },
    assetNames: '[name]',
    minify: true,
  })
  for (const file of ['LICENSE', 'ThirdPartyNotices.txt'])
    copyFileSync(root + '/' + file, dir + '/' + file)
}
