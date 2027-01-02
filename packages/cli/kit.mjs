import { report as writeReport } from './output.mjs'
import {productClient,installation,defaultClient} from './client-catalog.mjs'
import {stageProvider} from './product-build.mjs'
import {validateViewGrants} from '../contracts/view-grants.mjs'
import { sourceFile } from './plugin.mjs'
import { createPublicKey } from 'node:crypto'
import { approveWorkers } from './worker-approval.mjs'
import { authenticate, signRelease, runtimeFiles } from './distribution-files.mjs'
import fs from 'node:fs'
import { join, dirname, basename, resolve } from 'node:path'
import { tmpdir, homedir } from 'node:os'
import { create } from 'tar'
import { compileArtifact, createExtension, verifyArtifact, manifest } from './artifact.mjs'
import { check, idPattern } from '../contracts/index.mjs'
import { descriptor } from '../contracts/descriptors.mjs'
import { contributions } from '../contracts/contributions.mjs'
import { resolveAll, candidates, definition } from '../contracts/registry.mjs'
import { parseResource, filePath, fileOpener, resolveResource } from '../contracts/resources.mjs'
import { atomic, json, hash, exists, inside, userStudioHome } from '../services/files.mjs'
import { digest, base, version, environment, folderExtensions, productRegistry } from '../services/environment.mjs'
import { fingerprint } from './plugin-development.mjs'
import { declarations } from './types.mjs'

function serverIds(config) {
  const ids = config.servers ?? []
  check(
    Array.isArray(ids) &&
      ids.every((id) => typeof id === 'string' && idPattern.test(id)) &&
      new Set(ids).size === ids.length,
    'Invalid server bindings',
  )
  check(config.verifier === undefined || ids.includes(config.verifier), 'Invalid product verifier')
  return ids
}

function checkComposition(entries, defaults = {}) {
  for (const value of [
    defaults,
    defaults?.contracts ?? {},
    defaults?.protocols ?? {},
  ])
    check(
      value && typeof value === 'object' && !Array.isArray(value),
      'Invalid distribution defaults',
    )
  check(!entries.some(({meta}) => meta.runtime === 'server' && meta.server?.verifier), 'Invalid worker verifier')
  validateViewGrants(defaults.viewGrants ?? {},new Set(entries.filter(e=>e.meta.viewBundle).map(e=>e.meta.id)))
  const plugins = entries.map(({ meta }) => ({ ...meta, active: true }))
  for (const p of plugins) {
    for (const id of p.requires ?? [])
      check(
        plugins.some((x) => x.id === id),
        'Missing dependency: ' + id,
      )
    for (const row of p.provides ?? []) {
      if (!row.implements) continue
      if (!plugins.some(x=>x.contracts?.some(d=>d.id===row.implements && d.version===(row.version??1)))) continue
      const d = definition(plugins, { contract: row.implements, version: row.version ?? 1 })
      check(candidates(plugins,d).some(c => c.owner === p && c.row === row), 'Invalid contract implementation')
    }
    for (const dep of p.consumes ?? []) {
      const contract = typeof dep === 'object'
      let row
      if (contract) {
        try { row=resolveAll(plugins,dep,defaults.contracts).rows[0].row }
        catch (error) {
          if (['CONTRACT_NOT_FOUND','SERVICE_NOT_FOUND'].includes(error.message)) continue
          throw error
        }
      } else row = plugins
            .find((o) => o.id === dep.split('.')[0])
            ?.provides?.find((s) => s.id === dep.split('.')[1] && s.visibility !== 'private')
      if (!row) continue
      check(
        (row.permissions ?? []).every((permission) => p.permissions?.includes(permission)),
        'Missing caller permission for ' + (contract ? dep.contract : dep),
      )
    }
  }
  if(defaults.fileOpener!==undefined) fileOpener(plugins,defaults.fileOpener)
  for (const [protocol, id] of Object.entries(defaults.protocols ?? {})) {
    check(protocol!=='file', 'The file protocol belongs to Core')
    check(idPattern.test(protocol) && idPattern.test(id), 'Invalid protocol binding')
    resolveResource(plugins, 'studio://' + protocol + '/', undefined, defaults.protocols)
  }
  const protocols = new Set()
  for (const plugin of plugins) {
    for (const service of plugin.provides ?? [])
      if (service.resourceOperation) protocols.add(service.protocol ?? plugin.id)
  }
  for (const protocol of protocols)
    resolveResource(plugins, 'studio://' + protocol + '/', undefined, defaults.protocols)
  const roots = plugins.flatMap((p) =>
    contributions(p)
      .filter((r) => r.slot === 'shell.root' && r.render)
      .map((r) => p.id + ':' + r.id),
  )
  check(new Set(roots).size === roots.length, 'Duplicate root layout')
  for (const [contract, id] of Object.entries(defaults.contracts ?? {})) {
    check(
      plugins.some(
        (p) =>
          p.id === id &&
          plugins.some(q => q.contracts?.some(d => (d.group ?? d.id) === contract &&
            d.selection === 'single' && candidates(plugins,d).some(r => r.owner === p))),
      ),
      'Invalid contract binding',
    )
  }
  if (defaults.layout) check(roots.includes(defaults.layout), 'Missing root layout')
  check(roots.length < 2 || defaults.layout, 'Ambiguous root layout')
  return {
    roots,
    extensions: plugins.map((p) => ({
      id: p.id,
      version: p.version,
      runtime: p.runtime ?? 'isolated',
      permissions: p.permissions ?? [],
    })),
  }
}

