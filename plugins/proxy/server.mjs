import { createHash } from 'node:crypto'
import { request } from 'node:http'
import { check } from '@studio/sdk/server'
const idPattern = /^[a-z][a-z0-9-]{0,30}$/
function endpoint(raw, port) {
  const url = new URL(raw)
  check(
    url.origin + '/' === url.href &&
      !url.username &&
      !url.password &&
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(url.hostname) &&
      Number(url.port) > 1024 &&
      Number(url.port) !== port,
    'Expected a different loopback port',
  )
  return 'http://127.0.0.1:' + url.port
}
function clean(headers) {
  const copy = { ...headers }
  for (const key of [
    ...(headers.connection || '')
      .toLowerCase()
      .split(',')
      .map((x) => x.trim()),
    'connection',
    'keep-alive',
    'transfer-encoding',
    'upgrade',
    'te',
    'trailer',
    'proxy-authorization',
    'proxy-authenticate',
    'proxy-connection',
    'authorization',
    'cookie',
    'set-cookie',
    'forwarded',
    'x-studio',
    'service-worker-allowed',
    'clear-site-data',
  ])
    delete copy[key]
  for (const key in copy) if (/^(x-forwarded-|access-control-)/.test(key)) delete copy[key]
  return copy
}
export function relay(req, res, head, target, socket, strip = '', isolated = false) {
  const ws = head !== undefined
  const abort = () => (ws || res.headersSent ? res.destroy() : res.writeHead(502).end())
  const origin = 'http://' + req.headers.host
  const url = new URL(socket || target)
  const headers = {
    ...clean(req.headers),
    host: url.host,
    'x-forwarded-host': req.headers.host,
  }
  if (isolated) {
    delete headers['x-forwarded-host']
    headers.host = isolated === 'public' ? req.headers.host : 'localhost:' + url.port
    if (req.headers.cookie) headers.cookie = req.headers.cookie
    if (req.headers.authorization) headers.authorization = req.headers.authorization
  }
  if (ws) Object.assign(headers, { connection: 'Upgrade', upgrade: 'websocket' })
  if (req.headers.origin) headers.origin = isolated ? origin : target
  delete headers.referer
  const path = socket ? '/' : req.url.slice(strip.length)
  if (!path.startsWith('/') || path.startsWith('//')) return abort()
  const upstream = request({
    hostname: '127.0.0.1',
    port: url.port,
    path,
    method: req.method,
    headers,
    agent: false,
  })
  upstream.setTimeout(15000, () => upstream.destroy())
  upstream.on('error', abort)
  res.once('close', () => upstream.destroy())
  upstream.on('response', (incoming) => {
    if (ws) {
      incoming.destroy()
      return abort()
    }
    incoming.socket.setTimeout(0)
    const h = clean(incoming.headers)
    if (isolated && incoming.headers['set-cookie'])
      h['set-cookie'] = incoming.headers['set-cookie'].map((value) =>
        value.replace(/;\s*domain=[^;]*/gi, ''),
      )
    if (h.location) {
      const next = URL.parse(h.location, new URL(path, target))
      if (
        !next ||
        (next.origin !== target && !(isolated && next.origin === 'http://' + headers.host))
      ) {
        incoming.destroy()
        return abort()
      }
      h.location = origin + strip + next.pathname + next.search + next.hash
    }
    res.writeHead(incoming.statusCode, h)
    res.flushHeaders()
    incoming.on('error', () => res.destroy()).pipe(res)
  })
  if (!ws) return req.pipe(upstream)
  upstream.on('upgrade', (reply, peer, bytes) => {
    peer.setTimeout(0)
    const h = clean(reply.headers)
    res.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n')
    for (const [k, v] of Object.entries(h)) res.write(k + ': ' + v + '\r\n')
    res.write('\r\n')
    if (bytes.length) res.write(bytes)
    if (head.length) peer.write(head)
    peer.on('error', () => res.destroy()).on('close', () => res.destroy())
    res.on('error', () => peer.destroy()).on('close', () => peer.destroy())
    peer.pipe(res).pipe(peer)
  })
  upstream.end()
}
export function activate({ pluginConfig = {} }) {
  const groups = new Map()
  let ctx
  const leases = new Map()
  function lease({ id: owner, generation }, { session, routes, active, release }) {
    check(/^[a-f0-9-]{36}$/.test(session) && Array.isArray(active), 'Invalid lease')
    const key = JSON.stringify([owner, generation, session])
    let entry = leases.get(key)
    if (release) {
      entry?.dispose()
      return {}
    }
    if (!entry) {
      if (!routes) return null
      check(leases.size < 64 && Object.keys(routes).length <= 8, 'Too many routes')
      entry = {
        owner, generation, urls: {},
        groups: [],
        active: new Set(),
        signature: JSON.stringify(routes),
        dispose() {
          clearTimeout(entry.timer)
          for (const group of entry.groups) group.dispose()
          leases.delete(key)
        },
      }
      try {
        for (const [name, paths] of Object.entries(routes)) {
          check(idPattern.test(name) && Object.keys(paths).length <= 16, 'Invalid lease name')
          const id =
            'lease-' +
            createHash('sha256')
              .update(key + ':' + name)
              .digest('hex')
              .slice(0, 30)
          const group = ctx.origin(id)
          entry.groups.push(group)
          entry.urls[name] = group.origin
          for (const [path, targetSpec] of Object.entries(paths)) {
            const port = targetSpec?.port ?? targetSpec
            check(Number.isInteger(port), 'Invalid port')
            const target = endpoint('http://127.0.0.1:' + port, Number(new URL(group.origin).port))
            group.mount(path, (req, res, head) => {
              if (!entry.active.has(name))
                return head !== undefined ? res.destroy() : res.writeHead(503).end()
              return relay(
                req,
                res,
                head,
                target,
                null,
                '',
                targetSpec?.publicHost === true ? 'public' : true,
              )
            })
          }
        }
        leases.set(key, entry)
      } catch (error) {
        entry.dispose()
        throw error
      }
    }
    check(!routes || JSON.stringify(routes) === entry.signature, 'Lease targets changed')
    entry.active = new Set(active)
    clearTimeout(entry.timer)
    entry.timer = setTimeout(entry.dispose, 65000).unref()
    return entry.urls
  }
  function add(id, options) {
    check(idPattern.test(id) && !groups.has(id), 'Invalid or duplicate proxy')
    const conf = typeof options === 'string' ? { target: options } : options
    const group = ctx.origin(id)
    const port = Number(new URL(group.origin).port)
    try {
      if (conf.target) endpoint(conf.target, port)
      else
        check(
          typeof conf.descriptor === 'string' &&
            /^[a-zA-Z0-9_/-]+\.endpoint\.json$/.test(conf.descriptor) &&
            !conf.descriptor.startsWith('/') &&
            /^\/[a-z-]+$/.test(conf.probe),
          'Invalid descriptor',
        )
      const mounts = conf.mounts ?? ['/']
      check(
        Array.isArray(mounts) &&
          mounts.length &&
          mounts.every((p) => /^\/[a-zA-Z0-9_./-]*$/.test(p) && !p.includes('..')),
        'Invalid mounts',
      )
      async function forward(req, res, head, preview = false) {
        const path = req.url.split('?')[0]
        if (
          !groups.has(id) ||
          (preview && !mounts.some((p) => path === p || (p.endsWith('/') && path.startsWith(p))))
        )
          return head !== undefined ? res.destroy() : res.writeHead(404).end()
        if (!conf.target) {
          const info = JSON.parse(ctx.files.read(conf.descriptor).text)
          check(
            Number.isInteger(info.port) && (!conf.socket || Number.isInteger(info.websocket)),
            'Invalid endpoint ports',
          )
          const url = endpoint('http://127.0.0.1:' + info.port, port)
          const response = await fetch(url + conf.probe, {
            redirect: 'error',
            signal: AbortSignal.timeout(1800),
          })
          check(
            response.ok &&
              typeof info.instance === 'string' &&
              info.instance.length >= 16 &&
              (await response.json()).instance === info.instance,
            'Stale service',
          )
          const socket =
            head !== undefined && path === conf.socket
              ? endpoint('http://127.0.0.1:' + info.websocket, port)
              : null
          check(groups.get(id)?.group === group, 'Service removed')
          return relay(req, res, head, url, socket)
        }
        return relay(req, res, head, endpoint(conf.target, port))
      }
      group.mount('/', forward)
      for (const [base, value] of Object.entries(conf.paths ?? {})) {
        const target = endpoint(value, port)
        check(base.endsWith('/'), 'Expected directory prefix')
        group.mount(base, (req, res, head) =>
          relay(req, res, head, target, null, base.slice(0, -1)),
        )
      }
      groups.set(id, { group, forward })
      return { id, url: group.origin + '/' }
    } catch (e) {
      group.dispose()
      throw e
    }
  }
  function close() {
    for (const entry of leases.values()) entry.dispose()
    for (const { group } of groups.values()) group.dispose()
    groups.clear()
  }
  return {
    reconcile(active) {
      for (const entry of leases.values()) {
        if (!active.some(p => p.id === entry.owner && p.generation === entry.generation)) {
          entry.dispose()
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
      if (command === 'list') return { ids: [...groups.keys()] }
      const route = groups.get(id)
      check(command === 'resolve' && route, 'Unknown route')
      return { id, url: route.group.origin + '/' }
    },
    host: {
      bind(context) {
        ctx = context
        for (const [id, conf] of Object.entries(pluginConfig.routes ?? {}))
          try {
            add(id, conf)
          } catch {
            console.error('Invalid proxy:', id)
          }
      },
      close,
      exports: {
        'service.forward'(id, req, res, head) {
          const r = groups.get(id)
          check(r, 'Service unavailable')
          return r.forward(req, res, head, true)
        },
        'service.resolve'(id) {
          const r = groups.get(id)
          check(r, 'Unknown service')
          return { id, url: r.group.origin + '/' }
        },
      },
      manage(action, [id, target]) {
        if (action === 'list')
          return [...groups].map(([id, { group }]) => ({
            id,
            url: group.origin + '/',
          }))
        if (action === 'add') return add(id, target)
        const r = groups.get(id)
        check(r, 'Unknown service')
        if (action === 'remove') {
          groups.delete(id)
          r.group.dispose()
          return { id }
        }
        check(['open', 'resolve'].includes(action), 'Unsupported action')
        return { id, url: r.group.origin + '/' }
      },
    },
  }
}

export function execute(command, payload, context) {
  return context.invoke()
}
