import { localize } from './localize.mjs'
import { build } from 'esbuild'
import fs from 'node:fs'
import vm from 'node:vm'
export async function compile(id, meta, output = 'dist') {
  const entry = 'plugins/' + id + '/src/index.tsx'
  const target = output + '/plugins/' + id
  const opts = {
    target: 'es2022',
    format: 'cjs',
    minify: true,
    jsx: 'automatic',
  }
  const view = await build({
    ...opts,
    stdin: {
      contents:
        'import rows from "./' +
        entry +
        '"; import {start} from "./packages/runtime/index.tsx"; start(' +
        JSON.stringify(id) +
        ',rows)',
      resolveDir: process.cwd(),
      loader: 'tsx',
    },
    format: 'esm',
    bundle: true,
    plugins: [localize()],
    splitting: true,
    outdir: target,
    entryNames: 'view',
    chunkNames: 'chunk-[hash]',
    metafile: true,
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  // Registration is evaluated by the extension process. JSX handles stay in the UI realm.
  const registration = await build({
    ...opts,
    entryPoints: [entry],
    bundle: true,
    packages: 'external',
    external: ['@studio/*'],
    write: false,
  })
  const code = registration.outputFiles[0].text
  const host = meta.host
    ? fs.readFileSync(target + '/' + meta.host, 'utf8')
    : 'function execute(){throw Error()}'
  const source = `const register=()=>{
 const module={exports:{}}
 const require=()=>({jsx:()=>null,jsxs:()=>null,lazy:()=>null,createContext:()=>null,definePlugin:rows=>rows})
 ${code}
 return module.exports.default.map(({icon,view,when,...row})=>({...row,render:!!view}))
 }
 const rows=register()
 const command=(()=>{${host}
 return execute})()
 function execute(input){
 if(input.kind==='activate')return rows
 if(input.kind==='service')return ${JSON.stringify(meta.services || [])}.includes(input.op)
 return command(input)
 }`
  fs.writeFileSync(target + '/activation.js', source)
  const pkg = JSON.parse(fs.readFileSync('plugins/' + id + '/package.json', 'utf8'))
  const scope = vm.createContext(Object.create(null))
  const rows = JSON.parse(
    vm.runInContext(source + '\nJSON.stringify(execute({kind:"activate"}))', scope, {
      timeout: 1000,
    }),
  )
  const release = {
    ...meta,
    viewBundle: 'view.js',
    host: 'activation.js',
    contributes: { slots: rows, authorizations: meta.contributes?.authorizations },
    permissions: [
      'read',
      ...(meta.permissions || []).filter((p) => p.includes('.')),
      ...(meta.services?.some((s) =>
        ['save', 'rename', 'remove', 'transfer', 'upload', 'connectSkills'].includes(s),
      )
        ? ['write']
        : []),
      ...(meta.services?.some((s) => ['toggle', 'sync', 'extension'].includes(s))
        ? ['manage']
        : []),
    ],
  }
  const releaseDirectory = output + '/releases/' + id
  fs.mkdirSync(releaseDirectory, { recursive: true })
  const chunks = Object.keys(view.metafile.outputs)
    .map((path) => path.split('/').pop())
    .filter((file) => /^chunk-[A-Z0-9]{8}\.js$/.test(file))
  const files = ['activation.js', 'view.js', ...chunks, ...Object.keys(meta.assets || {})]
  for (const file of files) fs.copyFileSync(target + '/' + file, releaseDirectory + '/' + file)
  fs.writeFileSync(releaseDirectory + '/plugin.json', JSON.stringify(release, null, 2))
  // Compiled metadata is generated from the same registration source as the bundled runtime.
  fs.writeFileSync(
    releaseDirectory + '/package.json',
    JSON.stringify(
      {
        name: pkg.name,
        version: meta.version,
        type: 'module',
        studio: { type: 'plugin', manifest: 'plugin.json' },
        files: ['plugin.json', ...files],
      },
      null,
      2,
    ),
  )
  return { rows, metafile: view.metafile }
}