function inspectRelease(dir, key) {
  const names = new Set([
    'release.json',
    'services.d.ts',
    'runtime',
    'extensions',
    ...(key ? ['release.sig'] : []),
  ])
  if (key) check(!inside(dir, fs.realpathSync(key)), 'Use an independent public key')
  if (!key) check(!exists(join(dir, 'release.sig')), 'Signed release requires --public-key')
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    check(
      names.has(entry.name) &&
        (['extensions', 'runtime'].includes(entry.name) ? entry.isDirectory() : entry.isFile()),
      'Unexpected release entry: ' + entry.name,
    )
  }
  const signer = key ? authenticate(dir, key) : undefined
  const lock = json(join(dir, 'release.json'))
  check(lock?.version === version && Array.isArray(lock.extensions), 'Incompatible release')
  check(lock.platform === process.platform && lock.arch === process.arch, 'Incompatible platform')
  check(
    fs
      .readdirSync(join(dir, 'extensions'), { withFileTypes: true })
      .every((d) => d.isDirectory() && lock.extensions.some((e) => e.id === d.name)),
    'Undeclared extension',
  )
  if(Object.keys(lock.defaults?.viewGrants??{}).length) check(signer,'View grants require a signed product')
  const servers = serverIds(lock)
  check(!servers.length || signer, 'Server modules require a signed product')
  for (const id of servers) {
    check(
      lock.extensions.some((e) => e.id === id),
      'Missing server owner',
    )
    sourceFile(join(dir, 'runtime'), 'dist/providers/' + id + '.mjs')
  }
  const entries = lock.extensions.map(({ id, hash, version }) => {
    check(typeof id === 'string' && idPattern.test(id), 'Invalid package')
    const entry = verifyArtifact(join(dir, 'extensions', id), servers)
    check(
      entry.meta.id === id && entry.hash === hash && entry.meta.version === version,
      'Artifact changed: ' + id,
    )
    return entry
  })
  check(new Set(entries.map((r) => r.meta.id)).size === entries.length, 'Duplicate extension')
  check(
    typeof lock.runtime === 'string' && digest(join(dir, 'runtime')) === lock.runtime,
    'Runtime changed',
  )
  check(hash(fs.readFileSync(join(dir, 'services.d.ts'))) === lock.types, 'Types changed')
  return {
    report: {
      ...checkComposition(entries, lock.defaults),
      product: lock.product,
      defaults: lock.defaults,
      signed: !!key,
    },
    entries,
    signer,
    lock,
  }
}

