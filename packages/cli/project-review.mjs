import { main } from './main.mjs'
import { check, idPattern } from '../contracts/index.mjs'

const [, , action, id, stamp, archive] = process.argv
check(
  process.connected &&
    ['dev', 'deploy'].includes(action) &&
    idPattern.test(id) &&
    /^[0-9a-f]{64}$/.test(stamp) &&
    archive,
  'Invalid build request',
)
process.once('disconnect', () => process.kill(process.pid, 'SIGTERM'))
try {
  const result = await main(
    ['extension', action, id, '--local', '--no-open', '--yes'],
    false,
    '',
    undefined,
    { stamp, archive },
  )
  process.send(
    action === 'dev'
      ? { id, hosted: true, url: result.url, port: result.server.address().port }
      : { id },
  )
} catch {
  process.exitCode = 1
}
if (action !== 'dev' || process.exitCode) process.channel?.unref()
