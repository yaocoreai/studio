import { cliText } from '../packages/services/language.mjs'
import fs from 'node:fs'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { cached, changes, inputs, plan } from './build-plan.mjs'

const owner = process.ppid
const args = process.argv.slice(2)
const desktop = args[0] === '--desktop'
if (desktop) {
  args.shift()
  if (args.includes('--no-open')) throw Error('Desktop development requires a window')
  if (args.includes('--open')) throw Error('Use npm run dev -- --open for the browser')
}
if (!args.includes('--no-open') && !args.includes('--open')) args.unshift('--no-open')
let server,
  builder,
  port,
  timer,
  stopping = false
const edits = new Map()
const launch = (file, args) => fork(new URL(file, import.meta.url), args, { stdio: 'inherit' })

// Only signal children created by this launcher. A child may be blocked in a compiler
// or waiting for interactive approval, so restart and shutdown both need a deadline.
function terminate(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  child.kill('SIGTERM')
  const deadline = setTimeout(() => child.kill('SIGKILL'), 2500)
  child.once('exit', () => clearTimeout(deadline))
}

let watcher
function stop() {
  if (stopping) return
  stopping = true
  clearInterval(timer)
  clearInterval(ownership)
  watcher?.close()
  terminate(builder)
  terminate(server)
}
for (const signal of ['SIGHUP', 'SIGTERM', 'SIGINT']) process.on(signal, stop)
// npm can disappear without forwarding any signal. A browser tab is not the owner.
const ownership = setInterval(() => {
  if (process.ppid !== owner) stop()
}, 1000).unref()
if (owner === 1 && ['dev', 'dev:desktop'].includes(process.env.npm_lifecycle_event)) stop()

// Observe only directories that participate in the build, avoiding dependency trees.
// Periodic reconciliation also catches lost events and replaced directory handles.
function watchInputs() {
  const watches = new Map()
  let pending = true,
    nextAudit = 0,
    retryAt = 0
  function fallback() {
    retryAt = performance.now() + 30000
    pending = true
  }
  function observe(dir) {
    if (retryAt || watches.has(dir)) return
    try {
      const watch = fs.watch(dir, (event, name) => {
        if (
          dir === '.' &&
          name &&
          !/^(packages|plugins|languages|presets|tools|node_modules|package(?:-lock)?\.json|tsconfig\.json)$/.test(
            name,
          )
        )
          return
        if (dir.endsWith('node_modules') && name && name !== '.package-lock.json') return
        pending = true
      })
      watch.on('error', () => {
        watch.close()
        watches.delete(dir)
        fallback()
      })
      watches.set(dir, watch)
    } catch {
      // Some filesystems have no native notifications. Keep polling there.
      fallback()
    }
  }
  function close() {
    for (const watch of watches.values()) watch.close()
    watches.clear()
  }
  return {
    close,
    read() {
      const now = performance.now()
      if (retryAt && now >= retryAt) retryAt = 0
      if (!retryAt && !pending && now < nextAudit) return
      pending = false
      close()
      nextAudit = now + 30000
      observe('.')
      try {
        return inputs(false, observe)
      } catch (error) {
        pending = true
        throw error
      }
    },
  }
}

async function build(reload = false) {
  const flags = ['--incremental']
  if (reload) flags.push('--restart-server')
  builder = launch('./build.mjs', flags)
  let restart = false
  let waiting
  builder.on('message', (message) => {
    if (stopping || !message.ready) return
    restart = message.restart
    function publish() {
      for (const [tab, time] of edits) if (Date.now() - time > 90000) edits.delete(tab)
      if (edits.size) return
      clearInterval(waiting)
      const child = builder
      if (!stopping && child?.connected)
        child.send('publish', (error) => {
          if (error && child === builder && !stopping) terminate(child)
        })
    }
    if (edits.size) {
      console.log(cliText('Waiting for unsaved edits before updating'))
      waiting = setInterval(publish, 300)
    } else publish()
  })
  const [code] = await once(builder, 'exit')
  clearInterval(waiting)
  builder = undefined
  if (!stopping && code !== 0) throw Error(cliText('Build failed'))
  return restart
}

function start() {
  // The existing browser reconnects after a watched server restart.
  const flags = desktop ? ['--desktop', ...args] : port ? args.filter(arg => arg !== '--open') : args
  const child = launch('./dev-server.mjs', port ? [...flags, '--port', port] : flags)
  server = child
  child.on('message', (message) => {
    if (child !== server || stopping) return
    if (message.windowClosed) return stop()
    if (message.port) port = message.port
    if (message.tab) {
      if (message.dirty) edits.set(message.tab, Date.now())
      else edits.delete(message.tab)
    }
  })
  child.once('exit', (code) => {
    if (child !== server || stopping) return
    server = undefined
    if (!port) {
      stop()
      process.exitCode = code ?? 1
    } else console.warn(cliText('Server exited. Edit a source file to retry.'))
  })
  return child
}
async function restart() {
  if (server) {
    const old = server
    server = undefined
    const closed = once(old, 'exit')
    terminate(old)
    await closed
  }
  if (!stopping) start()
}

if (!stopping) {
  const { reuseDevelopment, withDevelopmentStart } = await import('../packages/cli/main.mjs')
  await withDevelopmentStart(async () => {
    if (await reuseDevelopment(args, desktop ? 'launcher' : undefined)) return stop()
    if (!stopping) await build()
    if (stopping) return
    const child = start()
    await new Promise((resolve) => {
      function ready(message) {
        if (message.port) finish()
      }
      function finish() {
        child.off('message', ready)
        child.off('exit', finish)
        resolve()
      }
      child.on('message', ready)
      child.once('exit', finish)
    })
  }, () => stopping)
}
if (!stopping) {
  watcher = watchInputs()
  let last = cached()?.inputs ?? watcher.read(),
    pendingRestart = false,
    busy = false
  timer = setInterval(async () => {
    if (busy || !port) return
    busy = true
    try {
      const current = watcher.read()
      if (!current) return
      const changed = changes(last, current)
      if (!changed.length) return
      last = current
      // Another build can refresh the shared cache while this server still runs old code.
      // A failed build must not consume a pending backend restart.
      pendingRestart ||= plan(changed).restart
      const restartNeeded = await build(pendingRestart)
      pendingRestart = false
      if (!stopping && (restartNeeded || !server)) await restart()
    } catch (error) {
      if (!stopping) console.warn(error.message, cliText('Waiting for changes'))
    } finally {
      busy = false
    }
  }, 900)
}
