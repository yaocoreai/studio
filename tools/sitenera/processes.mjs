import { installWebsite } from './install.mjs'
// Run the standalone plan in a child, never load workspace modules in the plugin worker.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer, connect } from 'node:net'
import { lstat, readFile, readdir, mkdtemp, rm } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { projectModel } from './project.mjs'
import { prepareSource } from './source.mjs'

// Detached groups must not outlive an abruptly disconnected worker.
const lifetime = `
process.once('disconnect',()=>process.kill(-process.pid,'SIGTERM'))
process.channel?.unref()
`
const database = `
import {spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {buildSuitePlan,bootstrapLocalDatabase,loadSuiteEnvFile} from './apps/sitenera/scripts/dev/suite.ts'
const root=process.cwd()
const fileEnv=await loadSuiteEnvFile(root,'dev','standalone')
const plan=buildSuitePlan({mode:'dev',target:'standalone',fileEnv,processEnv:process.env})
// A process-owned SQLite lock survives migration and releases automatically on crash.
const guard=new DatabaseSync(process.env.STUDIO_PROJECT_LOCK)
guard.exec('BEGIN EXCLUSIVE')
const storage=process.env.STUDIO_STORAGE
const useLocalStorage=plan.processes.some(p=>p.name==='s3')
for(const spec of plan.processes){
 spec.env={...spec.env,HOST:'127.0.0.1',PORT:process.env.PORT,SERVICE_ORIGINS:process.env.SERVICE_ORIGINS}
 if(useLocalStorage)Object.assign(spec.env,{STORAGE_ORIGIN:storage,S3_ENDPOINT:storage,S3_PUBLIC_ENDPOINT:storage})
}
await bootstrapLocalDatabase(root,plan)
process.send?.('migrated')
`
const web =
  database +
  `
for(const spec of plan.processes){
 if(!['web','s3'].includes(spec.name))continue
 const child=spawn(spec.command,spec.args,{env:spec.env,stdio:'inherit'})
 child.on('exit',code=>process.exit(code||1))
}
`
// WebUnit's dev.mjs binds all interfaces. Use its Vite middleware on loopback only.
const admin = `
import {createServer} from 'node:http'
import {createServer as createFrontend} from 'vite'
import {resolve} from 'node:path'
const server=createServer()
const frontend=await createFrontend({resolve:{dedupe:['react','react-dom']},configFile:resolve('apps/admin/vite.config.ts'),mode:'standalone',server:{host:'127.0.0.1',port:Number(process.env.PORT),middlewareMode:true,ws:{server}}})
// Finish Vite's configured warmup before the proxy advertises this listener.
await frontend.waitForRequestsIdle()
server.on('request',frontend.middlewares)
server.listen(Number(process.env.PORT),'127.0.0.1')
`
function check(value, code = 'invalid') {
  if (!value) throw Error(code)
}
const roles = new Set(['web', 'admin', 'database'])
const origin = (port) => 'http://localhost:' + port
async function installation(port, signal, healthOnly) {
  try {
    const response = await fetch('http://127.0.0.1:' + port + '/_/public/install/status', {
      signal: AbortSignal.any([signal, AbortSignal.timeout(2500)]),
      method: healthOnly ? 'HEAD' : 'GET',
      redirect: 'error',
      headers: { accept: 'application/json' },
    })
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return
    if (healthOnly) return 'installed'
    const { data, error } = await response.json()
    if (!error && data?.ops === false && typeof data.installed === 'boolean')
      return data.installed ? 'installed' : 'uninstalled'
  } catch {}
}

