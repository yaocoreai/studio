import { randomUUID } from 'node:crypto'
import { fork } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { serialize } from 'node:v8'
import { listen, remote } from '../extension-host/transport.mjs'
import { check } from '../contracts/index.mjs'
import { digest } from './extension-store.mjs'

export function serverWorker(row, options, authorize = () => true) {
  const mount = row.meta.mount
  const server = mount ? { entry: mount.entry } : row.meta.server
  const names = server.exports ?? []
  let live,
    active = []
  let context, starting
  async function start(ctx) {
    check(!live && authorize() && digest(row.path) === row.hash, 'Server package changed')
    // Leave room for the socket names on macOS even with a nested temporary profile.
    const parent = Buffer.byteLength(tmpdir()) > 85 ? '/tmp' : tmpdir()
    const dir = mkdtempSync(join(parent, 'sw-'))
    const groups = new Map(),
      unmount = new Map(),
      pending = new Map()
    let child,
      stop,
      seq = 0
    const session = (live = {
      dir,
      close,
      call,
      callbacks: new Map(),
      requests: new Map(),
      ready: false,
      update: (update, token, value) => {
        if (child?.connected) child.send({ update, token, value }, () => {})
      },
    })
    function terminate() {
      if (child?.pid) {
        try {
          process.kill(-child.pid, 'SIGKILL')
        } catch {}
      }
    }
    function close() {
      if (live !== session) return
      live = undefined
      for (const request of session.requests.values()) request.close()
      let retired = false
      const retire = () => {
        if (retired) return
        retired = true
        process.off('exit', terminate)
        terminate()
      }
      stop?.()
      for (const g of groups.values()) g.dispose()
      for (const p of pending.values()) p.reject(Error('Provider disconnected'))
      pending.clear()
      session.callbacks.clear()
      if (child?.connected) child.send({ stop: true }, () => {})
      if (child?.exitCode != null || child?.signalCode != null) retire()
      else {
        const timer = setTimeout(retire, 600).unref()
        child?.once('exit', () => {
          clearTimeout(timer)
          retire()
        })
      }
      rmSync(dir, { recursive: true, force: true })
    }
    async function call(action, args, init) {
      check(authorize() && live === session && child?.connected, 'Inactive provider')
      const id = ++seq
      return new Promise((resolve, reject) => {
        const timer =
          action?.[0] === 'execute' && session.requests.get(action[1])?.controlled
            ? undefined
            : setTimeout(() => {
                pending.delete(id)
                reject(Error('Server worker timeout'))
              }, mount ? 15000 : 60000)
        pending.set(id, {
          resolve: (v) => {
            clearTimeout(timer)
            resolve(v)
          },
          reject: (e) => {
            clearTimeout(timer)
            reject(e)
          },
        })
        child.send({ id, action, args, ...init }, (err) => {
          if (err) {
            pending.get(id)?.reject(err)
            pending.delete(id)
          }
        })
      })
    }
    function sync(action, [name, ...args]) {
      check(live === session && authorize(), 'Inactive provider')
      switch (action) {
        case 'file':
          check(
            ['locate', 'read', 'list', 'snapshot', 'filter'].includes(name),
            'Invalid file operation',
          )
          if (name === 'snapshot') {
            const { bytes, revision } = ctx.files.snapshot(args[0], args[1], false, false)
            return { bytes, revision }
          }
          if (name === 'locate') {
            const { p, managed } = ctx.files.locate(args[0])
            return { p, managed }
          }
          return ctx.files[name](...args)
        case 'ancestors':
          return ctx.ancestors()
        case 'has':
          return !!ctx.provide(name, ...args)
        case 'contract':
          return !!ctx.contract(name, ...args)
        case 'origin': {
          const g = ctx.origin(name)
          groups.set(name, g)
          return g.origin
        }
        case 'mount': {
          const [path, key] = args
          unmount.set(
            key,
            groups.get(name).mount(path, remote(dir + '/down', ['mount', key], call)),
          )
          return
        }
        case 'unmount':
          unmount.get(name)?.()
          unmount.delete(name)
          return
        case 'dispose':
          groups.get(name)?.dispose()
          groups.delete(name)
          return
        default:
          throw Error('Unknown worker operation')
      }
    }
    function dispatch([op, binding], args) {
      check(live === session && authorize(), 'Inactive provider')
      if (op === 'request' || op === 'cancel') {
        const request = session.requests.get(binding)
        check(request && authorize(), 'PERMISSION_DENIED')
        return op === 'cancel' ? request.cancel(args[0]) : request.dispatch(...args)
      }
      if (op === 'endpoint') {
        const callback = session.callbacks.get(binding)
        check(callback, 'Expired endpoint request')
        return callback(...args)
      }
      check(['provide', 'contract'].includes(op), 'Invalid service')
      return ctx[op](...binding)(...args)
    }
    try {
      stop = await listen(dir + '/up', ([op, args], ...http) => dispatch(op, [...args, ...http]))
      if (live !== session) stop()
      check(live === session && authorize(), 'Inactive provider')
      child = fork(new URL('../extension-host/server.mjs', import.meta.url), [], {
        cwd: row.path,
        execArgv: [],
        detached: true,
        serialization: 'advanced',
        stdio: ['ignore', 'ignore', 'inherit', 'ipc', 'pipe'],
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          TMPDIR: tmpdir(),
          NODE_ENV: 'production',
        },
      })
      process.once('exit', terminate)
      child.on('error', close).once('exit', close)
      child.stdio[4].on('error', close)
      child.on('message', async (m) => {
        if (live !== session) return
        if (m.reply) {
          const p = pending.get(m.reply)
          pending.delete(m.reply)
          if (p) m.error ? p.reject(Error(m.error)) : p.resolve(m.value)
          return
        }
        if (m.sync) {
          let data
          try {
            data = serialize({ value: sync(m.action, m.args) })
          } catch (e) {
            data = serialize({ error: e.message })
          }
          const size = Buffer.alloc(4)
          size.writeUInt32BE(data.length)
          child.stdio[4].write(Buffer.concat([size, data]))
          return
        }
        try {
          const value = await dispatch(m.action, m.args)
          if (child.connected) child.send({ reply: m.token, value })
        } catch (e) {
          if (child.connected) child.send({ reply: m.token, error: e.message })
        }
      })
      await call(null, [], {
        init: true,
        mount: !!mount,
        file: join(row.path, server.entry),
        options,
        dir,
        names,
        endpoint: server.endpoint,
        management: !!server.cli,
        scoped: row.meta.provides?.some((p) => !p.runtime),
        services: row.meta.provides?.some((p) => p.runtime === 'server'),
      })
      session.ready = true
      await call(['reconcile'], [active])
    } catch (e) {
      close()
      throw e
    }
  }
  function bind(ctx) {
    context = ctx
    if (!authorize()) return
    if (
      !row.meta.provides?.some((p) => !p.runtime) ||
      server.endpoint ||
      server.cli ||
      names.length ||
      row.meta.provides?.some((p) => p.runtime === 'server')
    )
      return ensure()
  }
  async function ensure() {
    check(context && authorize(), 'PERMISSION_DENIED')
    if (!live && !starting) {
      const opening = start(context).finally(() => {
        if (starting === opening) starting = undefined
      })
      starting = opening
    }
    await starting
    check(live?.ready && authorize(), 'Inactive provider')
    return live
  }
  async function request(input, callback, signal) {
    signal?.throwIfAborted()
    const session = await ensure()
    signal?.throwIfAborted()
    const key = randomUUID()
    const pending = new Map()
    let remaining = 32
    const close = () => {
      session.requests.delete(key)
      for (const controller of pending.values()) controller.abort()
      pending.clear()
    }
    const abort = () => {
      session.update(key)
      close()
    }
    session.requests.set(key, {
      controlled: !!signal,
      close,
      cancel: (token) => pending.get(token)?.abort(),
      async dispatch(token, id, payload, version) {
        const batch =
          signal &&
          ['savedBytes', 'verifySaved', 'checkWrites', 'previewText'].includes(id?.localResource)
        check(
          (batch || --remaining >= 0) && pending.size < 32 && !pending.has(token),
          'PERMISSION_DENIED',
        )
        const controller = new AbortController()
        pending.set(token, controller)
        let last = -Infinity
        const onProgress = (value) => {
          if (controller.signal.aborted || performance.now() - last < 100) return
          last = performance.now()
          session.update(key, token, value)
        }
        try {
          return await callback({ id, payload, version, signal: controller.signal, onProgress })
        } catch (error) {
          throw Error(/^[A-Z_]+$/.test(error.message) ? error.message : 'SERVICE_FAILED')
        } finally {
          pending.delete(token)
        }
      },
    })
    signal?.addEventListener('abort', abort, { once: true })
    try {
      const value = await session.call(['execute', key], [input])
      check(live === session && authorize(), 'PROVIDER_INACTIVE')
      return value
    } catch (error) {
      if (error.message === 'Server worker timeout') session.close()
      throw error
    } finally {
      signal?.removeEventListener('abort', abort)
      close()
    }
  }
  const invoke = async (...args) => (await ensure()).call(['invoke'], args)
  return {
    id: row.id,
    request,
    running: () => !!live,
    active: false,
    namespace: server.namespace,
    invoke,
    execute: (_command, _payload, ctx) => ctx.invoke(),
    reconcile(rows) {
      active = rows
      const session = live
      if (session?.ready) session.call(['reconcile'], [rows]).catch(session.close)
    },
    requestLimit: server.requestLimit ?? 1024 * 1024,
    uploadHeader: server.uploadHeader,
    uploadLimit: server.uploadLimit,
    async handle(_files, body, upload, callback) {
      const session = live
      check(session?.ready, 'Inactive provider')
      const key = randomUUID()
      session.callbacks.set(key, callback)
      try {
        return await session.call(['handle', key], [body, upload])
      } finally {
        session.callbacks.delete(key)
      }
    },
    host: {
      bind,
      close() {
        context = undefined
        starting = undefined
        live?.close()
      },
      suspend() {
        starting = undefined
        live?.close()
      },
      manage: async (...args) => (await ensure()).call(['manage'], args),
      exports: Object.fromEntries(
        names.map((name) => [
          name,
          (...args) => {
            check(live, 'Inactive provider')
            return remote(live.dir + '/down', ['export', name], live.call)(...args)
          },
        ]),
      ),
    },
  }
}
