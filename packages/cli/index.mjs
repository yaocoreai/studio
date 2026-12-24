#!/usr/bin/env node
import { main } from './main.mjs'
// Keep operations running if a human pipes a report into a reader that closes early.
process.stdout.on('error', error => { if (error.code !== 'EPIPE') throw error })
main(process.argv.slice(2)).catch((error) => {
  if (process.argv.includes('--json')) console.error(JSON.stringify({error: error.message}))
  else console.error(error.message.startsWith('Studio · ') ? error.message : 'Studio · ' + error.message)
  process.exitCode = 1
})
