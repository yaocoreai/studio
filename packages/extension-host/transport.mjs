import { createServer, request } from 'node:http'
import { once } from 'node:events'

// One private Unix socket per direction. HTTP payloads stay streams, not JSON messages.
export async function listen(path, handle) {
  const server = createServer()
  const sockets = new Set()
  server.on('connection', (s) => {
    sockets.add(s)
    s.on('close', () => sockets.delete(s))
  })
  function receive(req, res, head) {
    const error = () =>
      head !== undefined || res.headersSent ? res.destroy() : res.writeHead(502).end()
    try {
      const args = JSON.parse(
        Buffer.from(req.headers['x-worker-arguments'], 'base64url').toString(),
      )
      delete req.headers['x-worker-arguments']
      Promise.resolve(handle(args, req, res, head)).catch(error)
    } catch {
      error()
    }
  }
  server.on('request', receive)
  server.on('upgrade', receive)
  server.listen(path)
  await once(server, 'listening')
  return () => {
    server.close()
    for (const s of sockets) s.destroy()
  }
}
export function remote(socketPath, action, call) {
  return (...args) => {
    const index = args.findIndex(
      (v, i) =>
        typeof v?.pipe === 'function' && v.headers && typeof args[i + 1]?.write === 'function',
    )
    if (index < 0) return call(action, args)
    const [req, res, head] = args.splice(index)
    const upgrade = head !== undefined
    const fail = () => (upgrade || res.headersSent ? res.destroy() : res.writeHead(502).end())
    const upstream = request({
      socketPath,
      path: req.url,
      method: req.method,
      agent: false,
      headers: {
        ...req.headers,
        'x-worker-arguments': Buffer.from(JSON.stringify([action, args])).toString('base64url'),
      },
    })
    upstream.on('error', fail)
    res.once('close', () => upstream.destroy())
    upstream.on('response', (reply) => {
      if (upgrade) {
        reply.destroy()
        return fail()
      }
      res.writeHead(reply.statusCode, reply.headers)
      res.flushHeaders()
      reply.on('error', () => res.destroy()).pipe(res)
    })
    if (!upgrade) return req.pipe(upstream)
    upstream.on('upgrade', (reply, peer, bytes) => {
      res.write('HTTP/1.1 101 Switching Protocols\r\n')
      for (const [key, value] of Object.entries(reply.headers))
        res.write(key + ': ' + value + '\r\n')
      res.write('\r\n')
      if (bytes.length) res.write(bytes)
      if (head.length) peer.write(head)
      peer.on('error', () => res.destroy()).on('close', () => res.destroy())
      res.on('error', () => peer.destroy()).on('close', () => peer.destroy())
      peer.pipe(res).pipe(peer)
    })
    upstream.end()
  }
}
