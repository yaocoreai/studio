import fs from 'node:fs'
import { join, dirname, resolve, relative, isAbsolute } from 'node:path'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { check, idPattern } from '../contracts/index.mjs'
import { userStudioHome, hash } from '../services/files.mjs'
import { grantServer } from '../services/server-consent.mjs'
import { approvalTerminal } from '../services/install-trust.mjs'
import { authenticate } from '../services/verification.mjs'
import { base } from '../services/environment.mjs'
import { packageMeta } from '../contracts/package.mjs'
import { commands, usage, hostCommands, registerHost, syncHostCommands } from './commands.mjs'

const real = (path) => fs.realpathSync(path)
const directory = () => join(userStudioHome(), 'trust', 'workspaces')
const token = (root) => join(directory(), hash(root) + '.json')
const within = (root, path) => {
  const diff = relative(root, path)
  return diff !== '..' && !diff.startsWith('../') && !isAbsolute(diff)
}
const read = (path) => JSON.parse(fs.readFileSync(path, 'utf8'))
function entries() {
  if (!fs.existsSync(directory())) return []
  return fs
    .readdirSync(directory())
    .filter((f) => /^[0-9a-f]{64}\.json$/.test(f))
    .map((f) => {
      const file = join(directory(), f)
      const record = read(file)
      check(
        typeof record.root === 'string' && token(record.root) === file,
        'Invalid workspace trust record',
      )
      return record
    })
}
export function trusted(root) {
  const path = real(root)
  return entries().some((r) => r.root === '*' || within(r.root, path))
}
function persist(root) {
  fs.mkdirSync(directory(), { recursive: true, mode: 0o700 })
  const file = token(root)
  const tmp = file + '.' + randomUUID()
  fs.writeFileSync(tmp, JSON.stringify({ root, approved: new Date().toISOString() }), {
    flag: 'wx',
    mode: 0o600,
  })
  fs.renameSync(tmp, file)
}

