import { createHash } from 'node:crypto'
export function createRouter(project) {
  const groups = new Map()
  const valid = /^[a-z][a-z0-9-]{0,38}$/
  function revoke(owner) {
    for (const [host, g] of groups)
      if (g.owner === owner) {
        groups.delete(host)
        for (const s of g.sockets) s.destroy()
      }
  }
  function allocate(owner, id, port) {
    if (!valid.test(id) || !port) throw Error('Invalid origin')
    const key = createHash('sha256')
      .update(JSON.stringify([project, owner.id, id]))
      .digest('hex')
      .slice(0, 24)
    const host = 'web-' + key + '.localhost:' + port
    if (groups.has(host)) throw Error('Origin conflict')
    const origin = 'http://' + host
    const group = { owner, sockets: new Set(), paths: new Map() }
    groups.set(host, group)
    return {
      origin,
      mount(path, handle) {
        if (
          groups.get(host) !== group ||
          !/^\/[a-z0-9A-Z_@./-]*$/.test(path) ||
          path.includes('..') ||
          path.includes('//') ||
          group.paths.has(path) ||
          typeof handle !== 'function'
        )
          throw Error('Route conflict')
        group.paths.set(path, handle)
        return () => group.paths.delete(path)
      },
      dispose() {
        if (groups.get(host) === group) groups.delete(host)
        for (const s of group.sockets) s.destroy()
      },
    }
  }
  function dispatch(req, res, head) {
    const host = req.headers.host,
      g = groups.get(host)
    if (!g) return false
    const ws = head !== undefined
    const fail = (code) => (ws || res.headersSent ? res.destroy() : res.writeHead(code).end())
    const origin = 'http://' + host
    const path = req.url.split('?')[0]
    if (
      !g.owner.active ||
      !path.startsWith('/') ||
      /\/\/|\\|%(2f|5c|2e|00)|(?:^|\/)\.\.?(\/|$)/i.test(path) ||
      (req.headers.origin && req.headers.origin !== origin) ||
      ((ws || !['GET', 'HEAD'].includes(req.method)) && req.headers.origin !== origin) ||
      (['same-site', 'cross-site'].includes(req.headers['sec-fetch-site']) &&
        req.headers['sec-fetch-mode'] !== 'navigate') ||
      (ws && req.headers.upgrade?.toLowerCase() !== 'websocket') ||
      req.headers['service-worker']
    ) {
      fail(403)
      return true
    }
    const route = [...g.paths.keys()]
      .filter((k) => k === path || (k.endsWith('/') && path.startsWith(k)))
      .sort((a, b) => b.length - a.length)[0]
    if (!route) {
      fail(404)
      return true
    }
    const socket = req.socket
    if (!g.sockets.has(socket)) {
      g.sockets.add(socket)
      socket.once('close', () => g.sockets.delete(socket))
    }
    try {
      Promise.resolve(g.paths.get(route)(req, res, head)).catch(() => fail(502))
    } catch {
      fail(502)
    }
    return true
  }
  return { allocate, revoke, dispatch }
}

// Trusted transport methods follow the user's public service binding.
export function selectExport(owners, bindings, name, binding = name, version = 1) {
  const selected = bindings[binding + '@' + version] ?? (version === 1 ? bindings[binding] : undefined)
  const rows = owners.filter(owner => owner.active && (!selected || selected === owner.id)
    && Object.hasOwn(owner.host.exports ?? {}, name) && typeof owner.host.exports[name] === 'function')
  if (rows.length > 1) throw Error('Conflicting provider ' + name)
  return rows[0]
}
