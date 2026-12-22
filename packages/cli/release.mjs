import fs from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { check } from '../contracts/index.mjs'
import { atomic, exists, hash, json, mkdir, userStudioHome } from '../services/files.mjs'
import { cliText } from '../services/language.mjs'
import { base, digest, environment, version } from '../services/environment.mjs'

const conflict = 'Package changed after preview. Review again.'
const recoveryError = 'Update failed. Recovery record kept.'
const program = resolve(base)
const homePath = () => userStudioHome()
const appPath = () => join(dirname(homePath()), 'Applications', 'Studio.app')
const modulePath = join('@yaocoreai', 'studio')
const lockName = 'extensions.lock.json'
const dirs = [
  'plugins',
  'skills',
  'skills/official',
  'skills/community',
  'skills/local',
  'backups',
  'themes',
  'icons',
  'languages',
  'templates',
  'storage',
  'workspaces',
  'logs',
  'cache',
]
const extension = /^(plugins|skills\/(official|community))\/[a-z][a-z0-9-]{0,62}$/
const backup = /^backups\/(sync|plugin-[a-z0-9-]+|skill-[a-z0-9-]+|toolkit-[a-z0-9-]+)-\d+$/

function relativeEntry(row) {
  const folder =
    row.type === 'plugin'
      ? 'plugins'
      : row.source === 'builtin'
        ? 'skills/official'
        : 'skills/community'
  const name = folder + '/' + row.id
  check(extension.test(name), conflict)
  return name
}

function paths(mutex, journal, target = program) {
  check(
    typeof journal.id === 'string' &&
      /^[a-f0-9-]{36}$/.test(journal.id) &&
      journal.program === target &&
      typeof journal.install === 'boolean' &&
      typeof journal.committed === 'boolean' &&
      Array.isArray(journal.moves),
    recoveryError,
  )
  const prefix = join(dirname(target), '.studio-update-' + journal.id)
  const staged = join(prefix, process.platform === 'win32' ? '' : 'lib', 'node_modules', modulePath)
  const next = join(mutex, 'next')
  function locations(name, index) {
    if (name === 'program') {
      check(journal.install, recoveryError)
      return [target, staged, join(prefix, 'previous')]
    }
    if (name === 'app') {
      check(process.platform === 'darwin', recoveryError)
      return [appPath(), join(mutex, 'launcher'), join(mutex, 'previous-app')]
    }
    check(
      extension.test(name) ||
        backup.test(name) ||
        dirs.includes(name) ||
        [lockName, 'config.json', 'AGENTS.md'].includes(name),
      recoveryError,
    )
    return [join(homePath(), name), join(next, name), join(mutex, 'previous-' + index)]
  }
  return { prefix, staged, next, locations }
}

function identity(path) {
  const stat = fs.lstatSync(path, { throwIfNoEntry: false, bigint: true })
  if (!stat) return null
  check(!stat.isSymbolicLink(), conflict)
  return String(stat.dev) + '-' + String(stat.ino)
}

// The child owns both renames. If the coordinator dies between them the
// child finishes the pair. If the child dies, the coordinator still has the log.
function swapProgram(oldRoot, direction) {
  execFileSync(process.execPath, [join(oldRoot, 'packages/cli/update-swap.mjs'), direction], {
    stdio: 'inherit',
  })
}

export function performSwap(mutex, direction) {
  const journal = json(join(mutex, 'release.json'))
  check(!journal.committed && ['install', 'restore'].includes(direction), recoveryError)
  const restoring = direction === 'restore'
  const { locations, prefix } = paths(mutex, journal, journal.program)
  const [live, staged, saved] = locations('program')
  check(
    program === (restoring ? saved : live) && identity(prefix) === journal.prefixId,
    recoveryError,
  )
  const step = journal.moves.find((row) => row.name === 'program')
  const source = restoring ? saved : staged
  const away = restoring ? staged : saved
  check(!exists(away) && fs.realpathSync(dirname(away)) === dirname(away), recoveryError)
  checkObject(
    'program',
    live,
    restoring ? step.replacement : step.original,
    restoring ? step.newHash : step.oldHash,
  )
  checkObject(
    'program',
    source,
    restoring ? step.original : step.replacement,
    restoring ? step.oldHash : step.newHash,
  )
  fs.renameSync(live, away)
  try {
    fs.renameSync(source, live)
  } catch (error) {
    if (!exists(live)) fs.renameSync(away, live)
    throw error
  }
}

function cleanup(mutex, journal) {
  const { prefix } = paths(mutex, journal)
  if (journal.install && exists(prefix)) {
    check(identity(prefix) === journal.prefixId, recoveryError)
    fs.rmSync(prefix, { force: true, recursive: true })
  }
  fs.unlinkSync(join(mutex, 'release.json'))
}