// The verifier is selected before reading any project code or installed overrides.
export async function approve(root, names, explicit = false, nativeClient) {
  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    if (explicit) throw Error('Trust requires an interactive local terminal')
    console.error(
      'Studio · Basic mode. Run studio trust . in a local terminal to review executable plugins.',
    )
    return false
  }
  const catalog = (await import('../services/host-profile.mjs')).withHosts(read(join(base, 'dist/catalog.json')))
  const verifiers = Object.values(catalog).filter((p) => p.server?.verifier)
  check(verifiers.length === 1, 'Trusted identity verifier unavailable')
  const { terminal, prompt } = approvalTerminal(process.stdin, process.stderr)
  try {
    const scope = nativeClient
      ? (nativeClient.host ? 'global in-process profile ':nativeClient.server ? 'server package ' : 'client package ') +
        JSON.stringify(root) +
        ' at ' +
        nativeClient.digest
      : root === '*'
        ? 'ALL current and future workspaces'
        : JSON.stringify(root) + ' and its descendants'
    console.error(
      'Studio · ' +
        scope +
        '\n' +
        names.join(', ') +
        '\nTrusted code can execute programs, access files and use the network as your OS user.',
    )
    const choice = await prompt(
      explicit
        ? 'Type TRUST to approve this scope'
        : nativeClient?.server
          ? '1 Trust this server build / 2 Once / Enter Cancel'
          : nativeClient
            ? '1 Trust this client version / 2 Once / Enter Cancel'
            : '1 Trust this folder permanently / 2 Once / Enter Basic mode',
      { echo: true },
    )
    if (explicit) check(choice === 'TRUST', 'Trust cancelled')
    else if (!['1', '2'].includes(choice)) return false
    await authenticate(verifiers[0],{
      action:nativeClient?.host?'host.change':nativeClient?.server?'server.trust':nativeClient?'client.trust':'folder.trust',
      scope:choice==='2'?'once':root==='*'||nativeClient?.host?'global':'project',
      root:root==='*'?process.cwd():root,choice,names
    },{prompt,details:scope+'\n'+names.join('\n')})
    if (choice !== '2') nativeClient ? await nativeClient.persist() : persist(root)
    return true
  } finally {
    terminal.close()
  }
}
export function packageAt(root) {
  const path = join(root, 'package.json')
  return fs.existsSync(path) ? read(path) : {}
}
export function script(pkg, id, args = []) {
  check(
    typeof id === 'string' && /^[a-zA-Z0-9_.:-]+$/.test(id) && Object.hasOwn(pkg.scripts ?? {}, id),
    'Unknown script ' + id,
  )
  const command = pkg.packageManager?.split('@')[0] ?? 'npm'
  check(['npm', 'bun', 'yarn', 'pnpm'].includes(command), 'Unsupported package manager')
  return {
    command,
    args: ['run', id, ...(args.length && command === 'npm' ? ['--'] : []), ...args],
  }
}
export function pluginPath(root, ref) {
  check(typeof ref === 'string' && ref, 'Invalid plugin reference')
  if (ref.startsWith('./') || ref.startsWith('../')) return resolve(root, ref)
  check(/^(?:@[\w-][\w.-]*\/)?[\w-][\w.-]*$/.test(ref), 'Expected a package name')
  return join(root, 'node_modules', ref)
}
export function source(root, global = false) {
  const dir = global ? userStudioHome() : root
  const pkg = packageAt(dir)
  const studio = packageMeta(pkg)
  const rows = []
  const add = (p, folder, project = false) => {
    const id = p.id
    check(idPattern.test(id) && !['studio', 'stu'].includes(id), 'Invalid source ID')
    if (studio.disabled?.includes(id)) return
    rows.push({ ...p, id, folder, root, global, project })
  }
  if (
    !global &&
    (studio.cli || studio.mount || studio.contracts || studio.contributes || studio.provides)
  )
    add({ ...studio, id: studio.cli?.namespace ?? studio.id ?? 'project' }, dir, true)
  check(Array.isArray(studio.plugins ?? []), 'Expected studio.plugins array')
  for (const reference of studio.plugins ?? []) {
    const path = pluginPath(dir, reference)
    if (!fs.existsSync(join(path, 'package.json'))) {
      console.error('Missing ' + reference + ' · stu i')
      continue
    }
    const folder = real(path)
    const p = packageAt(folder).studio
    check(
      p?.type === 'plugin' && p.apiVersion === 1 && typeof p.id === 'string',
      'Invalid plugin ' + reference,
    )
    if(p.runtime==='host'){check(global,'Host packages must be selected globally');continue}
    if (p.client) continue
    check(!rows.some((r) => r.id === p.id), 'Duplicate plugin ' + p.id)
    add({ ...p, reference }, folder)
  }
  return rows
}
export async function prepare(p) {
  check(p.runtime!=='host','Use stu host use in the user profile')
  if (p.project && !p.mount && !p.contracts && !p.contributes && !p.provides) {
    check(
      !p.row && !p.server && p.runtime !== 'server',
      'Server workers require an installed npm package',
    )
    return p
  }
  const { compileArtifact, manifest } = await import('./artifact.mjs')
  const { digest } = await import('../services/environment.mjs')
  const { valid } = await import('../contracts/index.mjs')
  const folder = p.folder
  const pkg = packageAt(folder)
  const desc = p.project
    ? {
        pkg,
        meta: valid(
          {
            ...packageMeta(pkg),
            id: p.id,
            type: 'plugin',
            version: pkg.version ?? '1.0.0',
            apiVersion: 1,
          },
          'plugin',
        ),
        servers: [],
      }
    : manifest(folder)
  check(
    (desc.meta.runtime === 'server' &&
      !p.project &&
      p.reference &&
      !p.reference.startsWith('.') &&
      !pkg.studio.registration) ||
      (!desc.meta.server && !desc.meta.provides?.some((r) => r.runtime === 'server')),
    'Use an installed npm server worker with explicit slot declarations',
  )
  const parent = join(userStudioHome(), 'cache', 'compiled')
  fs.mkdirSync(parent, { recursive: true, mode: 0o700 })
  check(real(parent) === parent && idPattern.test(p.id), 'Invalid compilation directory')
  const path = fs.mkdtempSync(join(parent, p.id + '-'))
  const disposeBuild = () => {
    if (fs.existsSync(path) && real(path) === path)
      fs.rmSync(path, { recursive: true, force: true })
  }
  try {
    const { meta } = await compileArtifact(folder, path, desc)
    const row = {
      id: p.id,
      meta,
      active: true,
      type: 'plugin',
      source: 'npm',
      version: meta.version,
      localBuild: true,
      permissions: meta.permissions ?? [],
      path,
      hash: digest(path),
      packageName: pkg.name ?? p.id,
      global: p.global,
      runtime: meta.runtime,
    }
    return { ...p, row, disposeBuild }
  } catch (error) {
    disposeBuild()
    throw error
  }
}
export function discover(root, scope) {
  const local = scope === 'global' ? {} : (packageAt(root).studio ?? {})
  const all = [
    ...(scope === 'global' ? [] : source(root)),
    ...(scope === 'local'
      ? []
      : source(root, true).filter(
          (p) =>
            !(p.reference && local.plugins?.includes(p.reference)) &&
            !local.disabled?.includes(p.id),
        )),
  ]
  return all.filter((p, i) => all.findIndex((other) => other.id === p.id) === i)
}
export async function authorizeClient(directory, id, digest, persist) {
  return approve(directory, [id], false, { digest, persist })
}
async function allow(root, plugins) {
  check(dirname(root) !== root || trusted(root), 'Root requires explicit global trust')
  return (
    trusted(root) ||
    approve(
      root,
      plugins.map((p) => p.id),
    )
  )
}
export async function workspace(opts) {
  if (
    !opts.root ||
    opts.readonly ||
    opts.dryRun ||
    opts.detached ||
    opts.preview ||
    opts.composition ||
    opts.scope === 'home' ||
    opts.initialUri
  )
    return []
  const root = real(opts.root)
  let list
  try {
    list = discover(root, opts.scope)
  } catch (error) {
    console.error('Studio · Basic mode · ' + error.message)
    return []
  }
  const config = packageAt(root).studio?.config
  if (config && Object.keys(config).length)
    list.push({ id: 'project-config', project: true, root, config, executableConfig: true })
  if (!list.length) return []
  const executable = list.filter(
    (p) =>
      p.executableConfig ||
      p.cli ||
      p.host ||
      p.entry ||
      p.viewBundle ||
      p.registration ||
      p.mount ||
      p.server ||
      p.serverEntry ||
      p.view ||
      p.viewScript ||
      p.styles ||
      p.services?.length ||
      p.assets ||
      p.chunks ||
      p.serverFiles ||
      p.serverServices,
  )
  const allowed = !executable.length || (dirname(root) !== root && (await allow(root, executable)))
  const prepared = []
  for (const p of list) {
    if (!allowed && executable.includes(p)) continue
    try {
      const item = await prepare(p)
      if (item.row?.runtime === 'server' || item.row?.meta.mount) {
        const row = item.row
        const digest = hash(
          JSON.stringify([
            root,
            row.packageName,
            row.id,
            row.version,
            row.hash,
            row.meta.mount ? 'mount' : row.runtime,
            row.permissions,
            p.global,
          ]),
        )
        const receipt = join(userStudioHome(), 'trust', 'servers', hash(root), digest)
        const saved = () => {
          fs.mkdirSync(dirname(receipt), { recursive: true, mode: 0o700 })
          fs.writeFileSync(receipt, digest, { flag: 'wx', mode: 0o600 })
        }
        try {
          const approved = fs.existsSync(receipt) && fs.readFileSync(receipt, 'utf8') === digest
          if (
            !approved &&
            !(await approve(
              root,
              [row.packageName + '@' + row.version, JSON.stringify(row.permissions)],
              false,
              { digest, persist: saved, server: true },
            ))
          ) {
            item.disposeBuild()
            continue
          }
          grantServer(item)
        } catch (e) {
          item.disposeBuild()
          throw e
        }
      }
      prepared.push(item)
    } catch (e) {
      console.error('Studio · ' + p.id + ' · ' + e.message)
    }
  }
  return prepared
}

