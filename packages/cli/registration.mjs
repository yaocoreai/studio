import fs from 'node:fs'
import vm from 'node:vm'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { sourceFile } from './plugin.mjs'
import { capabilities } from './capabilities.mjs'

// Run only on developer-selected build inputs, never during verification or activation.
export async function registration(dir, meta) {
  const entry = sourceFile(dir, meta.entry)
  const { build } = meta.adapter==='dom'?await import('esbuild'):createRequire(join(dir, 'package.json'))('esbuild')
  if (fs.existsSync(join(dir, 'capabilities.mjs')))
    capabilities(meta, (await import(pathToFileURL(sourceFile(dir, 'capabilities.mjs')))).default)
  const opts = { target: 'es2022', format: 'cjs', minify: true, jsx: 'automatic' }
  // Registration is evaluated by the extension process. JSX handles stay in the UI realm.
  const registration = await build({
    ...opts,
    entryPoints: [entry],
    loader: { '.mdx': 'text' },
    bundle: true,
    packages: 'external',
    external: ['@studio/*'],
    write: false,
  })
  const code = registration.outputFiles[0].text
  const host = meta.host
    ? fs.readFileSync(sourceFile(dir, meta.host), 'utf8')
    : 'function execute(){throw Error()}'
  const source = `const register=()=>{
 const module={exports:{}}
 const require=()=>({jsx:()=>null,jsxs:()=>null,lazy:()=>null,createContext:()=>null,definePlugin:rows=>rows})
 ${code}
 return module.exports.default.map(({icon,view,mount,when,...row})=>({...row,render:!!(view||mount)}))
 }
 const rows=register()
 const command=(()=>{${host}
 return execute})()
 function execute(input){
 if(input.kind==='activate')return rows
 if(input.kind==='service')return ${JSON.stringify(meta.services || [])}.includes(input.op)
 return command(input)
 }`

  const scope = vm.createContext(Object.create(null))
  const rows = JSON.parse(
    vm.runInContext(source + '\nJSON.stringify(execute({kind:"activate"}))', scope, {
      timeout: 1000,
    }),
  )
  meta.contributes = { ...meta.contributes, slots: rows }
  return source
}
