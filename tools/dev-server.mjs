import { main } from '../packages/cli/main.mjs'

const app = await main([...process.argv.slice(2), '--debug'], true)
if (app?.server) {
  app.server.on('dev-edit', (tab, dirty) => process.send?.({ tab, dirty }))
  process.send?.({ port: new URL(app.url).port })
  process.on('disconnect', () => {
    app.server.close(() => process.exit())
    app.server.closeAllConnections()
  })
}
