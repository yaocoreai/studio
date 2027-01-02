import fs from 'node:fs'
import { join, dirname } from 'node:path'

export function devSource(root, project) {
  const put = (path, text) => {
    const file = join(root, project, 'source', path)
    fs.mkdirSync(dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
  }
  put('.env.standalone', 'ADMIN_SKIP_LOGIN=false\n')
  put('package.json', '{"type":"module"}')
  put('packages/demo/index.js', '')
  put('database/migrations/001.sql', 'SELECT 1;')
  put('apps/sitenera/tests/register-alias.mjs', '')
  put(
    'apps/sitenera/scripts/dev/suite.ts',
    `
 export const loadSuiteEnvFile=()=>({})
 export function bootstrapLocalDatabase(){}
 export function buildSuitePlan(){return {processes:['web','admin'].map(name=>({name,command:process.execPath,args:['apps/'+name+'.mjs'],env:process.env}))}}
 `,
  )
  put(
    'apps/web.mjs',
    `
 import {createServer} from 'node:http'
 console.error('EACCES Bearer SECRET_TEST')
 let installed=false
 createServer(async(req,res)=>{
 if(req.url==='/_/public/install/setting-ticket')return res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({data:{ticket:'fixture'}}))
 if(req.url==='/_setting_'&&req.headers.authorization==='Bearer fixture')return res.end(JSON.stringify({data:{templateSeeds:[{key:'page',instanceKey:'page',label:'Home'}]}}))
 if(req.url==='/_/public/install/setup'&&req.method==='POST'&&!installed){
 let raw=''
 for await(const chunk of req)raw+=chunk
 const body=JSON.parse(raw)
 installed=body.theme?.templates[0].instanceKey==='page'&&body.siteHost==='localhost'&&body.account==='editor'&&!!body.password
 return res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({data:{installed}}))
 }
 if(req.url==='/_/public/install/status')return res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({data:{installed,ops:false}}))
 res.end('web')
 }).listen(Number(process.env.PORT),process.env.HOST)
 `,
  )
  put('node_modules/vite/package.json', '{"type":"module","exports":"./index.js"}')
  put(
    'node_modules/vite/index.js',
    `export const createServer=()=>({waitForRequestsIdle:async()=>{},middlewares:(req,res)=>res.end(process.env.SERVICE_ORIGINS)})`,
  )
  return put
}

export function cloudSource(root, project) {
  const put = devSource(root, project)
  put('scripts/test.mjs', '')
  put(
    'apps/sitenera/scripts/pack-runtime-theme.mjs',
    "import fs from 'node:fs';fs.mkdirSync(process.argv[2])",
  )
  put(
    'scripts/service.mjs',
    "import fs from 'node:fs';if(!fs.statSync(process.argv[2]).isDirectory())process.exit(1)",
  )
  put('.env.cloudflare', '')
  put(
    'package.json',
    JSON.stringify({
      type: 'module',
      scripts: {
        'build:cloudflare': 'node scripts/test.mjs',
        'build:cloudflare:service': 'node scripts/service.mjs',
      },
    }),
  )
  put(
    'apps/admin/package.json',
    JSON.stringify({
      type: 'module',
      scripts: { 'build:cloudflare': 'node ../../scripts/test.mjs' },
    }),
  )
  put('wrangler.local.jsonc', '{"env":{"cloudflare":{"name":"demo-web"}}}')
  put(
    'wrangler.service.local.jsonc',
    '{"name":"demo-service","vars":{"SERVICE_ORIGINS":"https://cms.example"}}',
  )
  put('apps/admin/wrangler.jsonc', '{ // test\n"name":"demo-admin"}')
  for (const [key, path] of Object.entries({
    web: 'sitenera/scripts/worker/deploy-cloudflare.ts',
    service: 'service/scripts/deploy-cloudflare.mjs',
    admin: 'admin/scripts/deploy-cloudflare.mjs',
  })) {
    put(
      'apps/' + path,
      `
 import fs from 'node:fs'
 if(process.env.CLOUDFLARE_ACCOUNT_ID!=='a'.repeat(32)||process.env.CLOUDFLARE_DEPLOY_ORIGIN!=='https://cms.example')process.exit(1)
 fs.writeFileSync(process.env.WRANGLER_OUTPUT_FILE_PATH,JSON.stringify({type:'deploy',worker_name:'demo-${key}',version_id:'test'}))
 `,
    )
  }
  return put
}