// Directory identity alone does not detect a file edited in place during an
// interruption. Check managed contents too, without walking npm dependency links.
function fingerprint(name, path) {
  if (name === 'program') return digest(path, { npmTree: true })
  if (fs.lstatSync(path).isDirectory()) return digest(path)
  return hash(fs.readFileSync(path))
}

function checkObject(name, path, expected, content) {
  check(
    fs.realpathSync(path) === path &&
      identity(path) === expected &&
      fingerprint(name, path) === content,
    recoveryError,
  )
}

// Each record describes a move before its first rename. Validate every record
// before changing anything, then recheck the affected objects at the rename.
function recoveryPlan(mutex, journal) {
  const { locations, prefix } = paths(mutex, journal)
  if (journal.install && exists(prefix)) check(identity(prefix) === journal.prefixId, recoveryError)
  const seen = new Set()
  const plan = []
  for (let i = journal.moves.length - 1; i >= 0; i--) {
    const { name, original, replacement, directory, oldHash, newHash } = journal.moves[i]
    check(typeof name === 'string' && !seen.has(name), recoveryError)
    seen.add(name)
    const [live, staged, saved] = locations(name, i)
    check(
      typeof directory === 'boolean' &&
        directory === dirs.includes(name) &&
        [original, replacement].every(
          (value) => value === null || (typeof value === 'string' && /^\d+-\d+$/.test(value)),
        ) &&
        (original || replacement) &&
        original !== replacement,
      recoveryError,
    )
    if (name === 'program' || name === 'app') check(original && replacement, recoveryError)
    if (directory || backup.test(name) || ['config.json', 'AGENTS.md'].includes(name))
      check(!original && replacement, recoveryError)
    if (journal.committed) {
      if (directory) check(identity(live) === replacement, recoveryError)
      else if (replacement) checkObject(name, live, replacement, newHash)
      else check(!exists(live), recoveryError)
      continue
    }
    if (!original && !exists(live)) continue
    check(fs.realpathSync(dirname(live)) === dirname(live), recoveryError)
    if (directory) {
      check(identity(live) === replacement, recoveryError)
      plan.push(() => {
        check(identity(live) === replacement, recoveryError)
        try {
          fs.rmdirSync(live)
        } catch (error) {
          if (error.code !== 'ENOTEMPTY') throw error
        }
      })
      continue
    }
    if (original && !exists(saved)) {
      checkObject(name, live, original, oldHash)
      continue
    }
    const displaced = exists(live)
    const verify = () => {
      if (original) checkObject(name, saved, original, oldHash)
      if (displaced) {
        checkObject(name, live, replacement, newHash)
        check(
          !exists(staged) && fs.realpathSync(dirname(staged)) === dirname(staged),
          recoveryError,
        )
      } else check(!exists(live), recoveryError)
    }
    verify()
    plan.push(() => {
      verify()
      if (name === 'program' && displaced) return swapProgram(saved, 'restore')
      if (displaced) fs.renameSync(live, staged)
      try {
        if (original) fs.renameSync(saved, live)
      } catch (error) {
        // Keep the CLI reachable when restoration fails halfway through a swap.
        if (displaced && !exists(live)) fs.renameSync(staged, live)
        throw error
      }
    })
  }
  return plan
}

export function recoverRelease(mutex) {
  const journal = json(join(mutex, 'release.json'))
  for (const restore of recoveryPlan(mutex, journal)) restore()
  cleanup(mutex, journal)
}

function copyEnvironment(env, state, next) {
  mkdir(next)
  if (!exists(env.lock)) return
  fs.copyFileSync(env.lock, join(next, lockName))
  for (const row of Object.values(state.entries)) {
    if (row.removed) continue
    const name = relativeEntry(row)
    const live = join(homePath(), name)
    if (!exists(live)) continue
    check(fs.realpathSync(live) === live && fs.lstatSync(live).isDirectory(), conflict)
    fs.cpSync(live, join(next, name), {
      recursive: true,
      filter: (path) => {
        const stat = fs.lstatSync(path)
        check(stat.isDirectory() || (stat.isFile() && stat.nlink === 1), 'Extension contains links')
        return true
      },
    })
  }
}

function execute(programDir, phase, latest, flags) {
  execFileSync(
    process.execPath,
    [
      join(programDir, 'packages/cli/update-installed.mjs'),
      phase,
      latest,
      ...(flags.workspace ? ['--workspace=' + flags.workspace] : []),
      ...(flags.all ? ['--all'] : []),
      ...(flags.yes ? ['--yes'] : []),
    ],
    { stdio: 'inherit' },
  )
}

