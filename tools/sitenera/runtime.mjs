import { createServer } from 'node:net'
import { previewSelection } from './selection.mjs'
import { locatorClient, locatorPlugin } from './locator.mjs'
import { createHash } from 'node:crypto'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { join, dirname } from 'node:path'

const run = promisify(execFile)
const hash = (value) => createHash('sha256').update(value).digest('hex')
export const digest = (value) => hash(JSON.stringify(value))
export function requireValue(ok, message) {
  if (!ok) throw Error(message)
}
export function put(path, data) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, data, { flag: 'wx', mode: 0o600 })
}
export function validateSnapshot(snapshot) {
  const { version, ...input } = snapshot
  const { siteId, revision, themeId, aliases, domains } = input
  requireValue(
    siteId &&
      themeId &&
      Number.isSafeInteger(revision) &&
      Array.isArray(aliases) &&
      Array.isArray(domains),
    'Invalid site',
  )
  const hosts = [input, ...domains].map(({ origin, pages }) => {
    const url = new URL(origin)
    requireValue(
      url.protocol === 'https:' && url.origin === origin && pages.some((p) => p.path === '/'),
      'Invalid domain',
    )
    const paths = new Set()
    const manifest = pages.map(({ path, payload }) => {
      requireValue(
        /^\/(?!\/)/.test(path) &&
          new URL(path, origin).pathname === path &&
          !paths.has(path) &&
          payload.kind === 'page' &&
          payload.status === 200 &&
          payload.siteId === siteId &&
          payload.themeId === themeId &&
          !payload.preview &&
          !payload.previewTicket,
        'Invalid published page',
      )
      paths.add(path)
      return { path, hash: digest(payload) }
    })
    return { origin, manifest }
  })
  requireValue(
    version === digest({ siteId, revision, themeId, hosts, aliases }),
    'CMS version mismatch',
  )
  return { ...input, version: digest(input) }
}
export function walk(directory, visit, prefix = '') {
  for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const key = prefix + entry.name
    if (entry.isDirectory()) walk(join(directory, entry.name), visit, key + '/')
    else {
      requireValue(entry.isFile(), 'Links and special files are unsupported')
      visit(key)
    }
  }
}
export function treeDigest(directory) {
  const files = []
  walk(directory, (key) => files.push([key, hash(readFileSync(join(directory, key)))]))
  return digest(files)
}
export function prepareRuntime(webunit, stage) {
  stage = realpathSync(stage)
  const runtime = join(stage, 'tools/runtime')
  const modules = join(webunit, 'node_modules')
  const sdk = join(webunit, 'apps/sitenera/sdk')
  const source = join(webunit, 'packages/theme-runtime')
  mkdirSync(runtime, { recursive: true })
  for (const name of ['package.json', 'index.mjs', 'cli.mjs', 'renderer']) {
    cpSync(join(source, name), join(runtime, name), {
      recursive: true,
      filter: (p) => !['.astro', '.vite', 'node_modules'].includes(p.split('/').pop()),
    })
  }
  mkdirSync(join(stage, 'node_modules/@sitenera'), { recursive: true })
  symlinkSync(sdk, join(stage, 'node_modules/@sitenera/sdk'), 'junction')
  symlinkSync(modules, join(stage, 'tools/node_modules'), 'junction')
  const renderer = join(runtime, 'renderer')
  const env = {
    HOME: stage,
    TMPDIR: stage,
    TEMP: stage,
    TMP: stage,
    PATH: dirname(process.execPath) + ':/usr/bin:/bin',
    ASTRO_DISABLE_UPDATE_CHECK: 'true',
    CHOKIDAR_USEPOLLING: 'true',
    ASTRO_TELEMETRY_DISABLED: '1',
    SITENERA_RENDERER_ROOT: renderer,
    SITENERA_SDK_PATH: sdk,
  }
  return {
    runtime,
    renderer,
    modules,
    env,
    identity: digest([
      webunit,
      treeDigest(runtime),
      treeDigest(sdk),
      hash(readFileSync(join(webunit, 'package-lock.json'))),
    ]),
  }
}
const binaryPath =
  /\.(png|jpe?g|gif|webp|avif|ico|bmp|woff2?|ttf|otf|eot|mp4|webm|mp3|wav|ogg|pdf)$/i