async function compose(file, stage, one = false) {
  const config = one ? { extensions: [file] } : json(file)
  check(Array.isArray(config?.extensions), 'Expected extensions array')
  check(config.toolchain === undefined || ['bundled', 'on-demand'].includes(config.toolchain), 'Invalid distribution toolchain')
  check(!config.core || config.core === version, 'Incompatible Core version')
  check(
    !config.product ||
      (typeof config.product.name === 'string' &&
        config.product.name.length > 0 &&
        typeof config.product.id === 'string' &&
        /^[a-z][a-z0-9.-]*$/.test(config.product.id) &&
        typeof config.product.version === 'string' &&
        config.product.version.length > 0),
    'Invalid product identity',
  )
  let icon
  if (config.product?.icon !== undefined) {
    check(
      typeof config.product.icon === 'string' &&
        /^[a-zA-Z0-9._-]+\.icns$/.test(config.product.icon),
      'Expected local .icns filename',
    )
    const fileName = join(dirname(file), config.product.icon)
    const stat = fs.lstatSync(fileName)
    check(stat.isFile() && stat.nlink === 1 && stat.size <= 4194304, 'Invalid product icon')
    icon = fs.readFileSync(fileName)
    check(
      icon.length > 8 &&
        icon.toString('ascii', 0, 4) === 'icns' &&
        icon.readUInt32BE(4) === icon.length,
      'Invalid product icon',
    )
    config.product.icon = 'product.icns'
  }
  fs.mkdirSync(join(stage, 'extensions'))
  const entries = []
  const sources = []
  const servers = serverIds(config)
  for (const source of config.extensions) {
    check(typeof source === 'string' && source.length > 0, 'Expected local source directory')
    const dir = fs.realpathSync(resolve(dirname(file), source))
    sources.push(dir)
    const spec = manifest(dir, servers)
    const target = join(stage, 'extensions', spec.meta.id)
    check(!exists(target), 'Duplicate extension: ' + spec.meta.id)
    fs.mkdirSync(target, { recursive: true })
    entries.push(await compileArtifact(dir, target, spec))
  }
  check(
    servers.every((id) => entries.some((e) => e.meta.id === id)),
    'Missing server owner',
  )
  const report = checkComposition(entries, config.defaults)
  const lock = {
    version,
    product: config.product,
    servers,
    verifier: config.verifier,
    platform: process.platform,
    arch: process.arch,
    defaults: config.defaults ?? {},
    extensions: entries.map(({ meta, hash }) => ({
      id: meta.id,
      version: meta.version,
      hash,
    })),
  }
  fs.writeFileSync(join(stage, 'release.json'), JSON.stringify(lock, null, 2))
  return { entries, lock, report, sources, icon, toolchain: config.toolchain, serverRoot: config.serverRoot }
}

// The signer and product, never a project path or package name, own persistent state.
function stateDirectory(signer, lock) {
  let path = fs.realpathSync(homedir())
  const identity = lock.product?.id ?? hash(JSON.stringify(lock))
  for (const segment of ['.studio-distributions', hash(signer), hash(identity)]) {
    path = join(path, segment)
    if (!exists(path)) fs.mkdirSync(path, { mode: 0o700 })
    check(
      fs.lstatSync(path).isDirectory() && fs.realpathSync(path) === path,
      'Invalid distribution state directory',
    )
  }
  return path
}

export async function recoverProduct(key,restore,jsonOutput){
  const release=dirname(fs.realpathSync(base))
  check(!inside(release,fs.realpathSync(key)), 'Use an independent public key')
  const {lock,signer}=inspectRelease(release,key)
  const id=lock.verifier
  check(id && digest(base)===lock.runtime,'Recovery verifier unavailable')
  const home=stateDirectory(signer,lock)
  const profile=environment({home})
  if(restore){
    const {authorizeInstall}=await import('../services/install-trust.mjs')
    const permit=await authorizeInstall({}, {action:'restore',id,home,root:base})
    permit()
    profile.setProductState(id,null)
  }
  writeReport('Verifier status',{id,active:!profile.load().productState?.[id]},jsonOutput)
}

