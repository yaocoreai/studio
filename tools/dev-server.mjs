import { main } from '../packages/cli/main.mjs'

// The launcher may disappear during initialization, including a trust prompt.
let server,
  closing = false
function disconnected() {
  if (closing) return
  closing = true
  if (!server) process.exit()
  setTimeout(() => process.exit(1), 2500).unref()
  server.close(() => process.exit())
  server.closeAllConnections()
}
function report(message) {
  if (process.connected)
    process.send(message, (error) => {
      if (error && !process.connected) disconnected()
    })
}
if (process.send) {
  process.once('disconnect', disconnected)
  if (!process.connected) disconnected()
}
const app = await main([...process.argv.slice(2), '--debug'], true, '', async (opts, env) => {
  const { developmentPlugins } = await import('./dev-plugins.mjs')
  return developmentPlugins(opts, env)
})
server = app?.server
if (server) {
  server.on('dev-edit', (tab, dirty) => report({ tab, dirty }))
  report({ port: new URL(app.url).port })
} else process.off('disconnect', disconnected)
