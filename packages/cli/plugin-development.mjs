import { createRequire } from 'node:module'
import { approveWorkers } from './worker-approval.mjs'
import {packageMeta} from '../contracts/package.mjs'
import { diagnosePlugin } from '../services/plugin-security.mjs'
import { formatDevelopmentPlan } from '../services/terminal-plan.mjs'
import { report } from './output.mjs'
import fs from 'node:fs'
import { compileArtifact } from './artifact.mjs'
import { tmpdir } from 'node:os'
import { join, resolve, isAbsolute, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import { create } from 'tar'
import { check, idPattern, valid } from '../contracts/index.mjs'
import { installedFormat, viewAssets } from '../contracts/project.mjs'
import { exists, json, hash, inside, userStudioHome } from '../services/files.mjs'
import { bundleInputs, createPlugin, sourceFile } from './plugin.mjs'

function directory(path, create = false) {
  if (create && !exists(path)) {
    const parent=resolve(path,'..')
    if(!exists(parent))directory(parent,true)
    check(fs.realpathSync(parent)===parent,'Invalid plugin parent')
    fs.mkdirSync(path, { mode: 0o700 })
  }
  check(
    fs.lstatSync(path).isDirectory() && fs.realpathSync(path) === path,
    'Invalid or linked plugin directory: ' + path,
  )
  return path
}

function dependenciesAvailable(meta, rows) {
  return (meta.requires ?? []).every((id) =>
    rows.some((row) => row.type === 'plugin' && row.id === id && row.active),
  )
}

function describe(dir, id, env) {
  directory(dir)
  const pkg = json(sourceFile(dir, 'package.json'))
  check(pkg?.studio?.compiled !== true, 'Compiled plugins cannot be used as development sources')
  const meta = valid(packageMeta(pkg), 'plugin')
  check(!id || id === meta.id, 'Plugin ID mismatch')
  check(!Object.hasOwn(env.productCatalog(), meta.id), "Extension ID reserved by the distribution")
  check(
    pkg.studio?.type === 'plugin' &&
      pkg.studio.id === meta.id &&
      typeof pkg.name === 'string' &&
      pkg.name &&
      pkg.version === meta.version,
    'Invalid package name, manifest or version',
  )
  check(
    Array.isArray(meta.permissions ?? []) && Array.isArray(meta.services ?? []),
    'Invalid permissions or services',
  )
  installedFormat(meta)
  if (meta.viewBundle) bundleInputs(dir, meta)
  else check(!meta.entry && !viewAssets(meta).length, 'Missing viewBundle')
  for (const name of [meta.host, meta.server?.entry, meta.view, meta.viewScript]) if (name) sourceFile(dir, name)
  check(
    Array.isArray(meta.requires ?? []) && !meta.requires?.includes(meta.id),
    'Invalid plugin dependencies',
  )
  if (meta.requires?.length) {
    const rows = env.inspect()
    check(dependenciesAvailable(meta, rows), "Missing required dependency")
  }
  const previous = env.load().entries['plugin:' + meta.id]
  check(
    !previous ||
      (previous.packageName === pkg.name && previous.source === 'npm' && !previous.toolkit),
    'Plugin ID already in use',
  )
  const policy = {
    id: meta.id,
    packageName: pkg.name,
    permissions: meta.permissions ?? [],
    services: meta.services ?? [],
    requires: meta.requires,
    provides: meta.provides,
    consumes: meta.consumes,
    consumesSettings: meta.consumesSettings,
    exposes: meta.exposes,
    tools: meta.tools,
    host: meta.host,
    server: meta.server,
    runtime: meta.runtime,
    rootView: !!meta.contributes?.slots?.some(row => row.slot === 'shell.root' && row.render),
    lifecycle: meta.lifecycle,
  }
  return { pkg, meta, policy }
}

// Snapshot only the declared runtime entries. Never copy source, dependencies or project secrets.
async function snapshot(dir, descriptor, temp) {
  const { pkg, meta, policy } = descriptor
  const path = fs.mkdtempSync(join(temp, 'build-'))
  try {
    const built = await compileArtifact(dir, path, descriptor)
    return {
      type: 'plugin',
      source: 'npm',
      preview: true,
      active: true,
      enabled: true,
      path,
      meta: built.meta,
      version: meta.version,
      hash: meta.runtime === 'server' ? built.hash : randomUUID(),
      ...policy,
    }
  } catch (error) {
    fs.rmSync(path, { recursive: true, force: true })
    throw error
  }
}

export function fingerprint(dir) {
  const files = []
  function scan(folder) {
    for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
      if (item.name.startsWith('.') || item.name === 'node_modules') continue
      const file = join(folder, item.name)
      if (item.isDirectory()) scan(file)
      else if (item.isFile()) {
        const st = fs.lstatSync(file)
        files.push([file, st.size, st.ctimeMs, st.mtimeMs])
      }
    }
  }
  scan(directory(dir))
  return hash(JSON.stringify(files))
}