async function startComposition(stage, build, v, launch, source = stage) {
  const { entries, lock, signer } = build
  const preview = !signer
  const home = preview ? join(stage, 'state') : stateDirectory(signer, lock)
  const fileTarget=v.uri && parseResource(v.uri).protocol==='file'
  check(!fileTarget || (!v.cwd && !preview),'Conflicting file target')
  const location = fileTarget ? filePath(v.uri) : v.cwd ?? (v.desktop && !v.uri ? (await productClient())?.lastFolder?.() : undefined)
  const target=preview?join(stage,'sandbox'):location?fs.realpathSync(location):''
  const singleFile=!preview && target && fs.statSync(target).isFile()?basename(target):undefined
  const root=singleFile?dirname(target):target
  if (preview) {
    fs.mkdirSync(home)
    fs.mkdirSync(root)
  } else if (root) {
    check(
      fs.statSync(root).isDirectory() && !inside(home, root),
      'Invalid folder',
    )
  }
  const serverCatalog=Object.fromEntries(entries.filter(({meta})=>lock.servers.includes(meta.id))
      .map(({meta})=>[meta.id,{...meta,server:{...meta.server,verifier:lock.verifier===meta.id}}]))
  const workerGrants = preview ? await approveWorkers(entries, meta => join(source, 'extensions', meta.id),
    root, v.readonly, Object.values(environment({home:userStudioHome()}).productCatalog())
      .find(meta => meta.server?.verifier)) : undefined
  const opts = {
    viewGrants: signer ? lock.defaults.viewGrants : undefined,
    serverCatalog,
    workerGrants,
    base,
    version,
    home,
    product: lock.product,
    root,
    singleFile,
    preview,
    initialUri: fileTarget?undefined:v.uri,
    composition: true,
    detached: !root || !!singleFile,
    readonly: !!v.readonly,
    layout: lock.defaults.layout,
    protocols: lock.defaults.protocols,
    fileOpener: lock.defaults.fileOpener,
    contracts: lock.defaults.contracts,
  }
  if (!preview && !v.uri && v.desktop) {
      const integration=await productClient()
      check(typeof integration?.createClient==='function','Client unavailable')
      opts.client=await integration.createClient(
        {home,release:v.release,key:fs.realpathSync(v['public-key'])},
        await import('../sdk/client.mjs'),
      )
      check(opts.client?.id===defaultClient,'Unexpected distribution client')
      opts.clientId=opts.client.id
      opts.desktop=true
  }
  const env = environment(opts)
  const installations = (entries, source) =>
    entries.map(({ meta, pkg, hash: artifactHash }) => ({
      type: 'plugin',
      id: meta.id,
      packageName: pkg.name,
      version: meta.version,
      enabled: true,
      active: true,
      source: 'npm',
      distribution: !preview,
      preview,
      meta,
      hash: artifactHash,
      path: join(source, 'extensions', meta.id),
      permissions: meta.permissions ?? [],
    }))
  let current = installations(entries, source)
  let generation = lock
  let installed
  if (!preview) {
    installed=environment({home:userStudioHome(),readonly:opts.readonly,singleFile})
    if (!opts.detached && !(v.uri && v.readonly))
      installed = folderExtensions(root, installed, opts.readonly)
  }
  const runtime=productRegistry(env,installed,()=>({rows:current,generation}))
  if (root && !v.json) console.log((preview ? 'Sandbox ' : 'Folder ') + root)
  const app = await launch(opts, runtime, v, (text) => text)
  if (!app.server) return
  if (!preview) return new Promise((resolve) => app.server.once('close', resolve))
  const dirty = new Map()
  const policy = (list) => JSON.stringify(list.map(({ meta, pkg }) => [meta, pkg.name]))
  const stamp = () => build.sources.map(fingerprint).join('/')
  let last = stamp(),
    running,
    closed = false,
    previous
  async function refresh() {
    for (const [id, time] of dirty) if (Date.now() - time > 90000) dirty.delete(id)
    if (dirty.size) return
    const next = stamp()
    if (next === last) return
    last = next
    const target = fs.mkdtempSync(join(stage, 'generation-'))
    try {
      const compiled = []
      for (const [i, dir] of build.sources.entries()) {
        const spec = manifest(dir)
        check(
          spec.meta.id === entries[i].meta.id,
          'Restart dev after changing the extension identity',
        )
        const dest = join(target, 'extensions', spec.meta.id)
        fs.mkdirSync(dest, { recursive: true })
        compiled.push(await compileArtifact(dir, dest, spec))
      }
      for (const { meta, hash } of compiled)
        if (meta.runtime === 'server') check(workerGrants.get(meta.id) === hash, 'Restart dev to approve worker changes')
      check(policy(compiled) === policy(entries), 'Restart dev after changing the manifest')
      if (closed || dirty.size || next !== stamp()) {
        last = ''
        return
      }
      if (compiled.every((item, i) => item.hash === current[i].hash)) return
      const old = previous
      current = installations(compiled, target)
      generation = {
        ...lock,
        extensions: compiled.map(({ meta, hash }) => ({
          id: meta.id,
          version: meta.version,
          hash,
        })),
      }
      previous = target
      if (old) fs.rmSync(old, { recursive: true, force: true })
      ;(v.json ? console.error : console.log)('Reloaded', current.map((p) => p.id).join(', '))
    } finally {
      if (previous !== target) fs.rmSync(target, { recursive: true, force: true })
    }
  }
  app.server.on('dev-edit', (tab, active) =>
    active ? dirty.set(tab, Date.now()) : dirty.delete(tab),
  )
  const timer = setInterval(() => {
    if (!running)
      running = refresh()
        .catch((e) => console.error('Preview unchanged:', e.message))
        .finally(() => {
          running = undefined
        })
  }, 500)
  await new Promise((resolve) => app.server.once('close', resolve))
  closed = true
  clearInterval(timer)
  await running
}

