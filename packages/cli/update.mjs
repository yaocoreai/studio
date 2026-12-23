import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { check } from '../contracts/index.mjs'
import { base, version } from '../services/environment.mjs'
import { independentUpdates } from '../services/toolkit-members.mjs'
import { exists, userStudioHome } from '../services/files.mjs'
import { recoverRelease, release } from './release.mjs'
import { cliText } from '../services/language.mjs'

const name = '@yaocoreai/studio'
const globalOnly = 'Run studio update from the npm global installation.'
const restart = 'Save your work and restart running Studio servers and windows.'

// Run npm away from the folder so a project .npmrc cannot redirect a global upgrade.
export async function updateProgram(env, flags, dry) {
  const cwd = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-update-'))
  try {
    const npm = (...args) =>
      execFileSync('npm', args, { cwd, encoding: 'utf8', timeout: 300000 }).trim()
    const target = join(npm('root', '-g'), name)
    check(
      fs.lstatSync(target, { throwIfNoEntry: false })?.isDirectory() &&
        fs.realpathSync(target) === resolve(base),
      globalOnly,
    )
    if (exists(join(userStudioHome(), '.updating', 'release.json'))) {
      check(!dry, 'Interrupted update. Run studio update to recover.')
      return env.release(
        () => check(false, 'Environment update in progress'),
        (mutex) => {
          recoverRelease(mutex)
          console.log(JSON.stringify({ recovered: true }))
        },
      )
    }
    const app = process.platform === 'darwin' ? (await import('./mac-app.mjs')).appCommand : null
    const mode = app && (await app('inspect'))
    const resolveLatest = () => {
      const latest = JSON.parse(npm('view', name + '@latest', 'version', '--json'))
      check(
        typeof latest === 'string' && /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(latest),
        'Version mismatch',
      )
      console.log(JSON.stringify({ program: name, version, latest, app: mode, dryRun: dry }))
      return latest
    }
    if (!dry) {
      release(env, flags, resolveLatest, mode, npm)
      console.log(cliText(restart))
      return
    }
    resolveLatest()
    return await updateEnvironment(env, flags, true)
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true })
  }
}

export async function updateExtensions(env, flags, dry) {
  const state = env.load()
  const targets = [
    ...Object.values(state.toolkits || {}).map(({ id }) => ({ type: 'toolkit', id })),
    ...independentUpdates(state),
  ]
  let failed = false
  for (const { type, id } of targets) {
    try {
      const result = await env.manage(type, 'update', id, { 'dry-run': dry, yes: flags.yes })
      console.log(JSON.stringify({ type, id, result }))
    } catch (error) {
      failed = true
      console.error(JSON.stringify({ type, id, error: cliText(error.message) }))
    }
  }
  return failed
}

export async function updateEnvironment(env, flags, dry) {
  if (flags.all && (await updateExtensions(env, flags, dry))) process.exitCode = 1
}
