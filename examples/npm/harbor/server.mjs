import http from 'node:http'
import { createHash } from 'node:crypto'

function check(ok) {
  if (!ok) throw Error('Invalid local target')
}
function target(value, port) {
  const u = new URL(value)
  check(
    ['localhost', '127.0.0.1'].includes(u.hostname) &&
      u.protocol === 'http:' &&
      u.port > 1024 &&
      u.port !== port &&
      u.href === u.origin + '/',
  )
  return 'http://127.0.0.1:' + u.port
}
function headers(input, session) {
  const result = { ...input }
  const skip = [
    'x-studio',
    'proxy-authorization',
    'proxy-authenticate',
    'service-worker-allowed',
    'clear-site-data',
    'forwarded',
    'connection',
    'upgrade',
    'keep-alive',
    'transfer-encoding',
    'trailer',
    'te',
    ...(input.connection || '')
      .toLowerCase()
      .split(',')
      .map((x) => x.trim()),
  ]
  if (!session) skip.push('authorization', 'cookie', 'set-cookie')
  for (const key of Object.keys(result))
    if (skip.includes(key) || /^(access-control-|x-forwarded-)/.test(key)) delete result[key]
  if (result['set-cookie'])
    result['set-cookie'] = result['set-cookie'].map((c) => c.replace(/;\s*domain=[^;]*/gi, ''))
  return result
}
function pipe(
  url,
  req,
  res,
  head,
  { prefix = '', session = false, publicHost = false, socket = false } = {},
) {
  const ws = head !== undefined
  const error = () => (ws || res.headersSent ? res.destroy() : res.writeHead(502).end())
  const remote = new URL(url)
  const h = headers(req.headers, session)
  h.host = publicHost ? req.headers.host : session ? 'localhost:' + remote.port : remote.host
  if (!session) {
    h['x-forwarded-host'] = req.headers.host
    if (h.origin) h.origin = url
  }
  delete h.referer
  if (ws) Object.assign(h, { connection: 'Upgrade', upgrade: 'websocket' })
  const path = socket ? '/' : req.url.slice(prefix.length)
  if (!path.startsWith('/') || path.startsWith('//')) return error()
  const out = http.request({
    hostname: '127.0.0.1',
    port: remote.port,
    headers: h,
    method: req.method,
    path,
    agent: false,
  })
  out.on('error', error)
  res.on('close', () => out.destroy())
  out.on('response', (r) => {
    if (ws) {
      r.destroy()
      return error()
    }
    const reply = headers(r.headers, session)
    if (reply.location) {
      const dest = URL.parse(reply.location, new URL(path, url))
      if (!dest || ![url, 'http://' + h.host].includes(dest.origin)) {
        r.destroy()
        return error()
      }
      reply.location = prefix + dest.pathname + dest.search + dest.hash
    }
    res.writeHead(r.statusCode, reply)
    res.flushHeaders()
    r.on('error', () => res.destroy()).pipe(res)
  })
  if (!ws) return req.pipe(out)
  out.on('upgrade', (r, peer, bytes) => {
    res.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n')
    for (const [k, v] of Object.entries(headers(r.headers, session)))
      res.write(k + ': ' + v + '\r\n')
    res.write('\r\n')
    if (bytes.length) res.write(bytes)
    if (head.length) peer.write(head)
    peer.on('error', () => res.destroy()).on('close', () => res.destroy())
    res.on('error', () => peer.destroy()).on('close', () => peer.destroy())
    peer.pipe(res).pipe(peer)
  })
  out.end()
}
export function activate({ pluginConfig }) {
  const routes = new Map(),
    leases = new Map()
  let api
  function add(id, value) {
    check(!routes.has(id) && /^[a-z][a-z0-9-]{0,30}$/.test(id))
    const g = api.origin(id),
      port = new URL(g.origin).port
    const conf = typeof value === 'string' ? { target: value } : value
    try {
      if (conf.target) target(conf.target, port)
      else
        check(
          /^[a-zA-Z0-9_/-]+\.endpoint\.json$/.test(conf.descriptor) &&
            !conf.descriptor.startsWith('/') &&
            /^\/[a-z-]+$/.test(conf.probe),
        )
      async function handle(req, res, head) {
        let address = conf.target,
          socket = false
        if (!address) {
          const info = JSON.parse(api.files.read(conf.descriptor).text)
          check(
            Number.isInteger(info.port) &&
              typeof info.instance === 'string' &&
              info.instance.length >= 16,
          )
          address = target('http://127.0.0.1:' + info.port, port)
          const r = await fetch(address + conf.probe, {
            redirect: 'error',
            signal: AbortSignal.timeout(1800),
          })
          check(r.ok && (await r.json()).instance === info.instance && routes.get(id)?.g === g)
          socket = head !== undefined && req.url.split('?')[0] === conf.socket
          if (socket) {
            check(Number.isInteger(info.websocket))
            address = 'http://127.0.0.1:' + info.websocket
          }
        }
        return pipe(target(address, port), req, res, head, { socket })
      }
      g.mount('/', handle)
      for (const [path, link] of Object.entries(conf.paths ?? {})) {
        const address = target(link, port)
        check(path.endsWith('/'))
        g.mount(path, (...args) => pipe(address, ...args, { prefix: path.slice(0, -1) }))
      }
      routes.set(id, { g, handle, paths: conf.mounts ?? ['/'] })
      return lookup(id)
    } catch (e) {
      g.dispose()
      throw e
    }
  }
  function lookup(id) {
    check(routes.has(id))
    return { id, url: routes.get(id).g.origin + '/' }
  }
  function remove(id) {
    const row = lookup(id)
    routes.get(id).g.dispose()
    routes.delete(id)
    return row
  }
  function lease({ id: owner, generation }, { session, routes: spec, active, release }) {
    const key = JSON.stringify([owner, generation, session])
    let l = leases.get(key)
    if (release) {
      l?.close()
      return {}
    }
    if (!l) {
      if (!spec) return null
      check(leases.size < 64)
      const groups = []
      l = {
        owner, generation, urls: {},
        spec: JSON.stringify(spec),
        close() {
          leases.delete(key)
          clearTimeout(l.timer)
          groups.forEach((g) => g.dispose())
        },
      }
      try {
        for (const [name, paths] of Object.entries(spec)) {
          const g = api.origin(
            'session-' +
              createHash('sha256')
                .update(key + ':' + name)
                .digest('hex')
                .slice(0, 26),
          )
          groups.push(g)
          l.urls[name] = g.origin
          for (const [path, option] of Object.entries(paths)) {
            const p = option?.port ?? option
            check(Number.isInteger(p))
            const addr = target('http://127.0.0.1:' + p, new URL(g.origin).port)
            g.mount(path, (req, res, head) => {
              if (!l.active.includes(name))
                return head !== undefined ? res.destroy() : res.writeHead(503).end()
              return pipe(addr, req, res, head, {
                session: true,
                publicHost: option.publicHost === true,
              })
            })
          }
        }
        leases.set(key, l)
      } catch (e) {
        l.close()
        throw e
      }
    }
    check(!spec || l.spec === JSON.stringify(spec))
    l.active = active
    clearTimeout(l.timer)
    l.timer = setTimeout(l.close, 65000).unref()
    return l.urls
  }
  return {
    reconcile(active) {
      for (const entry of leases.values()) {
        if (!active.some(p => p.id === entry.owner && p.generation === entry.generation)) {
          entry.close()
        }
      }
    },
    invoke(command, payload, caller) {
      if (command === 'lease') {
        const { session, active, release, routes } = payload
        check(/^[a-f0-9-]{36}$/.test(session) && active.length <= 8, 'Invalid session')
        const spec = routes && Object.create(null)
        check(!routes || routes.length <= 128, 'Too many routes')
        for (const { name, path, port, publicHost } of routes ?? []) {
          check(/^[a-z][a-z0-9-]{0,30}$/.test(name) && path.startsWith('/'), 'Invalid route')
          const paths = spec[name] ??= Object.create(null)
          check(!Object.hasOwn(paths, path) && Object.keys(paths).length < 16, 'Invalid prefix')
          paths[path] = { port, publicHost }
        }
        check(!spec || Object.keys(spec).length <= 8, 'Too many routes')
        const urls = lease(caller, { session, active, release, routes: spec })
        return Object.entries(urls ?? {}).map(([name, url]) => ({ name, url }))
      }
      const { id } = payload
      return command === 'list' ? { ids: [...routes.keys()] } : lookup(id)
    },
    host: {
      bind(ctx) {
        api = ctx
        for (const [id, value] of Object.entries(pluginConfig.routes ?? {})) add(id, value)
      },
      manage(cmd, [id, link]) {
        if (cmd === 'status') return { pid: process.pid, routes: routes.size }
        if (cmd === 'list') return [...routes.keys()].map(lookup)
        if (cmd === 'add') return add(id, link)
        if (cmd === 'remove') return remove(id)
        return lookup(id)
      },
      exports: {
        'service.resolve': lookup,
        'service.forward'(id, req, res, head) {
          const row = routes.get(id),
            path = req.url.split('?')[0]
          if (!row?.paths.some((p) => p === path || (p.endsWith('/') && path.startsWith(p))))
            return head !== undefined ? res.destroy() : res.writeHead(404).end()
          return row.handle(req, res, head)
        },
      },
      close() {
        for (const id of routes.keys()) remove(id)
        for (const l of leases.values()) l.close()
      },
    },
  }
}
