import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

export function createProduct(root, cli) {
  const assets = fileURLToPath(new URL('.', import.meta.url))
  cli('extension', 'create', 'shell', '--ui')
  const pkgFile = join(root, 'shell/package.json')
  const pkg = JSON.parse(fs.readFileSync(pkgFile))
  const meta = pkg.studio
  const dependency = { contract: 'backend.lookup', version: 1 }
  const schema = { input: { type: 'object', properties: {} }, output: { type: 'string' } }
  cli('extension', 'create', 'backend', '--ui')
  const backend = join(root, 'backend/package.json')
  const reader = JSON.parse(fs.readFileSync(backend))
  Object.assign(reader.studio, {
    contributes: { slots: [{ slot: 'resource.views', id: 'reader', render: true }] },

    server: { commands: ['diagnose'] },
    contracts: [{
      id: dependency.contract, version: 1, kind: 'service', selection: 'single',
      effect: 'pure', permissions: [], ...schema,
    }],
    provides: [
      { id: 'status', command: 'status', runtime: 'server', ...schema },
      {
        id: 'lookup',
        command: 'lookup',
        runtime: 'server',
        implements: dependency.contract,
        ...schema,
      },
    ],
  })
  fs.writeFileSync(backend, JSON.stringify(reader))
  fs.writeFileSync(
    join(root, 'backend/index.tsx'),
    `
    import {useCommand,requestProvider} from '@studio/sdk/react'
    import {useEffect,useState} from 'react'
    function Reader({item}:{item:{sourceBlob:Blob}}){
      const [value,set]=useState('')
      const [sent,receive]=useState('')
      useEffect(()=>{item.sourceBlob.text().then(set)},[item.sourceBlob])
      useCommand('backend.ping',async()=>receive((await (await requestProvider('/reader-status',{body:'{}'})).json()).status))
      return <div><p>{value}</p><p>{sent}</p></div>
    }
    export default [{slot:'resource.views',id:'reader',view:Reader}]
  `,
  )
  fs.copyFileSync(join(assets, 'server.mjs'), join(root, 'backend/server.mjs'))
  cli('extension', 'create', 'welcome', '--standalone')
  const welcome = join(root, 'welcome/package.json')
  const page = JSON.parse(fs.readFileSync(welcome))
  page.studio.view = 'welcome.html'
  fs.writeFileSync(welcome, JSON.stringify(page))
  fs.writeFileSync(join(root, 'welcome/welcome.html'), '<h1>Welcome</h1>')
  meta.contributes.keybindings = [
    { id: 'shell.help', title: 'Keyboard help', keys: 'F4', scope: 'global' },
  ]
  meta.exposes = { slots: [{ id: 'vendor.page' }] }
  meta.viewDefaults = { page: [{ slot: 'vendor.page', render: true }] }
  meta.portable = { extension: '.vendor', entry: 'index.mdx', includeHidden: ['.vendor.json'] }
  meta.skill = 'skill/SKILL.md'
  meta.resources = ['skill/model.md']
  fs.mkdirSync(join(root, 'shell/skill'))
  fs.writeFileSync(
    join(root, 'shell/skill/SKILL.md'),
    'Read [model guide](./model.md) for 3D previews.',
  )
  fs.writeFileSync(join(root, 'shell/skill/model.md'), 'Open Model.cx/index.mdx')
  meta.assets = { 'preview.js': { entry: 'preview.ts' } }
  fs.writeFileSync(join(root, 'shell/preview.ts'), 'export {}')
  delete pkg.devDependencies.esbuild
  pkg.dependencies = { esbuild: '0.28.2', '@mdx-js/mdx': '^3.1.1' }
  pkg.studio.serverFiles = ['compiler.mjs']
  fs.writeFileSync(join(root, 'shell/server.mjs'), "export {activate} from './compiler.mjs'")
  fs.copyFileSync(join(assets, 'compiler.mjs'), join(root, 'shell/compiler.mjs'))
  meta.host = 'host.mjs'
  meta.consumes = [dependency, 'backend.status']
  meta.provides = [{ id: 'summary', command: 'summary', expose: ['cli'], ...schema }]
  fs.writeFileSync(
    join(root, 'shell/host.mjs'),
    "export async function execute(req,ctx){return ctx.services.call({contract:'backend.lookup',version:1},{})}",
  )
  meta.permissions = ['read', 'write']
  meta.services = ['resource']
  meta.externalOpen = { page: 'shell', command: 'shell.open' }
  meta.contributes.slots[0].acceptsUri = true
  meta.contributes.slots.push({
    slot: 'file.afterRead',
    id: 'fixture',
    render: true,
    condition: { 'item.guarded': true },
  })
  fs.writeFileSync(pkgFile, JSON.stringify(pkg))
  fs.copyFileSync(join(assets, 'index.tsx'), join(root, 'shell/index.tsx'))
  fs.writeFileSync(
    join(root, 'distribution.json'),
    JSON.stringify({
      product: { name: 'Sample & <Tools>', id: 'org.example.test', version: '1.0.0' },
      defaults: {
        viewGrants: {
          shell: ['protection.filter', 'commands.send'],
          backend: ['protection.viewer', 'commands.receive'],
        },
      },
      servers: ['backend', 'shell'],
      extensions: ['welcome', 'shell', 'backend'],
    }),
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  createProduct(process.cwd(), (...args) => execFileSync('studio', args, { stdio: 'inherit' }))
