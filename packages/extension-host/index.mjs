import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
const worker = fileURLToPath(new URL('./worker.mjs', import.meta.url))
export function pool() {
  function terminate(entry) {
    entry.child.kill('SIGKILL')
  }
  const children = new Map()
  function stop(name) {
    const entry = children.get(name)
    if (entry) {
      children.delete(name)
      clearTimeout(entry.idle)
      terminate(entry)
    }
  }
  function run(name, code, request, transient = false, call, deactivate, signal) {
    signal?.throwIfAborted()
    let entry = children.get(name),
      source
    if (entry && entry.code !== code) {
      stop(name)
      entry = null
    }
    if (!entry) {
      const child = fork(worker, [], {
        execArgv: ['--permission', '--allow-fs-read=' + worker, '--max-old-space-size=80'],
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        env: {},
      })
      const jobs = new Map()
      entry = { child, jobs, code, transient }
      source = code
      children.set(name, entry)
      child.on('message', (m) => {
        const job = jobs.get(m.id)
        if (!job) return
        if (m.call) void job.dispatch(m.call)
        else job(m)
      })
      const end = () => {
        clearTimeout(entry.idle)
        if (children.get(name) === entry) {
          children.delete(name)
        }
        for (const finish of jobs.values()) finish({ error: 'Plugin host exited' })
      }
      child.on('exit', end)
      child.on('error', end)
    }
    if (deactivate) entry.deactivate = deactivate
    clearTimeout(entry.idle)
    entry.transient &&= transient
    return new Promise((resolve, reject) => {
      const id = randomUUID()
      const expire = () => {
        if (children.get(name) === entry) {
          if (entry.jobs.size === 1) stop(name)
          else if (entry.child.connected) entry.child.send({ id, cancel: true }, () => {})
        }
        finish({ error: 'Extension timed out' })
      }
      const pending = new Map()
      const cancel = () => {
        for (const controller of pending.values()) controller.abort()
        if (entry.child.connected) entry.child.send({ id, cancel: true }, () => {})
      }
      const timer = setTimeout(expire, 3000)
      function finish(m) {
        if (!entry.jobs.has(id)) return
        clearTimeout(timer)
        signal?.removeEventListener('abort', cancel)
        for (const controller of pending.values()) controller.abort()
        entry.jobs.delete(id)
        if (m.held !== undefined) entry.held = m.held
        if (entry.transient && !entry.held && !entry.jobs.size && children.get(name) === entry) {
          entry.idle = setTimeout(() => {
            if (children.get(name) === entry && !entry.jobs.size)
              void retire(name, entry.deactivate).catch(() => {})
          }, 5000)
          entry.idle.unref()
        }
        if (m.error) reject(Error(m.error))
        else resolve(m.value)
      }
      let remaining = 32
      finish.dispatch = async ({ token, service, payload, version }) => {
        const reply = { token }
        try {
          if (!call || --remaining < 0 || children.get(name) !== entry)
            throw Error('PERMISSION_DENIED')
          const controller = new AbortController()
          pending.set(token, controller)
          signal?.throwIfAborted()
          reply.value = await call({
            id: service,
            payload,
            version,
            signal: controller.signal,
          })
        } catch (error) {
          reply.error = /^[A-Z_]+$/.test(error.message) ? error.message : 'SERVICE_FAILED'
        }
        pending.delete(token)
        if (entry.jobs.has(id) && entry.child.connected)
          entry.child.send({ id, reply }, (error) => {
            if (error) finish({ error: 'Extension communication failed' })
          })
      }
      entry.jobs.set(id, finish)
      signal?.addEventListener('abort', cancel, { once: true })
      entry.child.send({ id, source, request }, (e) => {
        if (e) finish({ error: e.message })
      })
    })
  }
  // Remove the old generation before accepting another request for the same ID.
  async function retire(name, command) {
    const entry = children.get(name)
    if (!entry) return
    clearTimeout(entry.idle)
    const done = command && run(name, entry.code, { kind: 'lifecycle', command, payload: {} })
    children.delete(name)
    try {
      if (done) await done
    } finally {
      terminate(entry)
    }
  }
  return {
    retire,
    run,
    stop,
    close() {
      for (const id of children.keys()) stop(id)
    },
    children,
  }
}
