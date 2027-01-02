// Private native operation. A reviewed plan can create a missing tree, never pull into a checkout.
import { createHash, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { lstat, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { projectModel, officialSource, validateSource } from './project.mjs'

const active = new Set()
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
function check(ok, code = 'invalid') {
  if (!ok) throw Error(code)
}
async function stat(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}
export async function regular(root, name) {
  let path = root
  const parts = name.split('/')
  for (const [index, part] of parts.entries()) {
    path = join(path, part)
    const entry = await stat(path)
    if (!entry) return false
    check(
      index === parts.length - 1 ? entry.isFile() && entry.nlink === 1 : entry.isDirectory(),
      'unsafe',
    )
  }
  return true
}
export function runTool(file, args, cwd, home, signal, overrides = {}, input) {
  signal.throwIfAborted()
  return new Promise((ok, fail) => {
    const env = {
      HOME: home,
      TMPDIR: home,
      PATH: [
        dirname(process.execPath),
        '/usr/bin',
        '/bin',
        '/opt/homebrew/bin',
        '/usr/local/bin',
      ].join(':'),
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_TERMINAL_PROMPT: '0',
      GIT_ALLOW_PROTOCOL: 'https',
      npm_config_cache: join(home, 'cache'),
      npm_config_userconfig: '/dev/null',
      npm_config_globalconfig: join(home, 'global'),
      npm_config_update_notifier: 'false',
      CI: 'true',
      ...overrides,
    }
    const child = spawn(file, args, {
      cwd,
      env,
      stdio: input ? ['pipe', 'pipe', 'ignore'] : 'ignore',
      shell: false,
      detached: process.platform !== 'win32',
    })
    let kill
    const chunks = []
    let size = 0
    if (input) {
      child.stdin.on('error', () => {})
      child.stdin.end(input)
      child.stdout.on('data', (chunk) => {
        size += chunk.length
        if (size <= 524288) chunks.push(chunk)
      })
    }
    const stop = () => {
      const send = (s) => {
        try {
          if (process.platform === 'win32') child.kill(s)
          else if (child.pid) process.kill(-child.pid, s)
        } catch {}
      }
      send('SIGTERM')
      kill = setTimeout(() => send('SIGKILL'), 2000)
    }
    const timeout = setTimeout(stop, 600000)
    signal.addEventListener('abort', stop, { once: true })
    let missing = false
    child.once('error', (e) => {
      missing = e.code === 'ENOENT'
    })
    child.once('close', (code) => {
      clearTimeout(timeout)
      clearTimeout(kill)
      signal.removeEventListener('abort', stop)
      if (signal.aborted) fail(Error('cancelled'))
      else if (code === 0 && size <= 524288)
        ok(input ? Buffer.concat(chunks).toString('utf8') : undefined)
      else fail(Error(missing ? 'tools' : file === 'git' ? 'git' : 'npm'))
    })
  })
}

async function manifests(root, ctx) {
  const input = {}
  async function add(name) {
    check(await regular(root, name), 'incomplete')
    const [{ text }] = await ctx.resources.exportTexts([join(root, name)])
    input[name] = text
    return JSON.parse(text)
  }
  const pkg = await add('package.json')
  const locked = await regular(root, 'package-lock.json')
  const lock = locked ? await add('package-lock.json') : undefined
  const workspaces = pkg.workspaces?.packages ?? pkg.workspaces ?? []
  check(Array.isArray(workspaces), 'incomplete')
  for (const pattern of workspaces) {
    check(
      typeof pattern === 'string' && /^[\w-]+(?:\/[\w-]+)*(?:\/\*)?$/.test(pattern),
      'incomplete',
    )
    if (pattern.endsWith('/*')) {
      const folder = pattern.slice(0, -2)
      for (const row of await ctx.resources.list(join(root, folder))) {
        if (!row.dir || !/^[@\w.-]+$/.test(row.name)) continue
        const name = folder + '/' + row.name + '/package.json'
        if (await regular(root, name)) await add(name)
      }
    } else await add(pattern + '/package.json')
  }
  for (const row of Object.values(lock?.packages ?? {})) {
    if (row.link) check(Object.hasOwn(input, row.resolved + '/package.json'), 'unsupported')
    else if (row.resolved)
      check(
        /^https:\/\//.test(row.resolved) &&
          !new URL(row.resolved).username &&
          !new URL(row.resolved).password,
        'unsupported',
      )
  }
  for (const text of Object.values(input)) {
    const doc = JSON.parse(text)
    for (const group of [doc.dependencies, doc.devDependencies, doc.optionalDependencies]) {
      for (const spec of Object.values(group ?? {}))
        check(
          typeof spec === 'string' && !/^(?:file:|link:|git|ssh:|https?:|[./]|~\/)/.test(spec),
          'unsupported',
        )
    }
  }
  const runtime =
    locked &&
    (await regular(root, 'packages/theme-runtime/package.json')) &&
    (await regular(root, 'packages/theme-runtime/cli.mjs')) &&
    (await stat(join(root, 'packages/theme-runtime/renderer')))?.isDirectory() === true &&
    (await regular(root, 'packages/theme-runtime/index.mjs')) &&
    (await regular(root, 'apps/sitenera/sdk/package.json'))
  return {
    input,
    locked,
    runtime,
    hash: digest(Object.entries(input).sort(([a], [b]) => a.localeCompare(b))),
  }
}
async function dependenciesPresent(folder, meta) {
  const pkg = JSON.parse(meta.input['package.json'])
  const required = new Set(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }))
  if (meta.runtime) required.add('astro')
  for (const name of required) {
    check(/^(?:@[\w.-]+\/)?[a-zA-Z0-9_-][\w.-]*$/.test(name), 'unsupported')
    if (!(await regular(folder, 'node_modules/' + name + '/package.json'))) return false
  }
  return true
}
async function inspect(folder, ctx) {
  const entry = await stat(folder)
  if (!entry) return { state: 'missing' }
  check(entry.isDirectory(), 'unsafe')
  const meta = await manifests(folder, ctx)
  const modules = await stat(join(folder, 'node_modules'))
  let state = 'install'
  if (modules) {
    check(modules.isDirectory(), 'unsafe')
    state = 'ready'
    const marker = 'node_modules/.sitenera-install.txt'
    if (await regular(folder, marker)) {
      const { text: previous } = await ctx.resources.read(join(folder, marker))
      if (previous !== meta.hash) state = 'changed'
    }
    if (state === 'ready' && !(await dependenciesPresent(folder, meta))) state = 'incomplete'
  }
  return { state, hash: meta.hash, runtime: meta.runtime, locked: meta.locked }
}
async function install(root, stage, home, ctx, run) {
  const meta = await manifests(root, ctx)
  const cwd = join(stage, 'install')
  await mkdir(cwd)
  for (const [name, text] of Object.entries(meta.input)) {
    const path = join(cwd, name)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, text, { flag: 'wx' })
  }
  const args = meta.locked ? ['ci'] : ['install', '--package-lock=false']
  await run(
    'npm',
    [...args, '--ignore-scripts', '--no-audit', '--no-fund', '--include=dev'],
    cwd,
    home,
    ctx.signal,
  )
  const dir = join(cwd, 'node_modules')
  if (!(await stat(dir))) await mkdir(dir)
  check((await stat(dir)).isDirectory(), 'unsafe')
  check(await dependenciesPresent(cwd, meta), 'incomplete')
  for (const file of Object.keys(meta.input)) {
    if (file.includes('/'))
      check(!(await stat(join(cwd, dirname(file), 'node_modules'))), 'unsupported')
  }
  await writeFile(join(dir, '.sitenera-install.txt'), meta.hash, {
    flag: 'wx',
  })
  return { dir, meta }
}
export async function prepareSource(payload, ctx, run = runTool) {
  const { project, revision, operation, repository, ref, approval } = payload
  check(
    typeof project === 'string' &&
      project.endsWith('.sitenera') &&
      !project.split('/').some((x) => x === '.' || x === '..') &&
      (ctx.root || isAbsolute(project)) &&
      revision,
  )
  check(['inspect', 'prepare'].includes(operation))
  const root = resolve(ctx.root || '', project)
  const folder = join(root, 'source')
  const verify = async () => {
    ctx.signal.throwIfAborted()
    const doc = await ctx.resources.read(join(root, 'project.json'))
    check(doc.revision === revision, 'stale')
    const raw = JSON.parse(doc.text)
    projectModel(raw)
    return raw
  }
  const raw = await verify()
  const status = await inspect(folder, ctx)
  const selected =
    status.state === 'missing'
      ? validateSource({
          repository: repository ?? raw.source?.repository ?? officialSource,
          ref: repository === undefined ? raw.source?.ref : ref,
        })
      : undefined
  const token = digest([root, revision, status, selected])
  if (operation === 'inspect') return { ...status, ...selected, approval: token }
  check(token === approval, 'stale')
  if (status.state === 'ready') return status
  check(['missing', 'install'].includes(status.state), status.state)
  check(!active.has(root), 'busy')
  active.add(root)
  const stage = join(root, 'sitenera-stage-' + randomUUID())
  const home = join(stage, 'home')
  const target = selected ? folder : join(folder, 'node_modules')
  const checkWrites = () =>
    ctx.resources.checkWrites([stage, target].map((path) => ({ path, remove: false })))
  let created = false
  try {
    await checkWrites()
    await mkdir(stage, { mode: 0o700 })
    created = true
    await mkdir(home)
    const checkout = selected ? join(stage, 'checkout') : folder
    if (selected) {
      const { repository, ref } = selected
      const git = (args, cwd = stage) => run('git', args, cwd, home, ctx.signal)
      if (ref && /^[a-f0-9]{40}$/i.test(ref)) {
        await git(['init', '--quiet', checkout])
        await git(['remote', 'add', 'origin', repository], checkout)
        await git(['fetch', '--depth=1', 'origin', ref], checkout)
        await git(['checkout', '--detach', ref], checkout)
      } else
        await git([
          'clone',
          '--depth=1',
          '--single-branch',
          ...(ref ? ['--branch', ref] : []),
          '--',
          repository,
          checkout,
        ])
      check(
        (await stat(checkout))?.isDirectory() && !(await stat(join(checkout, 'node_modules'))),
        'unsafe',
      )
    }
    const { dir, meta } = await install(checkout, stage, home, ctx, run)
    if (!selected) check(meta.hash === status.hash, 'stale')
    if (selected) await rename(dir, join(checkout, 'node_modules'))
    await verify()
    await checkWrites()
    check((await manifests(checkout, ctx)).hash === meta.hash, 'stale')
    check(!(await stat(target)), 'stale')
    ctx.signal.throwIfAborted()
    await rename(selected ? checkout : dir, target)
    return {
      state: 'ready',
      runtime: meta.runtime,
      locked: meta.locked,
      hash: meta.hash,
    }
  } finally {
    try {
      if (created) await rm(stage, { recursive: true, force: true })
    } finally {
      active.delete(root)
    }
  }
}