export function release(env, flags, resolveLatest, mode, npm) {
  return env.release(
    (mutex, state) => {
      check(json(join(program, 'package.json')).version === version, conflict)
      const beforeApp = mode && digest(appPath())
      const latest = resolveLatest()
      const install = latest !== version
      const journal = { id: randomUUID(), program, install, mode, moves: [], committed: false }
      const file = join(mutex, 'release.json')
      const { prefix, staged, next, locations } = paths(mutex, journal)
      const save = () => atomic(file, journal)
      const move = (name, directory = false) => {
        const [live, source, saved] = locations(name, journal.moves.length)
        const existed = exists(live)
        check(fs.realpathSync(dirname(live)) === dirname(live), conflict)
        if (directory && existed) {
          check(fs.lstatSync(live).isDirectory(), conflict)
          return
        }
        if (backup.test(name) || ['config.json', 'AGENTS.md'].includes(name))
          check(!existed, conflict)
        const original = identity(live)
        const incoming = directory ? join(mutex, 'dir-' + journal.moves.length) : source
        if (directory) fs.mkdirSync(incoming, { mode: 0o700 })
        const replacement = identity(incoming)
        check(directory || replacement || (extension.test(name) && original), conflict)
        const oldHash = original && fingerprint(name, live)
        const newHash = !directory && replacement && fingerprint(name, incoming)
        journal.moves.push({ name, original, replacement, directory, oldHash, newHash })
        save()
        if (name === 'program') return swapProgram(live, 'install')
        if (directory) return fs.renameSync(incoming, live)
        if (original) fs.renameSync(live, saved)
        if (replacement) fs.renameSync(source, live)
      }
      if (install) {
        fs.mkdirSync(prefix, { mode: 0o700 })
        journal.prefixId = identity(prefix)
      }
      try {
        save()
      } catch (error) {
        if (install) fs.rmdirSync(prefix)
        throw error
      }
      try {
        if (install) {
          npm('install', '-g', '@yaocoreai/studio@' + latest, '--prefix', prefix)
          check(fs.realpathSync(staged) === staged, conflict)
          const pkg = json(join(staged, 'package.json'))
          check(
            pkg.name === '@yaocoreai/studio' &&
              pkg.version === latest &&
              pkg.bin?.studio === 'packages/cli/index.mjs',
            'Version mismatch',
          )
          fs.accessSync(join(staged, pkg.bin.studio), fs.constants.X_OK)
        }
        copyEnvironment(env, state, next)
        execute(install ? staged : program, 'prepare', latest, flags)
        const candidate = environment({ home: next }).load()
        check(
          candidate.version === latest && JSON.stringify(env.load()) === JSON.stringify(state),
          conflict,
        )
        const changes = []
        for (const key of new Set([
          ...Object.keys(state.entries),
          ...Object.keys(candidate.entries),
        ])) {
          const old = state.entries[key],
            row = candidate.entries[key]
          if (JSON.stringify(old) === JSON.stringify(row)) continue
          const name = relativeEntry(row || old)
          const live = join(homePath(), name)
          const source = join(next, name)
          if (old && !old.removed)
            check(fs.realpathSync(live) === live && digest(live) === old.hash, conflict)
          else check(!exists(live), conflict)
          if (row && !row.removed)
            check(fs.realpathSync(source) === source && digest(source) === row.hash, conflict)
          else check(!exists(source), conflict)
          changes.push(name)
        }
        for (const dir of dirs) move(dir, true)
        for (const name of ['config.json', 'AGENTS.md'])
          if (!exists(join(homePath(), name))) move(name)
        const backups = join(next, 'backups')
        if (exists(backups)) for (const group of fs.readdirSync(backups)) move('backups/' + group)
        for (const name of changes) move(name)
        if (mode) {
          check(
            fs.realpathSync(appPath()) === appPath() && digest(appPath()) === beforeApp,
            conflict,
          )
          check(exists(join(mutex, 'launcher')), conflict)
          move('app')
        }
        if (install) move('program')
        if (JSON.stringify(state) !== JSON.stringify(candidate)) move(lockName)
        check(JSON.stringify(env.load()) === JSON.stringify(candidate), conflict)
        execute(program, 'verify', latest, flags)
        // Prepare the commit marker before the last filtered workspace operation.
        // Only a rename remains once the project skill index has been refreshed.
        const committed = join(mutex, 'committed.json')
        atomic(committed, { ...journal, committed: true })
        execute(program, 'index', latest, flags)
        check(json(file).committed === true, recoveryError)
      } catch (error) {
        // The index worker may have committed just before it was interrupted.
        // Only the published journal decides whether to undo or finish cleanup.
        if (json(file).committed !== true) {
          try {
            recoverRelease(mutex)
          } catch (failure) {
            throw new AggregateError([error, failure], recoveryError)
          }
          console.error(cliText('Update canceled. The previous installation is intact.'))
          throw error
        }
      }
      try {
        cleanup(mutex, journal)
      } catch {
        // A completed release must not be reported as failed if only cleanup was interrupted.
        console.error(cliText('Update committed. Run studio update again to finish cleanup.'))
      }
      console.log(JSON.stringify({ committed: latest }))
    },
    (mutex) => {
      recoverRelease(mutex)
      console.log(JSON.stringify({ recovered: true }))
    },
  )
}
