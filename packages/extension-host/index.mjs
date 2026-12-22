import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
const worker = fileURLToPath(new URL('./worker.mjs', import.meta.url))
export function pool() {
  const children = new Map()
  function stop(name) {
    const entry = children.get(name)
    if (entry) {
      children.delete(name)
      clearTimeout(entry.idle)
      entry.child.kill('SIGKILL')
    }
  }
  function run(name, code, request, transient = false) {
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
      child.on('message', (m) => jobs.get(m.id)?.(m))
      const end = () => {
        clearTimeout(entry.idle)
        if (children.get(name) === entry) children.delete(name)
        for (const finish of jobs.values()) finish({ error: "Plugin host exited" })
      }
      child.on('exit', end)
      child.on('error', end)
    }
    // Only stateless permission probes can opt in. A single stateful invocation
    // pins this generation until normal plugin retirement.
    clearTimeout(entry.idle)
    entry.transient &&= transient
    return new Promise((resolve, reject) => {
      const id = randomUUID()
      const timer = setTimeout(() => {
        if (children.get(name) === entry) stop(name)
        finish({ error: "Extension timed out" })
      }, 3000)
      function finish(m) {
        if (!entry.jobs.has(id)) return
        clearTimeout(timer)
        entry.jobs.delete(id)
        if (entry.transient && !entry.jobs.size && children.get(name) === entry) {
          entry.idle = setTimeout(() => {
            if (children.get(name) === entry && !entry.jobs.size) stop(name)
          }, 5000)
          entry.idle.unref()
        }
        if (m.error) reject(Error(m.error))
        else resolve(m.value)
      }
      entry.jobs.set(id, finish)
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
      entry.child.kill('SIGKILL')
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