function copyRelease(source, dest) {
  fs.cpSync(source, dest, {
    recursive: true,
    filter(file) {
      const stat = fs.lstatSync(file)
      check(stat.isFile() || stat.isDirectory(), 'Linked or special release entry')
      return true
    },
  })
}

// A single atomic record selects immutable verified releases. Staging directories
// left behind by an interrupted update are never considered for activation.
function installedRelease(dir, key, previous = false) {
  check(key && !inside(dir, fs.realpathSync(key)), 'Use an independent public key')
  const record = json(join(dir, 'studio-install.json'))
  const id = previous ? record?.previous : record?.current
  check(typeof id === 'string' && /^[a-f0-9]{64}$/.test(id), 'No installed revision')
  const source = join(dir, id)
  check(fs.lstatSync(source).isDirectory(), 'Invalid revision directory')
  const result = inspectRelease(source, key)
  check(
    hash(fs.readFileSync(join(source, 'release.json'))) === id &&
      result.lock.product?.id === record.product,
    'Invalid installed identity',
  )
  return { source, id, product: record.product, report: result.report }
}

function switchRelease(dir, key, input) {
  check(key && !inside(dir, fs.realpathSync(key)), 'Use an independent public key')
  if (input)
    check(!inside(input, dir) && !inside(dir, input), 'Separate installation directory required')
  const record = join(dir, 'studio-install.json')
  if (!input) {
    const next = installedRelease(dir, key, true)
    // Recovery must also work if the active runtime was damaged.
    const { current } = json(record)
    atomic(record, {
      product: next.product,
      current: next.id,
      previous: current,
    })
    return next
  }
  const current = exists(dir) ? installedRelease(dir, key) : undefined
  const stage = fs.mkdtempSync(join(current ? dir : dirname(dir), '.studio-install-'))
  try {
    const copy = join(stage, 'release')
    copyRelease(input, copy)
    const { lock, report } = inspectRelease(copy, key)
    const product = lock.product?.id
    check(product && (!current || current.product === product), 'Expected matching product ID')
    const id = hash(fs.readFileSync(join(copy, 'release.json')))
    if (current?.id === id) return current
    const parent = current ? dir : stage
    const revision = join(parent, id)
    if (exists(revision)) {
      check(fs.lstatSync(revision).isDirectory(), 'Invalid revision directory')
      inspectRelease(revision, key)
      check(
        hash(fs.readFileSync(join(revision, 'release.json'))) === id,
        'Invalid installed identity',
      )
    } else fs.renameSync(copy, revision)
    atomic(join(parent, 'studio-install.json'), {
      product,
      current: id,
      previous: current?.id,
    })
    if (!current) fs.renameSync(stage, dir)
    return { source: join(dir, id), id, product, report }
  } finally {
    if (exists(stage)) fs.rmSync(stage, { recursive: true, force: true })
  }
}

