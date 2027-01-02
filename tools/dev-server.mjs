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
const args = process.argv.slice(2)
const desktop = args[0] === '--desktop'
if (desktop) args.shift()
const launcher = desktop ? await import('../clients/launcher/mac-app.mjs') : null
const client = launcher?.createClient()
const app = await main([...args, '--debug'], true, client, async (opts, env) => {
  const { developmentPlugins } = await import('./dev-plugins.mjs')
  return developmentPlugins(opts, env)
})
server = app?.server
if (server) {
  server.on('dev-edit', (tab, dirty) => report({ tab, dirty }))
  const port = new URL(app.url).port
  if (desktop) {
    const { discover } = await import('../packages/sdk/client.mjs')
    const session = await discover(undefined, undefined, port)
    if (!session?.dev || !session.terminal || session.clientId !== client.id)
      throw Error('Development client unavailable')
    let ready = false
    const result = await launcher.openSession(session, 'window', (child) => {
      // Retire only this server's window on shutdown or backend replacement.
      const close = () => child.kill('SIGTERM')
      process.once('exit', close)
      child.once('exit', () => {
        process.off('exit', close)
        if (ready && !closing) report({ windowClosed: true })
      })
    })
    ready = true
    if (result.mode === 'browser') console.warn('Studio · Using the default browser')
  }
  report({ port })
} else process.off('disconnect', disconnected)
