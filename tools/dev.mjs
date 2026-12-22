import { cliText } from '../packages/services/language.mjs'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { cached, changes, inputs, plan } from './build-plan.mjs'

const args = process.argv.slice(2)
let server,
  builder,
  port,
  timer,
  stopping = false
const edits = new Map()
const launch = (file, args) => fork(new URL(file, import.meta.url), args, { stdio: 'inherit' })

function stop() {
  stopping = true
  clearInterval(timer)
  builder?.kill()
  server?.kill()
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)

async function build(reload = false) {
  const flags = ['--incremental']
  if (reload) flags.push('--restart-server')
  builder = launch('./build.mjs', flags)
  let restart = false
  let waiting
  builder.on('message', (message) => {
    if (!message.ready) return
    restart = message.restart
    function publish() {
      for (const [tab, time] of edits) if (Date.now() - time > 90000) edits.delete(tab)
      if (edits.size) return
      clearInterval(waiting)
      if (builder?.connected) builder.send('publish')
    }
    if (edits.size) {
      console.log(cliText("Waiting for unsaved edits before updating"))
      waiting = setInterval(publish, 300)
    } else publish()
  })
  const [code] = await once(builder, 'exit')
  clearInterval(waiting)
  builder = undefined
  if (code !== 0) throw Error(cliText("Build failed"))
  return restart
}

function start() {
  const child = launch('./dev-server.mjs', port ? [...args, '--port', port, '--no-open'] : args)
  server = child
  child.on('message', (message) => {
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
      clearInterval(timer)
      process.exitCode = code ?? 1
    } else console.warn(cliText("Server exited. Edit a source file to retry."))
  })
}
async function restart() {
  if (server) {
    const old = server
    server = undefined
    const closed = once(old, 'exit')
    old.kill()
    await closed
  }
  if (!stopping) start()
}

await build()
if (!stopping) {
  start()
  let last = cached()?.inputs,
    pendingRestart = false,
    busy = false
  timer = setInterval(async () => {
    if (busy || !port) return
    busy = true
    try {
      const current = inputs()
      if (!last) last = current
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
      if (!stopping) console.warn(error.message, cliText("Waiting for changes"))
    } finally {
      busy = false
    }
  }, 900)
}
