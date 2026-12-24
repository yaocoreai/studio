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
import { exists, json, hash, inside } from '../services/files.mjs'
import { bundleInputs, createPlugin, sourceFile } from './plugin.mjs'

function directory(path, create = false) {
  if (create && !exists(path)) fs.mkdirSync(path, { mode: 0o700 })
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
  const pkg = json(join(dir, 'package.json'))
  const meta = valid(json(join(dir, 'plugin.json')), 'plugin')
  check(!id || id === meta.id, 'Plugin ID mismatch')
  check(!Object.hasOwn(env.productCatalog(), meta.id), "Extension ID reserved by the distribution")
  check(
    pkg.studio?.type === 'plugin' &&
      pkg.studio.manifest === 'plugin.json' &&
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
  for (const name of [meta.host, meta.view, meta.viewScript]) if (name) sourceFile(dir, name)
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
    layout: meta.layout,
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
      hash: randomUUID(),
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

export async function localPlugin(action, target, { opts, env, dry, yes, json }) {
  const { home } = opts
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
  const parent = join(home, 'development', 'plugins')
  const dir = scoped ? join(parent, target) : resolve(target)
  if (action === 'create') {
    check(
      target !== 'studio' && target.length <= 32 && !Object.hasOwn(env.productCatalog(), target),
      'Invalid or reserved plugin ID',
    )
    check(!exists(dir), 'Plugin directory exists')
    if (dry) return report("Extension creation preview", {id:target, source:dir}, json)
    directory(home, true)
    directory(join(home, 'development'), true)
    createPlugin(target, directory(parent, true))
    return report("Extension created", {id:target, source:dir}, json)
  }
  check(!inside(join(home, 'plugins'), dir), 'Use the development source, not the installed plugin')
  const initial = describe(dir, scoped ? target : undefined, env)
  const { policy } = initial
  const security = diagnosePlugin(
    { ...policy, source:'npm', localBuild:true, version:initial.meta.version, meta:initial.meta },
    env.productCatalog(), env.load().entries['plugin:' + policy.id], true, 'en',
  )
  const plan = { action, source: dir, environment: home, version: initial.meta.version, ...policy, security }
  if (dry) {
    if (json) report("Extension plan", plan, true)
    else process.stdout.write(formatDevelopmentPlan(plan))
    return plan
  }
  ;(json ? process.stderr : process.stdout).write(formatDevelopmentPlan(plan) + '\n')
  check(yes, 'Review the source and permissions with --dry-run, then use --yes to trust this build')
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-preview-'))
  const cleanup = () => fs.rmSync(temp, { recursive: true, force: true })
  try {
    let stamp = action === 'dev' ? fingerprint(dir) : undefined
    let current = await snapshot(dir, initial, temp)
    directory(home, true)
    if (action === 'deploy') {
      const file = join(temp, 'plugin.tgz')
      await create(
        { cwd: current.path, file, prefix: 'package', gzip: true },
        fs.readdirSync(current.path),
      )
      const result = await env.manage('plugin', 'install', file, { yes: true, localBuild: true, locale: 'en' })
      if (json) report('Extension deployed', result, true)
      else console.log('Studio · Deployed', result.id, result.version)
      cleanup()
      return result
    }
    const runtime = {
      ...env,
      load: () => ({ ...env.load(), preview: current.hash }),
      inspect() {
        const rows = env.inspect().filter((row) => row.type !== 'plugin' || row.id !== policy.id)
        return [...rows, { ...current, active: dependenciesAvailable(policy, rows) }]
      },
    }
    let timer,
      closed = false,
      building = false,
      pending = false,
      lastError
    const edits = new Map()
    function close() {
      closed = true
      clearInterval(timer)
      if (!building) cleanup()
    }
    async function tick() {
      if (building || closed) return
      building = true
      try {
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
        const built = await snapshot(dir, descriptor, temp)
        if (closed) return
        if (edits.size || stamp !== fingerprint(dir)) {
          fs.rmSync(built.path, { recursive: true, force: true })
          pending = true
          return
        }
        const old = current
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
      runtime,
      close,
      watch(server) {
        const onEdit = (tab, dirty) => (dirty ? edits.set(tab, Date.now()) : edits.delete(tab))
        server.on('dev-edit', onEdit)
        server.once('close', () => {
          server.off('dev-edit', onEdit)
          close()
        })
        timer = setInterval(tick, 500)
      },
    }
  } catch (error) {
    cleanup()
    throw error
  }
}
