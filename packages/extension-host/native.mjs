// Only forked for a host whose exact bundle was approved by the user.
import { createRequire } from 'node:module'
import { isAbsolute, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
const tasks = new Map()
const holds = new Set()
const jobs = new Map()
let execute
const held = () => tasks.size + holds.size > 0
function notify() {
  if (process.connected) process.send({ idle: !held() })
}
function context(id, pending) {
  const ctx = {
    root: process.argv[2] || '',
    signal: jobs.get(id).signal,
    services: {
      call(service, payload = {}, options = {}) {
        if (!jobs.has(id) || pending.size >= 32) return Promise.reject(Error('UNAVAILABLE'))
        const token = randomUUID()
        return new Promise((resolve, reject) => {
          const cancel = () => {
            if (process.connected) process.send({ id, cancelResource: token })
          }
          options.signal?.throwIfAborted()
          options.signal?.addEventListener('abort', cancel, { once: true })
          pending.set(token, {
            resolve,
            reject,
            progress(value) {
              if (options.signal?.aborted) return
              try {
                options.onProgress?.(value)
              } catch (error) {
                cancel()
                reject(error)
              }
            },
            cleanup: () => options.signal?.removeEventListener('abort', cancel),
          })
          process.send({ id, call: { token, service, payload, version: options.version } })
        })
      },
    },
    project: {
      list(base, folder = '') {
        return ctx.services.call({ projectList: true }, { base, folder })
      },
    },
    resources: {
      exportTexts(paths) {
        return this.request('exportTexts', paths)
      },
      read(path) {
        return this.request('read', path)
      },
      list(path) {
        return this.request('list', path)
      },
      savedBytes(paths, options) {
        return ctx.services.call({ localResource: 'savedBytes' }, { paths }, options)
      },
      verifySaved(entries, options) {
        return ctx.services.call({ localResource: 'verifySaved' }, { entries }, options)
      },
      checkWrites(paths) {
        return ctx.services.call({ localResource: 'checkWrites' }, { paths })
      },
      previewFile(path) {
        return this.request('previewFile', path)
      },
      previewText(path, text) {
        return ctx.services.call({ localResource: 'previewText' }, { path, text })
      },
      request(operation, path) {
        return ctx.services.call({ localResource: operation }, { path })
      },
    },
    keepAlive(reason) {
      if (typeof reason !== 'string' || !reason.trim() || holds.size >= 32)
        throw Error('Invalid hold')
      const token = randomUUID()
      holds.add(token)
      return () => {
        holds.delete(token)
        notify()
      }
    },
    tasks: {
      async start(name, file, args = [], cwd = process.argv[2]) {
        if (!cwd || (!isAbsolute(cwd) && !process.argv[2]) || tasks.has(name) || tasks.size >= 16)
          throw Error('TASK_UNAVAILABLE')
        const child = spawn(file, args, {
          cwd: resolve(process.argv[2] || '', cwd),
          stdio: 'ignore',
          shell: false,
        })
        tasks.set(name, child)
        child.once('close', () => {
          if (tasks.get(name) === child) tasks.delete(name)
          notify()
        })
        await once(child, 'spawn')
        return name
      },
      stop(name) {
        return tasks.get(name)?.kill() ?? false
      },
      list() {
        return [...tasks.keys()]
      },
    },
  }
  return ctx
}
process.on('disconnect', () => {
  for (const child of tasks.values()) child.kill()
  process.exit()
})
process.on('message', async ({ id, source, request, cancel, reply, progress }) => {
  if (progress) {
    jobs.get(id)?.pending.get(progress.token)?.progress?.(progress.value)
    return
  }
  if (cancel) {
    jobs.get(id)?.abort()
    return
  }
  if (reply) {
    const pending = jobs.get(id)?.pending
    const waiter = pending?.get(reply.token)
    if (!waiter) return
    pending.delete(reply.token)
    waiter.cleanup()
    if (reply.error) waiter.reject(Error(reply.error))
    else waiter.resolve(reply.value)
    return
  }
  const job = new AbortController()
  job.pending = new Map()
  jobs.set(id, job)
  try {
    if (source !== undefined)
      execute = Function(
        'require',
        '"use strict";\n' + source + '\nreturn execute',
      )(createRequire(import.meta.url))
    const value = await execute(request, context(id, job.pending))
    const packet = JSON.stringify({ id, value: value ?? null, held: held() })
    if (Buffer.byteLength(packet) > 4194304) throw Error()
    if (process.connected) process.send(JSON.parse(packet))
  } catch {
    if (process.connected) process.send({ id, error: 'Extension execution failed', held: held() })
  } finally {
    jobs.delete(id)
    for (const w of job.pending.values()) {
      w.cleanup()
      w.reject(Error('UNAVAILABLE'))
    }
  }
})