function execute(command, args, cwd) {
  check(
    typeof command === 'string' && command && args.every((x) => typeof x === 'string'),
    'Invalid plugin CLI',
  )
  return new Promise((done, fail) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit', shell: false })
    const stop = (signal) => child.kill(signal)
    const signals = ['SIGTERM', 'SIGINT', 'SIGHUP']
    for (const signal of signals) process.on(signal, stop)
    child.once('error', fail)
    child.once('close', (code, signal) => {
      for (const name of signals) process.off(name, stop)
      process.exitCode = code ?? { SIGTERM: 143, SIGINT: 130, SIGHUP: 129 }[signal] ?? 1
      done()
    })
  })
}
export async function dispatch(argv) {
  const parts = [...argv]
  const scope = ['--local', '--global'].includes(parts[0]) ? parts.shift().slice(2) : undefined
  let id = parts.shift()
  if(id==='host'&&!parts.includes('--help'))return (await import('./host.mjs')).manageHosts(parts)
  if(id && idPattern.test(id)){
    const {withHosts}=await import('../services/host-profile.mjs')
    const catalog=join(base,'dist/catalog.json')
    if(fs.existsSync(catalog))syncHostCommands(withHosts(read(catalog)))
  }
  if (id === 'rm') id = 'uninstall'
  if (id === 'plugin' && parts[0] === 'search')
    return (await import('./packages.mjs')).manage('search', parts.slice(1), scope)
  if (id && idPattern.test(id) && (!Object.hasOwn(commands, id) || hostCommands.has(id))) {
    let matched = false
    for (const p of discover(real(process.cwd()), scope)) {
      if (p.runtime === 'server' && p.server?.namespace === id && p.server.cli) {
        check(!matched, 'Conflicting workspace command ' + id)
        registerHost(p.server, true)
        matched = true
      }
    }
  }
  const host = hostCommands.get(id)
  const verb = host?.get(parts[0])
  if (host && !parts.includes('--help')) {
    if (!parts.length) {
      console.log(usage(id))
      return true
    }
    const count = parts.slice(1).filter((x) => x !== '--json').length
    check(
      verb &&
        count >= verb.args.filter((x) => !x.startsWith('[')).length &&
        count <= verb.args.length,
      usage(id),
    )
    parts[0] = verb.action
  }
  if (id === 'run' && parts[0] !== '--help') {
    const name = parts.shift()
    const root = real(process.cwd())
    const pkg = packageAt(root)
    if (!name || name === '--help') {
      console.log(JSON.stringify(pkg.scripts ?? {}))
      return true
    }
    if (parts[0] === '--') parts.shift()
    const run = script(pkg, name, parts)
    check(await allow(root, [{ id: 'run ' + name }]), 'Process execution requires workspace trust')
    await execute(run.command, run.args, root)
    return true
  }
  if (
    ['list', 'ls', 'info', 'install', 'i', 'link', 'enable', 'disable', 'uninstall'].includes(id) ||
    (id === 'update' && (parts.includes('--plugins') || parts.some((p) => !p.startsWith('-'))))
  )
    return (await import('./packages.mjs')).manage(
      id,
      parts.filter((p) => p !== '--plugins'),
      scope,
    )
  if (
    id === 'resolve' ||
    (id === 'extension' && parts[0] === 'resolve' && parts[1]?.startsWith('studio://resource/'))
  ) {
    if (id === 'extension') parts.shift()
    const index = parts.indexOf('--base')
    if (index > 0) {
      const { resolveReference } = await import('../contracts/links.mjs')
      console.log(JSON.stringify(resolveReference(parts[index + 1], parts[0], process.cwd())))
      return true
    }
    if (parts[0]?.startsWith('studio://resource/'))
      argv.splice(0, argv.length, 'file', 'stat', ...parts)
    else argv.splice(0, 1, 'extension', 'resolve')
    return false
  }
  if ((id === 'contract' || id === 'search' || verb) && !parts.includes('--help')) {
    const [action, target, provider] = parts.filter((x) => x !== '--json')
    const { discover } = await import('../services/control.mjs')
    const client = await discover(real(process.cwd()))
    check(client, 'NO_SESSION')
    if (id === 'search') {
      const index = parts.indexOf('--scope')
      check(action && !action.startsWith('-') && (index < 0 || parts[index + 1]), usage(id))
      const data = await client.dispatch({
        channel: 'cli',
        manage: id,
        target: action,
        options: {
          details: true,
          scope: index < 0 ? '' : parts[index + 1],
          content: parts.includes('--content'),
        },
      })
      console.log(JSON.stringify(data, null, 2))
      return true
    }
    const result = await client.dispatch({
      channel: 'cli',
      manage: id,
      action,
      target,
      provider,
      args: parts.slice(1).filter((x) => x !== '--json'),
    })
    if (verb?.navigate && !parts.includes('--json')) {
      const { openBrowser } = await import('./main.mjs')
      const address = new URL(result.url)
      check(
        address.protocol === 'http:' &&
          address.hostname.endsWith('.localhost') &&
          address.port === new URL(client.url).port,
        'Invalid preview URL',
      )
      openBrowser(address.href)
    }
    console.log(JSON.stringify(result, null, 2))
    return true
  }
  if (id === 'trust') {
    if (parts.includes('--help')) {
      console.log(usage('trust'))
      return true
    }
    const args = parts.filter((a) => a !== '--json')
    if (args[0] === 'list') {
      console.log(JSON.stringify(entries()))
      return true
    }
    const revoke = args[0] === 'revoke'
    if (revoke) args.shift()
    check(args.length <= 1, usage('trust'))
    const root = args[0] === '--global' ? '*' : real(resolve(args[0] ?? '.'))
    if (root !== '*')
      check(
        fs.statSync(root).isDirectory() && dirname(root) !== root,
        'Select a directory or --global',
      )
    if (revoke) {
      if (root !== '*') {
        const { developmentTrust } = await import('../services/development-trust.mjs')
        const policy = developmentTrust(root)
        if (policy.current().mode === 'develop') policy.set('folder', 'ask')
      }
      if (fs.existsSync(token(root))) fs.unlinkSync(token(root))
      fs.rmSync(join(userStudioHome(), 'trust', 'servers', ...(root === '*' ? [] : [hash(root)])), {
        recursive: true,
        force: true,
      })
    } else await approve(root, [], true)
    console.log(
      JSON.stringify({ root, trusted: root === '*' ? fs.existsSync(token('*')) : trusted(root) }),
    )
    return true
  }
  if (
    !id ||
    !idPattern.test(id) ||
    Object.hasOwn(commands, id) ||
    (!scope && fs.existsSync(id) && !parts.length)
  )
    return false
  const root = real(process.cwd())
  const p = discover(root, scope).find((p) => p.id === id)
  if (!p?.cli && scope !== 'global' && packageAt(root).studio?.disabled?.includes(id))
    throw Error('Disabled plugin ' + id)
  if (!p?.cli) return false
  const cli = p.cli
  if (
    parts.includes('--help') &&
    (!cli.passthrough || parts.includes('--json') || cli.commands?.length)
  ) {
    console.log(
      JSON.stringify(
        { plugin: id, commands: cli.commands ?? [], passthrough: !!cli.passthrough },
        null,
        2,
      ),
    )
    return true
  }
  const row = cli.commands?.find((c) => c.id === parts[0])
  check(row || cli.passthrough, 'Unknown plugin command')
  check(await allow(root, [p]), 'Process execution requires workspace trust')
  const args = row ? parts.slice(1) : parts
  if (row?.options)
    for (const [key, spec] of Object.entries(row.options)) {
      const index = args.indexOf('--' + key)
      if (index === -1 && spec.default !== undefined) args.push('--' + key, String(spec.default))
      else if (index === -1) check(!spec.required, 'Missing --' + key)
      else if (spec.type !== 'boolean') {
        const value = args[index + 1]
        check(
          value !== undefined &&
            !value.startsWith('--') &&
            (spec.type !== 'number' || Number.isFinite(Number(value))),
          'Invalid --' + key,
        )
      }
    }
  await execute(
    row?.command ?? cli.executable,
    [...(cli.args ?? []), ...(row?.args ?? []), ...args],
    cli.cwd === 'plugin' ? p.folder : root,
  )
  return true
}