export async function kit(args, v, launch) {
  const [group, action, input] = args
  const offline = group === 'distribution' && action === 'command'
  if (offline) {
    check(input && args.length >= 5 && Object.keys(v).every(k => ['public-key','json'].includes(k)),
      'distribution command RELEASE OWNER COMMAND [ARGS...] --public-key KEY')
  } else check(args.length <= 3, 'Unexpected arguments')
  check(
    !(v.cwd || v.readonly) || action === 'run',
    'Directory and read-only flags require distribution run',
  )
  check(
    v.uri === undefined || (['run', 'dev'].includes(action) && v.uri.startsWith('studio://')),
    'Invalid distribution URI',
  )
  const single = group === 'extension'
  check(!v.ui || (single && action === 'create'), 'Use --ui with extension create')
  check(!v['sign-key'] || (!single && action === 'build'), 'Use --sign-key with distribution build')
  check(
    !v['public-key'] ||
      (!single && ['verify', 'run', 'command', 'install', 'rollback', 'app'].includes(action)),
    'Unexpected public key',
  )
  if (single && action === 'create') {
    check(typeof input === 'string' && idPattern.test(input), 'Invalid extension ID')
    createExtension(input, v.ui)
    return writeReport('Extension created', {id:input, source:resolve(input)}, v.json)
  }
  let installedProduct = false
  let target = fs.realpathSync(input ?? (single ? '.' : 'distribution.json'))
  const report = (data) => writeReport((single ? 'Extension ' : 'Distribution ') + action, data, v.json)
  if (!single && action === 'app') {
    check(
      input && v.output && (!installation?.suffix || v.output.endsWith(installation.suffix)) && v['public-key'],
      'Expected release, --output BUNDLE and --public-key',
    )
    const dest = resolve(v.output)
    const key = fs.realpathSync(v['public-key'])
    const parent = fs.realpathSync(dirname(dest))
    check(
      !exists(dest) && !inside(target, parent) && !inside(target, key),
      'Use an independent key and a new app path outside the release',
    )
    const stage = fs.mkdtempSync(join(parent, '.studio-app-'))
    try {
      const { productLauncher } = await productClient() ?? {}
      check(typeof productLauncher==='function','Client packaging unavailable')
      const verified = inspectRelease(target, key)
      // Never import integration code from a release supplied to the packaging command.
      const preset = json(join(target,'runtime/presets/desktop.json'), {})
      check(defaultClient && preset.defaultClient === defaultClient &&
        preset.clients?.includes(defaultClient), 'Distribution client mismatch')
      const clientPackage = json(join(target,'runtime/clients',defaultClient,'package.json'), {})
      check(clientPackage.studio?.id === defaultClient, 'Missing distribution client')
      let prepared = false
      await productLauncher(
        stage,
        verified.lock.product,
        (resources) => {
          check(!prepared && inside(stage,fs.realpathSync(resources)), 'Invalid client resources')
          const copy = join(resources, 'release')
          const publisher = join(resources, 'publisher.pem')
          copyRelease(target, copy)
          fs.writeFileSync(
            publisher,
            createPublicKey({ key: verified.signer, format: 'der', type: 'spki' }).export({
              format: 'pem',
              type: 'spki',
            }),
            { flag: 'wx' },
          )
          const checked = inspectRelease(copy, publisher)
          check(
            verified.signer.equals(checked.signer) &&
              JSON.stringify(checked.lock) === JSON.stringify(verified.lock),
            'Release changed',
          )
          prepared = true
        },
        verified.lock.product?.icon ? join(target, 'runtime/product.icns') : undefined,
      )
      check(prepared,'Client omitted signed release')
      fs.renameSync(stage, dest)
      return report({ output: dest, product: verified.lock.product })
    } finally {
      if (exists(stage)) fs.rmSync(stage, { recursive: true, force: true })
    }
  }
  if (!single && action === 'install') {
    check(input && v.output && v['public-key'], 'Expected release, --output and --public-key')
    const output = resolve(v.output)
    check(!exists(output) || fs.lstatSync(output).isDirectory(), 'Invalid installation directory')
    const dir = join(fs.realpathSync(dirname(output)), basename(output))
    return report(switchRelease(dir, v['public-key'], target))
  }
  if (!single && action === 'rollback') {
    check(input && !v.output && v['public-key'], 'Expected installation and --public-key')
    return report(switchRelease(target, v['public-key']))
  }
  if (
    !single &&
    ['verify', 'run', 'command'].includes(action) &&
    fs.statSync(target).isDirectory() &&
    exists(join(target, 'studio-install.json'))
  ) {
    const installed = installedRelease(target, v['public-key'])
    if (action === 'verify') return report(installed.report)
    installedProduct = true
    target = installed.source
  }
  if (!single && action === 'verify' && fs.statSync(target).isDirectory())
    return report(inspectRelease(target, v['public-key']).report)
  if (!single && (action === 'run' || offline)) {
    check(v['public-key'], 'Use --public-key from a trusted source')
    check(!inside(target, fs.realpathSync(v['public-key'])), 'Use an independent public key')
    const stage = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-run-'))
    try {
      const source = join(stage, 'verified')
      copyRelease(target, source)
      const verified = inspectRelease(source, v['public-key'])
      if (serverIds(verified.lock).length) {
        check(
          fs.realpathSync(base) === fs.realpathSync(join(target, 'runtime')) &&
            digest(base) === verified.lock.runtime,
          'Launch with the verified product runtime',
        )
      }
      if (offline) {
        const [, , , id, command, ...params] = args
        const owner = verified.entries.find(e => e.meta.id === id)?.meta
        check(verified.lock.servers.includes(id) && Array.isArray(owner?.server?.commands) &&
          owner.server.commands.includes(command), 'Unknown server command')
        const {runProviderCommand} = await import('./provider.mjs')
        return await runProviderCommand(owner, command, fs.realpathSync('.'), params, v.json)
      }
      return await startComposition(stage, verified, {...v,release:target,installedProduct}, launch, source)
    } finally {
      fs.rmSync(stage, { recursive: true, force: true })
    }
  }
  if (single && action === 'verify') {
    const dir = exists(join(target, 'build', 'package.json')) ? join(target, 'build') : target
    const { meta, hash } = verifyArtifact(dir)
    return report({
      hash,
      interface: descriptor({ ...meta, contributions: contributions(meta) }),
    })
  }
  if (single && action === 'pack') {
    const dir = join(target, 'build')
    const { meta } = verifyArtifact(dir)
    const file = resolve(v.output ?? meta.id + '-' + meta.version + '.tgz')
    check(!exists(file), 'Output exists')
    await create(
      { cwd: dir, file, gzip: true, prefix: 'package', portable: true },
      fs.readdirSync(dir),
    )
    return report({ file })
  }
  check(['build', 'dev', 'verify'].includes(action), 'Unknown build action')
  const publish = action === 'build'
  const dest = resolve(v.output ?? (single ? join(target, 'build') : 'release'))
  if (publish) check(!exists(dest), 'Output exists: ' + dest)
  const stage = fs.mkdtempSync(
    join(publish ? dirname(dest) : fs.realpathSync(tmpdir()), '.studio-build-'),
  )
  try {
    if (single && publish) {
      const { meta, hash } = await compileArtifact(target, stage)
      fs.renameSync(stage, dest)
      return report({ id: meta.id, hash, output: dest })
    }
    const result = await compose(target, stage, single)
    if(Object.keys(result.lock.defaults.viewGrants??{}).length) check(publish && v['sign-key'],'View grants require a signed product')
    if (result.lock.servers.length)
      check(publish && v['sign-key'], 'Server modules require a signed product')
    if (action === 'dev') return await startComposition(stage, result, v, launch)
    if (publish) {
      fs.writeFileSync(
        join(stage, 'services.d.ts'),
        declarations(result.entries.map((e) => descriptor(e.meta))),
      )
      result.lock.types = hash(fs.readFileSync(join(stage, 'services.d.ts')))
      runtimeFiles(stage, result.toolchain)
      if (result.lock.servers.length) {
        const dir = join(stage, 'runtime/dist/providers')
        fs.mkdirSync(dir)
        for (const id of result.lock.servers) {
          const index = result.entries.findIndex((e) => e.meta.id === id)
          if(result.serverRoot!==undefined){
            const source=sourceFile(dirname(target),join(result.serverRoot,id+'.mjs'))
            fs.copyFileSync(source,join(dir,id+'.mjs'))
            const parent=dirname(source)
            if(exists(join(parent,id+'.public.mjs')))
              fs.copyFileSync(sourceFile(parent,id+'.public.mjs'),join(dir,id+'.public.mjs'))
            if(exists(join(parent,id))){
              check(fs.lstatSync(join(parent,id)).isDirectory(),'Invalid server tree')
              digest(join(parent,id))
              fs.cpSync(join(parent,id),join(dir,id),{recursive:true})
            }
          }else await stageProvider({source:result.sources[index],root:dirname(target),output:dir,id})
        }
        if (result.lock.verifier)
          fs.writeFileSync(join(dir, 'verifier.json'), JSON.stringify(result.lock.verifier))
      }
      if (result.icon) {
        fs.writeFileSync(join(stage, 'runtime/product.icns'), result.icon, { flag: 'wx' })
      }
      result.lock.runtime = digest(join(stage, 'runtime'))
      fs.writeFileSync(join(stage, 'release.json'), JSON.stringify(result.lock, null, 2))
      if (v['sign-key']) signRelease(stage, v['sign-key'])
      fs.renameSync(stage, dest)
    }
    report({ ...result.report, output: publish ? dest : undefined })
  } finally {
    fs.rmSync(stage, { recursive: true, force: true })
  }
}
