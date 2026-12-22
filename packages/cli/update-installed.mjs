import fs from 'node:fs'
import { registerWorker } from '../services/update-lock.mjs'
import { join, resolve } from 'node:path'
import { main } from './main.mjs'
import { check } from '../contracts/index.mjs'
import { base, environment, version } from '../services/environment.mjs'
import { cliText } from '../services/language.mjs'
import { json, mkdir, userStudioHome } from '../services/files.mjs'
import { updateEnvironment } from './update.mjs'

try {
  const [phase, expected, ...args] = process.argv.slice(2)
  check(expected === version, 'Version mismatch')
  const mutex = join(userStudioHome(), '.updating')
  registerWorker(mutex)
  const journal = json(join(mutex, 'release.json'))
  if (phase === 'prepare') {
    const env = environment({ home: join(mutex, 'next') })
    const previous = env.load()
    await updateEnvironment(
      env,
      { all: args.includes('--all'), yes: args.includes('--yes') },
      false,
    )
    if (!process.exitCode) {
      const changed = env.inspect(
        (row) => !row.removed && previous.entries[row.type + ':' + row.id]?.hash !== row.hash,
      )
      check(
        changed.every((row) => row.meta && !row.changed),
        'Invalid extension record',
      )
    }
    if (journal.mode && !process.exitCode) {
      const { writeLauncher } = await import('./mac-app.mjs')
      const stage = join(mutex, 'launcher')
      mkdir(stage)
      writeLauncher(stage, journal.mode, join(journal.program, 'packages/cli'))
    }
  } else {
    check(resolve(base) === journal.program, 'Invalid transaction record')
    check(phase === 'verify' || phase === 'index', 'Invalid transaction record')
    if (phase === 'verify' && journal.mode) {
      const { appCommand } = await import('./mac-app.mjs')
      check((await appCommand('inspect')) === journal.mode, 'Studio.app conflict')
    }
    if (phase === 'index') {
      const marker = join(mutex, 'committed.json')
      check(
        JSON.stringify(json(marker)) === JSON.stringify({ ...journal, committed: true }),
        'Invalid transaction record',
      )
      await main(['update', ...args], false, '', true)
      if (!process.exitCode) fs.renameSync(marker, join(mutex, 'release.json'))
    }
  }
} catch (error) {
  console.error(cliText(error.message))
  process.exitCode = 1
}
