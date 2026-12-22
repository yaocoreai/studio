import { main } from './main.mjs'

// Private child entry point. Only the parent selects a workspace, via cwd.
if (!process.send) throw Error('Studio app unavailable')
try {
  const app = await main(['--no-open', '-p', '0'], false, 'worker')
  process.send({ port: app.server.address().port })
} catch (error) {
  process.send({ error: error.message }, () => process.exit(1))
}