export function sourceBytes(name, value) {
  if (!binaryPath.test(name)) {
    requireValue(typeof value === 'string', 'invalid')
    return value
  }
  const encoded = value?.base64
  requireValue(typeof encoded === 'string' && encoded.length <= 11184812, 'invalid')
  const data = Buffer.from(encoded, 'base64')
  requireValue(
    data.length && data.length <= 8388608 && data.toString('base64') === encoded,
    'invalid',
  )
  return data
}
function staticAssets(sources) {
  const files = new Map()
  for (const [name, value] of Object.entries(sources)) {
    if (!/^(assets|public)\//.test(name) || !(binaryPath.test(name) || /\.(svg|css)$/i.test(name)))
      continue
    const path = name.replace(/^public\//, '')
    requireValue(
      !files.has(path) && !/^(_astro|functions|_worker\.js)(\/|$)/i.test(path),
      'invalid',
    )
    files.set(path, value)
  }
  return files
}
function syncPublic(tool, sources, previous = {}) {
  const root = join(tool.renderer, 'public')
  const before = staticAssets(previous)
  const next = staticAssets(sources)
  for (const name of before.keys()) if (!next.has(name)) rmSync(join(root, name))
  for (const [name, value] of next) {
    if (before.get(name) === value) continue
    const path = join(root, name)
    if (before.has(name)) rmSync(path)
    put(path, sourceBytes(name, value))
  }
}
function stageFiles(stage, tool, theme, sources, cms, folder = join(stage, 'tools/site')) {
  syncPublic(tool, sources)
  for (const [name, value] of Object.entries(sources))
    put(join(folder, 'themes', theme, name), sourceBytes(name, value))
  put(join(folder, 'cms.json'), JSON.stringify(cms))
  put(join(folder, 'preview.json'), JSON.stringify({ cms }))
  return folder
}
export async function freePort() {
  const server = createServer()
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

export function preview(stage, tool, theme, sources, cms, port, service, runtimeScript = '') {
  if (service) edge(service)
  const folder = stageFiles(stage, tool, theme, sources, cms, join(tool.renderer, 'input'))
  const script = join(stage, 'tools/preview.mjs')
  put(
    script,
    `
    import {dev} from 'astro'
    ${locatorPlugin}
    const app = await dev({
      integrations:[{name:'studio-locator',hooks:{'astro:config:setup':({injectScript})=>injectScript('head-inline',${JSON.stringify(runtimeScript + ';' + locatorClient)})}}],
      root: process.env.SITENERA_RENDERER_ROOT,
      server:{host:'127.0.0.1',port:${port}},
      vite:{server:{strictPort:true,watch:{usePolling:true,interval:150}},
        plugins:[locator,{name:'studio-refresh',configureServer(server) {
          const service=${JSON.stringify(service ?? null)}
          if(service)server.middlewares.use(async(req,res,next)=>{
            if(!req.url?.startsWith('/_/public/'))return next()
            const local='http://127.0.0.1:${port}'
            const url=new URL(req.url,local)
            if(req.headers.host!==new URL(local).host || (req.headers.origin && req.headers.origin!==local) ||
              (req.headers['sec-fetch-site'] && !['same-origin','none'].includes(req.headers['sec-fetch-site'])) ||
              !url.pathname.startsWith('/_/public/') || /%(?:2f|5c|2e|25)/i.test(url.pathname) ||
              !['GET','HEAD','POST'].includes(req.method)){
              res.writeHead(403).end()
              return
            }
            try{
              const headers=new Headers()
              for(const key of ['accept','content-type','accept-language']){
                if(req.headers[key])headers.set(key,req.headers[key])
              }
              const target=new URL(service)
              target.pathname=url.pathname
              target.search=url.search
              const response=await fetch(target,{method:req.method,headers,redirect:'error',
                signal:AbortSignal.timeout(30000),...(req.method==='POST'&&{body:req,duplex:'half'})})
              res.statusCode=response.status
              res.setHeader('cache-control','no-store')
              res.setHeader('content-type',response.headers.get('content-type')||'application/octet-stream')
              res.setHeader('content-security-policy',"default-src 'none'; sandbox")
              if(response.body)for await(const chunk of response.body)res.write(chunk)
              res.end()
            }catch{if(!res.headersSent)res.statusCode=502;res.end()}
          })
          const refresh=()=>{
            for(const environment of Object.values(server.environments)) environment.moduleGraph.invalidateAll()
            server.ws.send({type:'full-reload'})
          }
          process.on('SIGUSR2',refresh)
          server.httpServer?.once('close',()=>process.off('SIGUSR2',refresh))
        }}]}
    })
    process.once('SIGTERM',async()=>{await app.stop();process.exit()})
    process.send?.({type:'preview-listening'})
  `,
  )
  const args = [script]
  const child = spawn(process.execPath, args, {
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    cwd: join(stage, 'tools'),
    env: {
      ...tool.env,
      THEME_DIR: theme,
      SITENERA_STATIC_SITE: cms.origin,
      SITENERA_PROJECT_FILE: join(folder, 'preview.json'),
      SITENERA_THEME_ROOT: join(folder, 'themes'),
    },
  })
  const listening = new Promise(resolve => {
    const receive = message => {
      if (message?.type === 'preview-listening') finish(true)
    }
    const failed = () => finish(false)
    function finish(ok) {
      child.off('message', receive)
      child.off('exit', failed)
      child.off('error', failed)
      resolve(ok)
    }
    child.on('message', receive)
    child.once('exit', failed)
    child.once('error', failed)
  })
  const bindings = new Map()
  child.on('message', (message) => {
    if (
      message?.type !== 'theme-bindings' ||
      !Array.isArray(message.bindings) ||
      message.bindings.length > 10000
    )
      return
    const { path } = message
    if (
      typeof path !== 'string' ||
      !Object.hasOwn(sources, path) ||
      typeof sources[path] !== 'string'
    )
      return
    const code = sources[path].replace(/\r\n?/g, '\n')
    if (message.hash !== hash(code)) return
    const entries = new Map()
    for (const entry of message.bindings) {
      if (Array.isArray(entry) && entry.length === 3)
        entries.set(entry[0] + ':' + entry[1], entry[2])
    }
    bindings.set(path, entries)
  })
  const logs = []
  const record = (message) => {
    logs.push(new Date().toISOString().slice(11, 19) + ' UTC · ' + message)
    if (logs.length > 80) logs.shift()
  }
  record('SSR start')
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (chunk) => {
      const code = String(chunk).match(
        /\b(EADDRINUSE|ERR_MODULE_NOT_FOUND|SyntaxError|TypeError|ReferenceError|ENOENT|EACCES)\b/,
      )?.[0]
      if (code) record(code)
      else if (stream === child.stderr) record('stderr')
    })
  const done = new Promise((ok) =>
    child.once('close', (code) => {
      record('SSR exit ' + (code ?? ''))
      ok(code)
    }),
  )
  return {
    child,
    async waitForStartup(signal) {
      const deadline = AbortSignal.timeout(20000)
      const guard = signal ? AbortSignal.any([signal,deadline]) : deadline
      guard.throwIfAborted()
      let cancel
      const interrupted = new Promise((_, reject) => {
        cancel = () => reject(guard.reason)
        guard.addEventListener('abort', cancel, { once:true })
      })
      try {
        requireValue(await Promise.race([listening,interrupted]), 'Preview exited before startup')
      } finally {
        guard.removeEventListener('abort',cancel)
      }
    },
    logs,
    selection: (pick, root) =>
      previewSelection(
        pick,
        theme,
        sources,
        cms,
        root,
        bindings.get(pick.path)?.get(pick.start + ':' + pick.end),
      ),
    done,
    async stop() {
      if (child.exitCode === null && !child.signalCode) child.kill('SIGTERM')
      const timer = setTimeout(() => child.kill('SIGKILL'), 4000)
      try {
        await done
      } finally {
        clearTimeout(timer)
      }
    },
    update(next, published = cms) {
      if (published.version !== cms.version) {
        requireValue(
          published.siteId === cms.siteId &&
            published.origin === cms.origin &&
            published.themeId === cms.themeId,
          'Preview target changed',
        )
        writeFileSync(join(folder, 'preview.json'), JSON.stringify({ cms: published }))
        cms = published
      }
      syncPublic(tool, next, sources)
      const path = join(folder, 'themes', theme)
      for (const name of Object.keys(sources)) if (!(name in next)) rmSync(join(path, name))
      for (const [name, text] of Object.entries(next))
        if (sources[name] !== text) {
          mkdirSync(dirname(join(path, name)), { recursive: true })
          writeFileSync(join(path, name), sourceBytes(name, text))
        }
      for (const path of bindings.keys()) if (sources[path] !== next[path]) bindings.delete(path)
      sources = next
      record('SSR refresh')
      child.kill('SIGUSR2')
    },
  }
}
// Pages advanced mode. Never proxy administrative routes or send requests to a caller-selected host.
export function edge(service) {
  const url = new URL(service)
  requireValue(
    url.origin === service && url.protocol === 'https:' && !url.port,
    'Invalid public Service origin',
  )
  return `export default {async fetch(request,env) {
    const url=new URL(request.url)
    if (!url.pathname.startsWith('/_/public/')) return env.ASSETS.fetch(request)
    if (/%(?:2f|5c|2e|25)/i.test(url.pathname)) return new Response(null,{status:400})
    const target=new URL(${JSON.stringify(service)})
    if (url.hostname===target.hostname) return new Response(null,{status:508})
    target.pathname=url.pathname
    target.search=url.search
    const next=new Request(target,request)
    next.headers.delete('host')
    next.headers.delete('authorization')
    next.headers.delete('proxy-authorization')
    return fetch(next,{redirect:'manual'})
  }}\n`
}
export async function build(stage, tool, theme, sources, cms, service, signal) {
  const folder = stageFiles(stage, tool, theme, sources, cms)
  await run(process.execPath, [join(tool.runtime, 'cli.mjs'), 'build-cms', folder, theme], {
    cwd: stage,
    env: tool.env,
    signal,
    timeout: 180000,
    maxBuffer: 4194304,
  })
  const dist = join(folder, 'dist')
  requireValue(
    JSON.parse(readFileSync(join(dist, 'sitenera-version.json'), 'utf8')).version === cms.version,
    'Wrong build version',
  )
  readFileSync(join(dist, 'index.html'))
  rmSync(join(dist, '.sitenera-output'))
  walk(dist, (key) =>
    requireValue(
      !/^(?:_worker\.js|_routes\.json|_redirects|_headers|functions)(?:\/|$)/i.test(key),
      'Reserved Pages path',
    ),
  )
  // Same-origin API routes already belong to the independent Service Worker.
  if (cms.origin !== service) put(join(dist, '_worker.js'), edge(service))
  return dist
}