// Opt-in inspection only. Never import or build code from a teammate's checkout.
export function developmentSources(home, env, global) {
  const parent = join(home, 'plugins')
  if (!exists(home)) return []
  directory(home)
  if (!exists(parent)) return []
  const entries = env.load().entries
  return fs.readdirSync(directory(parent), { withFileTypes: true })
    .filter(item => item.isDirectory() && idPattern.test(item.name))
    .map(({name: id}) => {
      const source = join(parent, id)
      try {
        const { meta } = describe(source, id, env)
        const installed = entries['plugin:' + id]
        return { id, source, version: meta.version, installed: installed?.version ?? null,
          skill: !!meta.skill, review: 'studio extension dev ' + id + (global ? ' --global' : '') + ' --dry-run' }
      } catch {
        return { id, source, invalid: true }
      }
    })
}

// Resolve the same peer entry points as buildPlugin without executing package code.
function buildRequirements(dir, meta) {
  if (!meta.viewBundle || meta.adapter === 'dom') return {}
  const local = createRequire(join(dir, 'package.json'))
  const missing = ['esbuild', 'react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'].filter(name => {
    try {
      local.resolve(name)
      return false
    } catch {
      return true
    }
  })
  return missing.length ? {
    missingBuildModules: missing,
    buildHint: 'Review package.json and install the build dependencies in the source directory before deployment.',
  } : {}
}

