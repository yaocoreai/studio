import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
const worker = fileURLToPath(new URL('./worker.mjs', import.meta.url))
const nativeWorker = fileURLToPath(new URL('./native.mjs', import.meta.url))
export function pool({ native, root } = {}) {
  function terminate(entry) {
    if (entry.native && process.platform !== 'win32' && entry.child.pid) {
      try {
        process.kill(-entry.child.pid, 'SIGKILL')
      } catch {}
    } else entry.child.kill('SIGKILL')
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
    const trusted = native?.(name, code) === true
    if (entry?.native && entry.code === code && !trusted) {
      stop(name)
      return Promise.reject(Error('Native approval revoked'))
    }
    if (entry && (entry.code !== code || entry.native !== trusted)) {
      stop(name)
      entry = null
    }
    if (!entry) {
      const child = trusted
        ? fork(nativeWorker, [root || ''], {
            execArgv: [],
            detached: process.platform !== 'win32',
            stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
            env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR },
          })
        : fork(worker, [], {
            execArgv: ['--permission', '--allow-fs-read=' + worker, '--max-old-space-size=80'],
            stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
            env: {},
          })
      const jobs = new Map()
      entry = { child, jobs, code, transient, native: trusted }
      source = code
      children.set(name, entry)
      child.on('message', (m) => {
        if (trusted && m.idle && !jobs.size && children.get(name) === entry) {
          clearTimeout(entry.idle)
          entry.idle = setTimeout(() => {
            if (children.get(name) === entry && !jobs.size)
              void retire(name, entry.deactivate).catch(() => {})
          }, 5000)
          entry.idle.unref()
        }
        const job = jobs.get(m.id)
        if (!job) return
        if (m.cancelResource) job.cancelResource(m.cancelResource)
        else if (m.call) void job.dispatch(m.call)
        else job(m)
      })
      const end = () => {
        clearTimeout(entry.idle)
        if (children.get(name) === entry) {
          children.delete(name)
          if (entry.native) terminate(entry)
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
      const timer =
        entry.native && signal ? undefined : setTimeout(expire, entry.native ? 30000 : 3000)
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
      finish.cancelResource = (token) => pending.get(token)?.abort()
      let remaining = 32
      finish.dispatch = async ({ token, service, payload, version }) => {
        const reply = { token }
        try {
          if (
            !call ||
            (!(
              entry.native &&
              signal &&
              ['savedBytes', 'verifySaved', 'checkWrites', 'previewText'].includes(
                service?.localResource,
              )
            ) &&
              --remaining < 0) ||
            children.get(name) !== entry
          )
            throw Error('PERMISSION_DENIED')
          const controller = new AbortController()
          pending.set(token, controller)
          signal?.throwIfAborted()
          let last = -Infinity
          const onProgress = (value) => {
            if (
              controller.signal.aborted ||
              !entry.child.connected ||
              performance.now() - last < 100
            )
              return
            last = performance.now()
            entry.child.send({ id, progress: { token, value } }, () => {})
          }
          reply.value = await call({
            id: service,
            payload,
            version,
            signal: controller.signal,
            onProgress,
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
