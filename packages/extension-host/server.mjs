import { activateMount } from './mount.mjs'
import { executeRequest, updateRequest, stopRequests } from './request.mjs'
import { registerHooks } from 'node:module'
import { readSync } from 'node:fs'
import { deserialize } from 'node:v8'
import { pathToFileURL } from 'node:url'
import { listen, remote } from './transport.mjs'
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@studio/sdk/server')
      return { shortCircuit: true, url: new URL('../sdk/server.mjs', import.meta.url).href }
    if (specifier === 'esbuild') return next(specifier, { ...context, parentURL: import.meta.url })
    return next(specifier, context)
  },
})
const pending = new Map(),
  handlers = new Map()
let seq = 0,
  instance,
  root,
  stop,
  dir,
  closing = false
function read(n) {
  const b = Buffer.alloc(n)
  let offset = 0
  while (offset < n) {
    try {
      const count = readSync(4, b, offset, n - offset)
      if (!count) throw Error('Disconnected')
      offset += count
    } catch (e) {
      if (e.code !== 'EAGAIN') throw e
      Atomics.wait(wait, 0, 0, 1)
    }
  }
  return b
}
const wait = new Int32Array(new SharedArrayBuffer(4))
// Sync SDK operations use a dedicated reply descriptor so they never consume lifecycle messages.
function sync(action, ...args) {
  if (closing) {
    if (action === 'dispose' || action === 'unmount') return
    throw Error('Disconnected')
  }
  process.send({ sync: true, action, args })
  const result = deserialize(read(read(4).readUInt32BE()))
  if (result.error) throw Error(result.error)
  return result.value
}
function call(action, args) {
  const token = ++seq
  return new Promise((resolve, reject) => {
    pending.set(token, { resolve, reject })
    process.send({ token, action, args })
  })
}
const ctx = {
  get files() {
    return Object.fromEntries(
      ['read', 'snapshot', 'locate', 'filter', 'list'].map((name) => [
        name,
        (...args) => sync('file', name, ...args),
      ]),
    )
  },
  ancestors: () => sync('ancestors'),
  origin(id) {
    const origin = sync('origin', id)
    const ids = new Set()
    return {
      origin,
      mount(path, handler) {
        const key = ++seq
        sync('mount', id, path, key)
        handlers.set(key, handler)
        ids.add(key)
        return () => {
          if (handlers.delete(key)) sync('unmount', key)
          ids.delete(key)
        }
      },
      dispose() {
        sync('dispose', id)
        for (const key of ids) handlers.delete(key)
        ids.clear()
      },
    }
  },
  provide(...binding) {
    if (sync('has', ...binding)) return remote(dir + '/up', ['provide', binding], call)
  },
  contract(...binding) {
    if (sync('contract', ...binding)) return (payload) => call(['contract', binding], [payload])
  },
}
async function invoke([op, key], args) {
  if (op === 'execute') return executeRequest(instance, root, key, args[0], call)
  if (op === 'mount') return handlers.get(key)(...args)
  if (op === 'export') return instance.host.exports[key](...args)
  if (op === 'manage') return instance.host.manage(...args)
  if (op === 'invoke') return instance.invoke(...args)
  if (op === 'reconcile') return instance.reconcile?.(...args)
  if (op === 'handle')
    return instance.handle(ctx.files, ...args, (...input) => call(['endpoint', key], input))
  throw Error('Unsupported worker operation')
}
process.on('disconnect', () => {
  stopRequests()
  process.exit(0)
})
process.on('message', async (m) => {
  if (m.update) return updateRequest(m.update, m.token, m.value)
  if (m.reply) {
    const p = pending.get(m.reply)
    pending.delete(m.reply)
    if (p) m.error ? p.reject(Error(m.error)) : p.resolve(m.value)
    return
  }
  try {
    let value
    if (m.init) {
      dir = m.dir
      const module = await import(pathToFileURL(m.file))
      root = m.options.root
      instance = m.mount ? await activateMount(module, m.options) : await module.activate(m.options)
      if (m.scoped && typeof instance.execute !== 'function') throw Error('Missing request handler')
      stop = await listen(dir + '/down', ([op, args], ...http) => invoke(op, [...args, ...http]))
      await instance.host?.bind?.(ctx)
      for (const name of m.names)
        if (typeof instance.host?.exports?.[name] !== 'function')
          throw Error('Missing export ' + name)
      if (m.management && typeof instance.host?.manage !== 'function')
        throw Error('Missing CLI handler')
      if (m.services && typeof instance.invoke !== 'function')
        throw Error('Missing service handler')
      if (m.endpoint && typeof instance.handle !== 'function')
        throw Error('Missing endpoint handler')
    } else if (m.stop) {
      closing = true
      stopRequests()
      stop?.()
      await instance?.host?.close?.()
      await instance?.dispose?.()
      process.exit(0)
    } else value = await invoke(m.action, m.args)
    process.send({ reply: m.id, value })
  } catch (e) {
    process.send({ reply: m.id, error: String(e.message).slice(0, 512) })
  }
})