export async function localPlugin(action, target, { opts, env, dry, yes, json, development, silent, projectBuild }) {
  const { home } = opts
  if (development) check(action === 'dev' && opts.dev && !opts.readonly && !opts.detached, 'Invalid development preview')
  if (exists(home)) directory(home)
  const scoped = idPattern.test(target)
  check(
    scoped ||
      (action !== 'create' &&
        (isAbsolute(target) ||
          target === '.' ||
          target.startsWith('.' + sep) ||
          target.startsWith('..' + sep))),
    'Specify an ID or an explicit plugin directory',
  )
  const parent = join(home, 'plugins')
  const dir = scoped ? join(parent, target) : resolve(target)
  if (action === 'create') {
    check(
      target !== 'studio' && target.length <= 32 && !Object.hasOwn(env.productCatalog(), target),
      'Invalid or reserved plugin ID',
    )
    check(!exists(dir), 'Plugin directory exists')
    if (dry) return report("Extension creation preview", {id:target, source:dir}, json)
    directory(home, true)
    createPlugin(target, directory(parent, true))
    return report("Extension created", {id:target, source:dir}, json)
  }
  check(!inside(join(userStudioHome(), 'store'), dir), 'Use the development source, not the installed plugin')
  const initial = describe(dir, scoped ? target : development?.id, env)
  const { policy } = initial
  const security = diagnosePlugin(
    { ...policy, source:'npm', localBuild:true, version:initial.meta.version, meta:initial.meta },
    env.productCatalog(), env.load().entries['plugin:' + policy.id], true, 'en',
  )
  const plan = {
    action, skill: initial.meta.skill,
    installed: env.load().entries['plugin:' + policy.id]?.version,
    source: dir, environment: home, version: initial.meta.version, ...policy, security,
    ...buildRequirements(dir, initial.meta),
  }
  if (dry) {
    if (silent) return plan
    if (json) report("Extension plan", plan, true)
    else process.stdout.write(formatDevelopmentPlan(plan))
    return plan
  }
  if (plan.missingBuildModules)
    throw Error('Missing build modules: ' + plan.missingBuildModules.join(', ') + '. ' + plan.buildHint)
  if(opts.localApproval) opts.localApproval(initial.meta)
  if (projectBuild) check(scoped && projectBuild.stamp === hash(JSON.stringify([plan,fingerprint(dir)])), 'Review changed source again')
  if (!development) (json ? process.stderr : process.stdout).write(formatDevelopmentPlan(plan) + '\n')
  if (!development && !yes && !json && process.stdin.isTTY && process.stdout.isTTY && !process.env.CI) {
    const { createInterface } = await import('node:readline/promises')
    const { cliText, userLanguage } = await import('../services/language.mjs')
    const before = fingerprint(dir)
    const terminal = createInterface({ input: process.stdin, output: process.stdout, historySize: 0 })
    try {
      const answer = await terminal.question(cliText('Trust this source and its build dependencies? [y/N]', userLanguage()) + ' ')
      if (!/^y(es)?$/i.test(answer.trim())) {
        process.exitCode = 1
        return
      }
      const latest = describe(dir, policy.id, env)
      check(before === fingerprint(dir) && JSON.stringify(initial) === JSON.stringify(latest), 'Review changed source again')
      yes = true
    } finally {
      terminal.close()
    }
  }
  check(yes, 'Review the source and permissions with --dry-run, then use --yes to trust this build')
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-preview-'))
  const cleanup = () => fs.rmSync(temp, { recursive: true, force: true })
  try {
    let stamp = action === 'dev' ? fingerprint(dir) : undefined
    let current = await snapshot(dir, initial, temp)
    opts.localApproval?.(current.meta)
    if (development) {
      const publish = await development.prepare(current)
      publish?.()
    } else {
      if (action === 'dev' && policy.runtime === 'server')
        opts.workerGrants = await approveWorkers([current], () => current.path, opts.root, opts.readonly,
          Object.values(env.productCatalog()).find(meta => meta.server?.verifier))
      directory(home, true)
    }
    if (action === 'deploy') {
      const file = projectBuild?.archive ?? join(temp, 'plugin.tgz')
      await create(
        { cwd: current.path, file, prefix: 'package', gzip: true },
        fs.readdirSync(current.path),
      )
      if (projectBuild) { cleanup(); return { id: policy.id } }
      const result = await env.manage('plugin', 'install', file, { yes: true, localBuild: true, locale: 'en' })
      if (json) report('Extension deployed', result, true)
      else console.log('Studio · Deployed', result.id, result.version)
      cleanup()
      return result
    }
    const overlay = (base) => ({
      ...base,
      load() {
        const state = base.load()
        return { ...state, preview: state.preview ? [state.preview, current.hash] : current.hash }
      },
      inspect(accept = () => true) {
        const rows = base.inspect().filter((row) => row.type !== 'plugin' || row.id !== policy.id)
        return [...rows, { ...current, active: dependenciesAvailable(policy, rows) }].filter(accept)
      },
    })
    let timer,
      closed = false,
      building = false,
      pending = false,
      lastError
    const edits = development?.edits ?? new Map()
    function close() {
      closed = true
      clearInterval(timer)
      if (!building) cleanup()
    }
    async function tick() {
      if (building || closed || (development && !exists(dir))) return
      building = true
      try {
        development?.checkSource?.()
        const next = fingerprint(dir)
        if (stamp !== next) {
          stamp = next
          pending = true
        }
        if (!pending) return
        for (const [key, time] of edits) if (Date.now() - time > 90000) edits.delete(key)
        if (edits.size) return
        pending = false
        const descriptor = describe(dir, policy.id, env)
        check(
          JSON.stringify(policy) === JSON.stringify(descriptor.policy),
          'Permissions or capabilities changed. Review and restart extension dev.',
        )
        opts.localApproval?.(descriptor.meta)
        const built = await snapshot(dir, descriptor, temp)
        let publish
        try {
          opts.localApproval?.(built.meta)
          if (!closed && !development && policy.runtime === 'server')
            check(opts.workerGrants?.get(policy.id) === built.hash, 'Restart dev to review the changed worker')
          if (!closed) publish = await development?.prepare(built)
        } catch (error) {
          fs.rmSync(built.path, { recursive: true, force: true })
          throw error
        }
        if (closed) return
        development?.checkSource?.()
        if (edits.size || stamp !== fingerprint(dir)) {
          fs.rmSync(built.path, { recursive: true, force: true })
          pending = true
          return
        }
        const old = current
        publish?.()
        current = built
        fs.rmSync(old.path, { recursive: true, force: true })
        lastError = undefined
        ;(json ? console.error : console.log)('Reloaded', policy.id)
      } catch (error) {
        if (lastError !== error.message) console.error('Preview unchanged:', error.message)
        lastError = error.message
      } finally {
        building = false
        if (closed) cleanup()
      }
    }
    return {
      runtime: overlay(env),
      overlay,
      close,
      watch(server) {
        timer = setInterval(tick, 500)
        if (development?.edits) return
        const onEdit = (tab, dirty) => (dirty ? edits.set(tab, Date.now()) : edits.delete(tab))
        server.on('dev-edit', onEdit)
        server.once('close', () => {
          server.off('dev-edit', onEdit)
          close()
        })
      },
    }
  } catch (error) {
    cleanup()
    throw error
  }
}