async function available(port = 0) {
  const server = createServer()
  return new Promise((ok, fail) => {
    server.once('error', () => fail(Error('occupied')))
    server.listen(port, '127.0.0.1', () => {
      const selected = server.address().port
      server.close(() => ok(selected))
    })
  })
}
function listening(port) {
  return new Promise((ok) => {
    const socket = connect(port, '127.0.0.1')
    const finish = (value) => {
      socket.destroy()
      ok(value)
    }
    socket.setTimeout(500, () => finish(false))
    socket.once('error', () => finish(false))
    socket.once('connect', () => finish(true))
  })
}
export async function identity(root, role, revision, hash, components) {
  const digest = createHash('sha256').update(JSON.stringify([root, role, revision, hash]))
  // Bind local configuration changes to review without reading secret values.
  for (const name of [
    '.env',
    '.env.local',
    '.env.standalone',
    '.env.standalone.local',
    ...(role === 'cloud'
      ? [
          '.env.cloudflare',
          '.env.cloudflare.local',
          'wrangler.local.jsonc',
          'wrangler.service.local.jsonc',
          'wrangler.jsonc',
          'wrangler.service.jsonc',
        ]
      : []),
  ]) {
    const entry = await lstat(join(root, name), { bigint: true }).catch((error) => {
      if (error.code !== 'ENOENT') throw error
    })
    if (name === '.env.standalone' && !['admin', 'cloud'].includes(role))
      check(entry, 'environment')
    if (entry) {
      check(entry.isFile() && entry.nlink === 1n, 'environment')
      digest.update([name, entry.ino, entry.ctimeNs, entry.size].join(':'))
    }
  }
  // Feed the same verified file bytes into the deployment and component digests.
  async function visit(path) {
    const stat = await lstat(join(root, path))
    if (stat.isDirectory()) {
      for (const name of (await readdir(join(root, path))).sort()) {
        if (
          ['.git', 'node_modules', 'dist', '.astro', '.vite', 'coverage'].includes(name) ||
          (path === 'apps/service' && name === 'runtime')
        )
          continue
        await visit(join(path, name))
      }
    } else {
      check(stat.isFile(), 'unsafe')
      const meta = JSON.stringify([path, stat.size])
      const bytes = await readFile(join(root, path))
      digest.update(meta).update(bytes)
      if (components) {
        const group = path.startsWith('database/')
          ? 'schema'
          : path.startsWith('apps/admin/')
            ? 'admin'
            : path.startsWith('apps/service/') || path.startsWith('apps/sitenera/')
              ? 'backend'
              : 'shared'
        components[group].update(meta).update(bytes)
      }
    }
  }
  for (const path of ['apps', 'packages']) await visit(path)
  if (role !== 'admin') await visit('database')
  if (role === 'cloud') {
    await visit('scripts')
    if (components) {
      for (const name of ['wrangler.jsonc', 'wrangler.service.jsonc']) {
        const file = await lstat(join(root, name)).catch((e) => {
          if (e.code !== 'ENOENT') throw e
        })
        if (file) {
          check(file.isFile() && file.nlink === 1, 'unsafe')
          const bytes = await readFile(join(root, name))
          components[name === 'wrangler.jsonc' ? 'web' : 'service'].update(bytes)
          digest.update(bytes)
        }
      }
    }
  }
  return digest.digest('hex')
}
function signal(child, name) {
  try {
    if (child.pid) process.kill(-child.pid, name)
  } catch {}
}
async function lease(ctx, { routes, ...payload }) {
  if (routes) payload.routes = Object.entries(routes).flatMap(([name, paths]) =>
    Object.entries(paths).map(([path, target]) => ({
      name, path, port: target.port ?? target, publicHost: target.publicHost === true,
    })),
  )
  try {
    const origins = await ctx.services.call({ contract: 'service.lease', version: 1 }, payload)
    return Object.fromEntries(origins.map(({ name, url }) => [name, url]))
  } catch (error) {
    if (['SERVICE_NOT_FOUND', 'CONTRACT_NOT_FOUND'].includes(error.message)) return null
    throw error
  }
}

