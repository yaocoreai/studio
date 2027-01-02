import {productClient,installation} from './client-catalog.mjs'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { check } from '../contracts/index.mjs'
import { base, version } from '../services/environment.mjs'
import { independentUpdates } from '../services/toolkit-members.mjs'
import { exists, userStudioHome } from '../services/files.mjs'
import { recoverRelease, release } from './release.mjs'
import { report } from './output.mjs'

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
          report('Update recovery', { recovered: true }, flags.json)
        },
      )
    }
    const app = installation?.platform===process.platform ? (await productClient())?.inspectInstallation : null
    const mode = app && (await app())
    let summary
    const resolveLatest = () => {
      const latest = JSON.parse(npm('view', name + '@latest', 'version', '--json'))
      check(
        typeof latest === 'string' && /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(latest),
        'Version mismatch',
      )
      summary = { program: name, version, latest, app: mode, dryRun: dry }
      if (!flags.json) report('Update plan', summary)
      return latest
    }
    if (!dry) {
      const result = release(env, flags, resolveLatest, mode, npm)
      return report('Update result', {...summary, ...result, restart}, flags.json)
    }
    resolveLatest()
    const result = await updateEnvironment(env, flags, true)
    return report('Update preview', {...summary, ...result}, flags.json)
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true })
  }
}

export async function updateExtensions(env, flags, dry, results = []) {
  const state = env.load()
  const targets = [
    ...Object.values(state.toolkits || {}).map(({ id }) => ({ type: 'toolkit', id })),
    ...independentUpdates(state),
  ]
  let failed = false
  for (const { type, id } of targets) {
    try {
      const result = await env.manage(type, 'update', id, { 'dry-run': dry, yes: flags.yes, locale: 'en' })
      const row = { type, id, result }
      results.push(row)
      if (!flags.json) report('Extension update', row)
    } catch (error) {
      failed = true
      const row = { type, id, error: error.message }
      results.push(row)
      if (!flags.json) report('Extension update failed', row, false, process.stderr)
    }
  }
  return failed
}

export async function updateEnvironment(env, flags, dry) {
  const extensions = []
  if (flags.all && (await updateExtensions(env, flags, dry, extensions))) process.exitCode = 1
  return {extensions}
}
