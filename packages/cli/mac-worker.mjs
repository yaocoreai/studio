import { main } from './main.mjs'

// Private child entry point. Only the parent selects a folder, via cwd.
if (!process.send) throw Error('Studio app unavailable')
try {
  const resource = process.argv[2]
  const empty = resource === 'empty'
  const args = ['--no-open', '-p', '0']
  if (resource && !empty) {
    if (resource.startsWith('studio://')) args.push('--global', '--readonly', resource)
    else args.push('-w', resource)
  }
  const app = await main(args, false, empty ? 'empty-worker' : 'worker')
  process.send({ port: Number(new URL(app.url).port) })
} catch (error) {
  process.send({ error: error.message }, () => process.exit(1))
}