export function processSessions(launch = spawn) {
  const sessions = new Map()
  const launching = new Set()
  // Keep assignments unique even between closing a probe socket and child.listen().
  const assigned = new Set()
  async function assign(item, name) {
    let port
    do {
      port = await available()
    } while (assigned.has(port))
    check(!item.closed, 'stale')
    assigned.delete(item.ports[name])
    assigned.add(port)
    item.ports[name] = port
  }
  let disposed = false
  async function stop(row) {
    if (!row?.child) return
    if (row.stopping) return row.done
    const child = row.child
    row.stopping = true
    signal(child, 'SIGTERM')
    await Promise.race([row.done, delay(2000, undefined, { ref: false })])
    if (row.child === child) signal(child, 'SIGKILL')
    await row.done
  }
  async function close(item) {
    if (!item || item.closed) return
    item.closed = true
    clearTimeout(item.timer)
    await Promise.all(Object.values(item.rows).map(stop))
    for (const port of Object.values(item.ports)) assigned.delete(port)
    sessions.delete(item.session)
  }
  async function call(input, ctx) {
    const { project, revision, session, operation, role, approval } = input
    check(
      /^[a-f0-9-]{36}$/.test(session) &&
        typeof project === 'string' &&
        project.endsWith('.sitenera') &&
        revision,
    )
    let item = sessions.get(session)
    if (item) check(item.project === project && item.revision === revision, 'stale')
    if (operation === 'close') {
      await close(item)
      return {}
    }
    if (operation === 'stop') {
      check(item?.rows[role] && roles.has(role))
      check(!item.busy, 'busy')
      if (role === 'web') await stop(item.rows.admin)
      await stop(item.rows[role])
      return {}
    }
    check(!disposed && !item?.closed, 'stale')
    const descriptor = project + '/project.json'
    let doc
    try {
      doc = await ctx.resources.read(descriptor)
    } catch (error) {
      await close(item)
      throw error
    }
    check(!item?.closed && !disposed, 'stale')
    if (doc.revision !== revision) {
      await close(item)
      throw Error('stale')
    }
    const raw = JSON.parse(doc.text),
      model = projectModel(raw)
    const local = raw.service?.mode === 'local'
    const service = local
      ? item && origin(item.ports.web)
      : model.mode === 'service'
        ? model.url
        : raw.service?.url
    if (operation === 'status' || operation === 'refresh') {
      if (!item) return {}
      touch(item)
      const rows = {}
      for (const [key, row] of Object.entries(item.rows)) {
        if (
          key === 'web' &&
          row.child &&
          row.migrated &&
          (row.installation !== 'installed' ||
            Date.now() - row.checked > 10000 ||
            operation === 'refresh')
        ) {
          const state = await installation(
            item.ports.web,
            ctx.signal,
            row.installation === 'installed' && operation !== 'refresh',
          )
          row.checked = Date.now()
          if (row.child && state !== row.installation) {
            row.installation = state
            if (state) row.log(state)
            else {
              row.log('Service unavailable')
              row.state = 'starting'
            }
          }
        }
        if (
          row.child &&
          row.state === 'starting' &&
          (key === 'web'
            ? row.installation
            : key === 'admin' && (await listening(item.ports.admin))) &&
          row.child
        ) {
          row.state = 'running'
          row.log('ready')
        }
        rows[key] = {
          state: row.state,
          ...(row.child && row.state === 'running' && { url: item.urls[key] }),
          logs: row.logs,
          ...(key !== 'admin' && { migrated: !!row.migrated }),
          ...(row.child && row.installation && { installation: row.installation }),
          ...(key === 'web' &&
            row.child &&
            row.migrated &&
            !row.installation &&
            Date.now() - row.started > 30000 && { unavailable: true }),
        }
      }
      return rows
    }
    if (operation === 'install') {
      const row = item?.rows.web
      check(
        local &&
          role === 'web' &&
          row?.child &&
          row.state === 'running' &&
          row.installation === 'uninstalled',
        'service',
      )
      check(!item.busy, 'busy')
      item.busy = true
      try {
        await ctx.resources.checkWrites([
          {
            path: resolve(
              ctx.root || '',
              project,
              'source/apps/service/runtime/sqlite/default.sqlite',
            ),
            remove: false,
          },
        ])
        check(!item.closed && row.child, 'stale')
        await installWebsite(
          'http://127.0.0.1:' + item.ports.web,
          'localhost',
          input.setup,
          ctx.signal,
          fetch,
          true,
        )
        row.checked = 0
        return {}
      } finally {
        item.busy = false
      }
    }
    check(operation === 'review' || operation === 'start' || operation === 'restart')
    check(
      role === 'database' || role === 'web'
        ? local
        : role === 'admin' &&
            (raw.admin?.mode === 'local' || (local && !raw.admin)) &&
            (local || service),
      'disabled',
    )
    if (role === 'admin' && local)
      check(item?.rows.web?.child && item.rows.web.installation, 'service')
    if (role === 'database') check(!item?.rows.web?.child && operation !== 'restart', 'busy')
    if (role === 'web') check(!item?.rows.database?.child, 'busy')
    check(process.platform !== 'win32', 'unsupported')
    const source = await prepareSource({ project, revision, operation: 'inspect' }, ctx)
    check(source.state === 'ready', 'prepare')
    const cwd = resolve(ctx.root || '', project, 'source')
    const writable = () =>
      ctx.resources.checkWrites([
        {
          path: join(
            cwd,
            'apps',
            role !== 'admin' ? 'service/runtime/sqlite/default.sqlite' : 'admin/.vite',
          ),
          remove: false,
        },
      ])
    await writable()
    const token = await identity(cwd, role, revision, source.hash)
    if (operation === 'review') return { approval: token }
    check(token === approval, 'stale')
    ctx.signal.throwIfAborted()
    check(!disposed && !item?.closed, 'stale')
    const key = cwd + (role === 'admin' ? ':admin' : ':web')
    check(!launching.has(key), 'busy')
    if (!item) {
      check(!sessions.has(session), 'busy')
      check(sessions.size < 8, 'busy')
      item = {
        session,
        project,
        revision,
        rows: {},
        ports: {},
        urls: {},
      }
      sessions.set(session, item)
    }
    touch(item)
    const current = item.rows[role]
    check(!item.busy, 'busy')
    item.busy = true
    launching.add(key)
    let home,
      restarting = false
    try {
      await writable()
      check(
        (await ctx.resources.read(descriptor)).revision === revision && !disposed && !item.closed,
        'stale',
      )
      ctx.signal.throwIfAborted()
      if (current?.child) {
        check(operation === 'restart', 'busy')
        restarting = true
        await stop(current)
      }
      if (role === 'database' || role === 'web') {
        check(!Object.values(item.rows).some((row) => row.child && row.role !== 'admin'), 'busy')
        check(
          ![...sessions.values()].some(
            (other) =>
              other !== item &&
              other.project === project &&
              (other.rows.web?.child || other.rows.database?.child),
          ),
          'busy',
        )
      }
      for (const name of ['web', 'admin', 'storage']) {
        if (!item.ports[name]) await assign(item, name)
      }
      if (role !== 'database') {
        try {
          await available(item.ports[role])
        } catch (error) {
          if (Object.values(item.rows).some((row) => row.child)) throw error
          await assign(item, role)
        }
        item.urls = { web: origin(item.ports.web), admin: origin(item.ports.admin) }
        if (ctx.services) {
          item.routes = {
            ...(local && { web: { '/': item.ports.web } }),
            admin: {
              '/': item.ports.admin,
              ...(local && {
                '/_/': item.ports.web,
                '/_setting_': { port: item.ports.web, publicHost: true },
                '/storage/': item.ports.web,
              }),
            },
          }
          const routes = await lease(ctx, {
            session,
            routes: item.routes,
            active: Object.keys(item.rows).filter(
              (k) => item.rows[k].child && item.rows[k].state === 'running',
            ),
          })
          if (routes) Object.assign(item.urls, routes)
        }
      }
      home = await mkdtemp(join(tmpdir(), 'sitenera-dev-'))
      check(!item.closed && !ctx.signal.aborted, 'stale')
      if (role === 'admin' && local)
        check(item.rows.web?.child && item.rows.web.installation, 'service')
      const env = {
        HOME: home,
        TMPDIR: home,
        PATH: dirname(process.execPath) + ':/usr/bin:/bin',
        HOST: '127.0.0.1',
        ASTRO_DISABLE_UPDATE_CHECK: '1',
        NODE_ENV: 'development',
        PORT: String(item.ports[role] ?? item.ports.web),
        STUDIO_PROJECT_LOCK: join(
          tmpdir(),
          'studio-db-' + createHash('sha256').update(cwd).digest('hex') + '.sqlite',
        ),
        STUDIO_STORAGE: 'http://127.0.0.1:' + item.ports.storage,
        SERVICE_ORIGINS:
          role !== 'admin'
            ? [
                ...new Set([
                  origin(item.ports.web),
                  origin(item.ports.admin),
                  item.urls.web,
                  item.urls.admin,
                ]),
              ].join(',')
            : local && item.urls.admin !== origin(item.ports.admin)
              ? item.urls.admin
              : service,
      }
      const args = role !== 'admin' ? ['--import', './apps/sitenera/tests/register-alias.mjs'] : []
      const child = launch(
        process.execPath,
        [
          ...args,
          '--input-type=module',
          '-e',
          lifetime + (role === 'web' ? web : role === 'database' ? database : admin),
        ],
        { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] },
      )
      const dir = home
      home = undefined
      const logs = current?.logs ?? []
      const row = (item.rows[role] = {
        child,
        logs,
        state: 'starting',
        log(message) {
          logs.push(new Date().toISOString().slice(11, 19) + ' UTC · ' + message)
          if (logs.length > 80) logs.shift()
        },
      })
      row.role = role
      row.started = Date.now()
      row.log(operation)
      child.on('message', (message) => {
        if (message === 'migrated' && role !== 'admin' && row.child) {
          row.migrated = true
          row.log('SQLite · migration and seed complete')
        }
      })
      // Only emit known diagnostic codes. Child output can include cookies and database URLs.
      for (const stream of [child.stdout, child.stderr])
        stream.on('data', (data) => {
          const code = String(data).match(
            /\b(EADDRINUSE|ENOENT|EACCES|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|SQLITE_BUSY|ECONNREFUSED|SyntaxError|TypeError|ReferenceError)\b/,
          )?.[0]
          if (code) row.log(code)
          else if (stream === child.stderr) row.log('stderr')
        })
      row.done = new Promise((done) => {
        child.once('error', () => row.log('spawn error'))
        child.once('exit', () => signal(child, 'SIGKILL'))
        child.once('close', async (code) => {
          row.child = null
          if (role === 'web' && !row.stopping) await stop(item.rows.admin)
          row.state = row.stopping
            ? 'stopped'
            : role === 'database' && row.migrated && code === 0
              ? 'ready'
              : 'failed'
          row.log(row.state + ' ' + (code ?? ''))
          await rm(dir, { recursive: true, force: true }).catch(() => {})
          done()
        })
      })
      return {}
    } catch (error) {
      if (restarting && role === 'web') await stop(item.rows.admin)
      if (!Object.keys(item.rows).length) await close(item)
      throw error
    } finally {
      launching.delete(key)
      item.busy = false
      if (home) await rm(home, { recursive: true, force: true })
    }
  }
  function touch(item) {
    clearTimeout(item.timer)
    item.timer = setTimeout(() => void close(item), 60000)
    item.timer.unref()
  }
  return {
    async call(input, ctx) {
      try {
        return await call(input, ctx)
      } finally {
        if (
          ctx.services &&
          ['status', 'refresh', 'start', 'restart', 'stop', 'close'].includes(input.operation)
        ) {
          const item = sessions.get(input.session)
          const active = Object.entries(item?.rows ?? {})
            .filter(([key, row]) => key !== 'database' && row.child && row.state === 'running')
            .map(([key]) => key)
          if (item?.ports.web || !item)
            await lease(ctx, {
              session: input.session,
              active,
              routes: item?.routes,
              release: !item || !Object.values(item.rows).some((row) => row.child),
            })
        }
      }
    },
    dispose: () => {
      disposed = true
      return Promise.all([...sessions.values()].map(close))
    },
  }
}
