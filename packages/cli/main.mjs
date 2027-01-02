import {resourceRouter} from '../services/resource-router.mjs'
import {filePath,parseResource} from '../contracts/resources.mjs'
import { commands, usage, development, management, queries } from './commands.mjs'
import { discover, findInstances, withLaunchLock } from '../services/control.mjs'
import { runClient } from './clients.mjs'
import { setTimeout as delay } from 'node:timers/promises'
import { report, reportText } from './output.mjs'
import { serverProviders } from '../services/providers.mjs'
import { toolsFor } from '../services/tools.mjs'
import { parseArgs } from 'node:util'
import { basename, dirname, resolve, join } from 'node:path'
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { check, idPattern } from '../contracts/index.mjs'
import { environment, directoryExtensions, folderExtensions, base, version } from '../services/environment.mjs'
import { hash, managedProjectEnvironment, json, exists, userStudioHome } from '../services/files.mjs'
import { serve } from '../server/index.mjs'
function parseOptions(argv) {
  const commandArgs = argv.filter(arg => arg !== '--json')
  const parsed = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      ...Object.fromEntries(
        [
          'json',
          'security',
          'safe-mode',
          'project',
          'standalone',
          'dom',
          'tab',
          'skills',
          'sources',
          'debug',
          'local',
          'global',
          'readonly',
          'open',
          'no-open',
          'verify',
          'dry-run',
          'yes',
          'all',
          'allow-headless',
        ].map((k) => [k, { type: 'boolean' }]),
      ),
      ...(commandArgs[0] === 'distribution' && commandArgs[1] === 'run' ? { desktop: {type:'boolean'} } : {}),
      binary:{type:'boolean'},sync:{type:'string'},uri:{type:'string'},cursor:{type:'string'},revision:{type:'string'},stdin:{type:'boolean'},ui:{type:'boolean'},
      filesystem: { type: 'string' },
      layout: { type: 'string' },
      cwd: { type: 'string', short: 'w' },
      home: { type: 'string' },
      port: { type: 'string', short: 'p' },
      output: { type: 'string' },
      'sign-key': { type: 'string' },
      'public-key': { type: 'string' },
      to: { type: 'string' },
      version: { type: 'boolean', short: 'v' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  check(!(parsed.values.open && parsed.values['no-open']), '--open and --no-open are mutually exclusive')
  check(!parsed.values.open || !Object.hasOwn(commands, parsed.positionals[0]), 'Use --open with a workspace path')
  return parsed
}

export async function main(argv, dev = false, client = null, prepareDevelopment, projectBuild) {
  if(!client&&!dev&&!argv.length)return reportText(usage(),false,true)
  if(!client&&!dev&&await runClient(argv))return
  if (!client && await (await import('./workspace.mjs')).dispatch(argv)) return
  const { values: v, positionals: args } = parseOptions(argv)
  if (v.help) return reportText(usage(Object.hasOwn(commands, args[0]) ? args[0] : undefined), v.json, true)
  if (v.version) return v.json ? report('Version', {version}, true) : reportText(version, false, true)
  const group = Object.hasOwn(commands, args[0]) ? args[0] : null
  check(!v.verify || (group === 'open' && args.length === 2 && !v['no-open']), 'Use studio open PATH --verify')
  if(v.filesystem!==undefined)check(!group&&/^[a-z][a-z0-9-]*$/.test(v.filesystem),'Invalid filesystem provider')
  const extension = group === 'extension'
  if (['file','distribution','extension'].includes(group) && !args[1])
    return reportText(usage(group), v.json, true)
  check([v.local, v.global, v.home].filter(Boolean).length <= 1, '--local, --global and --home are mutually exclusive')
  if (extension && args[1] === 'toolchain') {
    check(!dev && args.length === 2 && Object.keys(v).every(key =>
      ['json', 'dry-run'].includes(key)), usage('extension'))
    const { prepareToolchain } = await import('./toolchain.mjs')
    return report('Plugin toolchain', prepareToolchain(v['dry-run']), v.json)
  }
  if (extension && args[1] === 'store') {
    const action = args[2]
    check(!dev && args.length === 3 && ['list','prune'].includes(action) &&
      Object.keys(v).every(key => key === 'json' || (key === 'dry-run' && action === 'prune') ||
        (key === 'readonly' && (action === 'list' || v['dry-run']))), usage('extension'))
    const { extensionStore } = await import('../services/extension-store.mjs')
    return report('Extension store', extensionStore(action, v['dry-run']), v.json)
  }
  if (v.sources) {
    check(extension && args[1] === 'list' && args.length === 2 &&
      Object.keys(v).every(key => ['sources','local','global','json','cwd'].includes(key)), usage('extension'))
    if (!v.global) v.local = true
  }
  if (v.skills) {
    check(extension && args[1] === 'list' && args.length === 2 &&
      Object.keys(v).every(key => ['skills','json','cwd','local','global','home','port','readonly'].includes(key)), usage('extension'))
    args.push('--skills')
  }
  if (v.dom || v.tab) {
    const template = v.tab ? 'tab' : 'dom'
    check(extension && args[1]==='create' && args.length===3 && Object.keys(v).every(k=>[template,'json'].includes(k)),usage('extension'))
    ;(await import('./artifact.mjs')).createExtension(args[2],template)
    return report('Extension created',{id:args[2],source:resolve(args[2])},v.json)
  }
  if (v.standalone) {
    check(extension && ['create','dev'].includes(args[1]) && !v.local && !v.global && !v.home && !v.project, usage('extension'))
    delete v.standalone
  } else if (extension && ['create','dev','deploy'].includes(args[1]) && !v.project && !v.ui && !v.global && !v.home) {
    v.local = true
  }
  if (v.project) {
    check(extension && args[1] === 'create' && args.length === 3 && Object.keys(v).every(k => ['project','json'].includes(k)), 'Use --project with extension create')
    ;(await import('./plugin.mjs')).createPlugin(args[2])
    return report('Extension created', {id:args[2], source:resolve(args[2])}, v.json)
  }
  const scoped = extension && (v.local || v.global) && ['create','dev','deploy'].includes(args[1])
  check(!v.local || (extension && !v.port && (scoped || management.includes(args[1]) || ['list','info'].includes(args[1]))), 'Use --local for extension management')
  if(v['safe-mode'] && v['public-key']){
    check(!dev&&Object.keys(v).every(k=>['safe-mode','public-key','json'].includes(k)) && (!args.length || (args.length===1&&args[0]==='restore')),'Unexpected recovery options')
    const {recoverProduct}=await import('./kit.mjs')
    return recoverProduct(v['public-key'],args.length===1,v.json)
  }
  if(v['safe-mode']){
    check(!dev && Object.keys(v).every(k=>['safe-mode','json'].includes(k)) && (!args.length || (args.length===1 && args[0]==='restore')),'studio --safe-mode [restore]')
    const home=userStudioHome()
    const globalEnv=environment({home})
    const catalog=globalEnv.productCatalog()
    const verifiers=Object.values(catalog).filter(p=>p.server?.verifier===true)
    check(verifiers.length===1,'Recovery verifier unavailable')
    const {id}=verifiers[0]
    const row=globalEnv.inspect(r=>r.type==='plugin'&&r.id===id)[0]
    if(!args.length){
      let status={available:false}
      if(row?.active&&!row.changed){
        try{
          const {describeVerifier}=await import('../services/verification.mjs')
          const {public:info}=await describeVerifier(verifiers[0])
          status={available:info.available,method:info.method}
        }catch{ /* Diagnostics must remain available for a damaged provider. */ }
      }
      return report('Verifier status',{id,active:!!row?.active,changed:!!row?.changed,...status},v.json)
    }
    if(row&&globalEnv.isProduct(row)){
      const {pinnedModule}=await import('../services/host-profile.mjs')
      const provider=await pinnedModule(verifiers[0])
      check(typeof provider.verify==='function'&&typeof provider.capabilities==='function','Restore the approved host snapshot from backup')
      return report('Verifier already active',{id,active:true},v.json)
    }
    check(row && row.source==='builtin' && (row.removed || !row.changed),'Repair the trusted distribution first')
    const {authorizeInstall}=await import('../services/install-trust.mjs')
    const permit=await authorizeInstall(catalog,{action:'restore',id,home,root:base})
    permit()
    globalEnv.toggle('plugin',id,true)
    return report('Verifier restored',{id,active:true},v.json)
  }
  if (v['sign-key'] || v['public-key']) check(args[0]==='distribution' && !v.help,'Keys require distribution')
  if (group === 'distribution' || (extension && !scoped && development.includes(args[1]))) {
    check(Object.keys(v).every(k=>['json','output','port','no-open','sign-key','public-key','ui','cwd','readonly','uri','desktop'].includes(k)), 'Unexpected development option')
    const {kit}=await import('./kit.mjs')
    return kit(args,v,launch)
  }
  check(!v.ui,'Use --ui with extension create')
  check(v.uri===undefined,'Use --uri with distribution run or dev')
  if (v.security) check(args[0] === 'doctor', 'studio doctor [--security] [--json]')
  const t = (text) => text
  if (group === 'update') {
    check(!dev && args.length === 1 && Object.keys(v).every(k => ['dry-run','all','yes','json'].includes(k)), usage(group))
    v.global = true
  }
  const cmd = group ? args.shift() : 'launch'
  const editing = extension && management.includes(args[0]) && !v.port
  if (editing && !v.home && !v.local) v.global = true
  if (extension && v.port) check(!management.includes(args[0]) || ['enable','disable','uninstall'].includes(args[0]), usage('extension'))
  if (extension && management.includes(args[0])) {
    check(!v.all || (args[0] === 'update' && args.length === 1), usage('extension'))
    check(!v.to || (args[0] === 'update' && !v.all), usage('extension'))
  }
  const positionalUri=cmd==='launch'&&args[0]?.startsWith('studio://')?args[0]:undefined
  const initialUri=positionalUri&&parseResource(positionalUri).protocol!=='file'?positionalUri:undefined
  if (cmd === 'launch')
    check(args.length <= 1 && !(args.length && v.cwd && !initialUri), 'Specify only one folder')
  const empty = !!initialUri&&!v.cwd || !dev&&cmd==='launch'&&!v.cwd&&!args.length&&!v.local&&!v.home
  const raw = positionalUri ? initialUri?undefined:filePath(positionalUri) : args[0]
  const target = empty ? '' : fs.realpathSync(resolve(v.cwd || (cmd === 'launch' && raw) || '.'))
  const singleFile = cmd === 'launch' && target && fs.statSync(target).isFile() ? basename(target) : undefined
  const detached = !!singleFile || empty
  check(!detached || !v.local,'Directory required for --local')
  const root = singleFile ? dirname(target) : target
  check(empty || fs.statSync(root).isDirectory(), 'Folder must be a directory')
  if (extension && args[0] === 'run') {
    const [, id, command, ...params] = args
    const owner = environment({home:userStudioHome()}).productCatalog()[id]
    check(owner?.server?.commands?.includes(command) && !Object.keys(v).some(k => !['cwd','json'].includes(k)), usage('extension'))
    const installed = environment({home:userStudioHome()})
    check(installed.inspect(row => row.id === id)[0]?.active, 'Extension unavailable')
    return (await import('./provider.mjs')).runProviderCommand(owner, command, root, params, v.json)
  }
  const local = join(userStudioHome(),'projects',hash(root))
  check(!dev || !v.global, 'Development mode cannot select the global environment')
  const inherit =
    !detached && !v.home && !v.local && !v.global && (dev || managedProjectEnvironment(local))
  if (((inherit && dev) || v.local) && exists(local))
    check(
      fs.lstatSync(local).isDirectory(),
      'Folder .studio must be a directory, not a file or symbolic link',
    )
  const globalHome = userStudioHome()
  const home = v.home ? resolve(v.home) : v.local || inherit ? local : globalHome
  check(root !== home, 'Cannot use the user environment as a folder')
  if (cmd === 'open' || cmd === 'status') {
    check(!v.port || (/^\d+$/.test(v.port) && +v.port > 0 && +v.port <= 65535), 'Invalid port')
    check(
      cmd === 'open' ? args.length > 0 && args.length <= 64 : !args.length,
      'studio open PATH... | studio status',
    )
    if (cmd === 'status' && v.all) {
      check(!v.port && !v.home && !v.global && !v.cwd, 'Use status --all without selectors')
      const instances = await findInstances(undefined, undefined, undefined, true)
      return report('Studio instances', { instances: instances.map(describe) }, v.json)
    }
    const blocked = new Set()
    const lookup = async () => {
      const instances = await findInstances(v.port && !v.cwd ? undefined : root,
        v.home || v.global ? home : undefined, v.port, false,
        cmd === 'status' ? url => blocked.add(url) : undefined)
      const matches = instances.filter((x) => !v.readonly || x.status.readonly)
      check(matches.length <= 1, 'Multiple Studio instances. Select one with -p PORT.')
      return matches[0]
    }
    let client = await lookup()
    if (!client && blocked.size) {
      return reportBlocked(blocked, v.json)
    }
    const reused = !!client
    const linksOnly = !!v['no-open']
    if (v.verify) check(client?.status.clients, 'Verification requires a connected Studio tab')
    if (!client && cmd === 'open') {
      const flags = ['global', 'local', 'readonly'].filter((k) => v[k]).map((k) => '--' + k)
      flags.push(linksOnly ? '--no-open' : '--open')
      if (v.home) flags.push('--home', home)
      if (v.port) flags.push('-p', v.port)
      const child = spawn(
        process.execPath,
        [join(base, 'packages/cli/index.mjs'), '-w', root, ...flags],
        { stdio: 'ignore', detached: true, env: { ...process.env, STUDIO_OPEN_WORKER: '1' } },
      )
      child.unref()
      for (let i = 0; i < 60 && !client; i++) {
        await delay(150)
        client = await lookup()
      }
    } else if (!linksOnly && client && cmd === 'open' && !client.status.clients) openBrowser(client.url)
    if (!linksOnly && cmd === 'open' && client && !client.status.clients) {
      for (let i = 0; i < 60 && !client?.status.clients; i++) {
        await delay(150)
        client = await lookup()
      }
    }
    const paths = [
      ...new Set(args.map((p) => p.startsWith("studio://")?filePath(p):p.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, ''))),
    ]
    const result = !client
      ? { running: false, status: 'offline' }
      : cmd === 'status'
        ? describe(client)
        : !linksOnly && !client.status.clients
          ? { status: 'no-client' }
          : await client.open(paths, linksOnly, v.verify)
    if (client && cmd === 'open') {
      Object.assign(result, describe(client), { reused })
      if (result.results) {
        result.results = result.results.map((status, i) => ({
          path: paths[i], status,
          ...(result.links?.[i] ? { url: client.url + '/#open=' + result.links[i] } : {}),
        }))
        delete result.links
        if (v.json) result.resources = result.results
      }
    }
    if (cmd === 'open' && result.status !== 'ok') process.exitCode = 1
    const title = cmd === 'status' ? 'Workbench status' :
      reused ? 'Studio is already running · Open resources' : 'Open resources'
    return report(title, result, v.json)
  }
  const opts = {
    desktop: !!client && !dev,
    client,
    clientId: client?.id,
    background: !dev && process.env.STUDIO_OPEN_WORKER === '1',
    scope: v.global ? 'global' : v.home ? 'home' : 'auto',
    detached, singleFile, initialUri,
    terminal: !!client && dev,
    fileSystemProvider:v.filesystem,
    layout: v.layout,
    inherited: home === local && home !== globalHome,
    trustDir:
      home === local && home !== globalHome
        ? join(dirname(globalHome), '.studio-trust')
        : undefined,
    root,
    home,
    dev,
    base,
    readonly: v.readonly,
    dryRun: v['dry-run'],
    debug: v.debug,
  }
  const env = environment(dev && detached ? { ...opts, dev: false } : opts)
  const followFolder = cmd === 'launch' && !dev && !detached && !v.home && !v.local && !v.global
  const runtime = followFolder
    ? folderExtensions(root, inherit ? environment({ home: globalHome, readonly: v.readonly }) : env, v.readonly)
    : inherit && home !== globalHome
      ? directoryExtensions(env, environment({ home: globalHome, readonly: v.readonly }))
      : env
  const dry = v['dry-run']
  if (cmd === 'docs') {
    const { interfaces } = await import('./catalog.mjs')
    if (args[0] === 'types') {
      const { declarations } = await import('./types.mjs')
      const text = declarations(interfaces(runtime, base, 'interfaces'))
      if (!v.output) return reportText(text, v.json)
      const file = resolve(root, v.output)
      check(
        !opts.readonly &&
          file.endsWith('.d.ts') &&
          file.startsWith(root + '/') &&
          fs.realpathSync(resolve(file, '..')) === resolve(file, '..') &&
          !exists(file),
        'Choose a new .d.ts file in this folder',
      )
      const providers = await serverProviders(runtime.productCatalog(), opts)
      try {
        resourceRouter(providers,opts,false).files.save(
          { path: file.slice(root.length + 1), text },
          { requireUnchangedText: true },
        )
        return report('Type declarations', {output:file}, v.json)
      } finally {
        providers.refresh([])
      }
    }
    return report('Developer interfaces', interfaces(runtime, base, args[0] || 'interfaces', args[1]), v.json)
  }
  if (v.sources) {
    const { developmentSources } = await import('./plugin-development.mjs')
    return report('Extension sources', developmentSources(home, env, v.global), v.json)
  }
  if (scoped || (extension && args[0] === 'deploy')) {
    check(
      args.length === 2 && (v.local || v.global) && !dev,
      'Specify a plugin and --local or --global',
    )
    check(!v.readonly, 'Read-only mode')
    const { localPlugin } = await import('./plugin-development.mjs')
    let trusted = false
    if (!projectBuild && v.local && ['dev', 'deploy'].includes(args[0])) {
      const { developmentTrust, ordinaryBuild } = await import('../services/development-trust.mjs')
      const trust = developmentTrust(root)
      const managed = idPattern.test(args[1])
      const allowed = () => managed ? trust.current().mode === 'develop' : trust.allowsSource(resolve(args[1]))
      if (dry && v.json) {
        const plan = await localPlugin(args[0], args[1], { opts, env, dry: true, silent: true })
        const approval = allowed() && ordinaryBuild(plan) ? 'directory' : 'review'
        return report('Extension plan', { ...plan, approval }, true)
      }
      if (!dry && allowed()) {
        const plan = await localPlugin(args[0], args[1], { opts, env, dry: true, silent: true })
        trusted = ordinaryBuild(plan)
        if (trusted) opts.localApproval = meta => {
          check(allowed() && meta.id === plan.id && ordinaryBuild(meta), 'TRUST_REVOKED')
          return true
        }
      }
    }
    if (!projectBuild && !dry && v.local && (trusted || v.yes || !process.stdin.isTTY) && ['dev','deploy'].includes(args[0]) && idPattern.test(args[1])) {
      const owner = await discover(root)
      if (owner?.projectHost && owner.base === hash(base) && !owner.status.readonly) {
        await localPlugin(args[0], args[1], {opts, env, dry:true, silent:true})
        console.error('Studio · Checking workbench policy.')
        const result = await owner.dispatch({channel:'cli', project:{action:args[0],id:args[1]}})
        return report('Project extension', result, v.json)
      }
    }
    const preview = await localPlugin(args[0], args[1], {
      projectBuild,
      opts,
      env,
      dry,
      yes: trusted || v.yes,
      json: v.json,
    })
    if (!preview?.runtime) return preview
    try {
      const app = await launch(
        { ...opts, preview: true },
        preview.runtime,
        { ...v, port: v.port ?? '0' },
        t,
      )
      preview.watch(app.server)
      return app
    } catch (error) {
      preview.close()
      throw error
    }
  }
  if(cmd==='file'||cmd==='mcp'||(cmd==='extension' && args[0]==='call')){
    check(Object.keys(v).every(k=>['stdin','cursor','revision','binary','sync','cwd','port','global','local','home','json'].includes(k)),'Unexpected option')
    const {bridgeCommand}=await import('./bridge.mjs')
    return bridgeCommand(cmd,args,v,{...opts,version},runtime)
  }
  if(cmd==='extension' && ['enable','disable','uninstall'].includes(args[0]) && v.port){
    check(args.length===2 && Object.keys(v).every(k=>['cwd','port','json','dry-run'].includes(k)),'Unexpected management option')
    const client=await discover(v.cwd?root:undefined,undefined,v.port)
    check(client,'NO_SESSION')
    return report('Extension management', await client.dispatch({channel:'cli',management:args,dry:!!v['dry-run']}), v.json)
  }
  if (extension && !editing){
    check(queries.includes(args[0]), usage('extension'))
    const {extensionQuery}=await import('./extension-query.mjs')
    const client = v.local ? undefined : await discover(v.port && !v.cwd ? undefined : root, v.home || v.global ? home : undefined, v.port)
    check(client||!v.port,'NO_SESSION')
    return extensionQuery(args,{...opts,json:v.json,localOnly:v.local},runtime,false,client)
  }
  if (cmd === 'update') {
    const { updateProgram } = await import('./update.mjs')
    return updateProgram(env, v, dry)
  }
  if (!dry && !v.readonly && cmd !== 'doctor') env.recover()
  if (cmd === 'launch' && !dry && !v.readonly && home !== globalHome && exists(env.lock)) {
    const { registerOpenedStore } = await import('../services/extension-store.mjs')
    registerOpenedStore(home, env.load())
  }
  const log = (value) => report(cmd === 'doctor' ? 'Workbench diagnostics' : 'Extension management', value, v.json)
  if (!v.json)
    console.log(t('Folder') + ' ' + root + '\n' + t('Studio environment') + ' ' + home)
  if (cmd === 'doctor') {
    const { securityReport } = await import('../services/plugin-security.mjs')
    const rows = runtime.inspect(row => !v.security || row.type === 'plugin')
    const catalog = runtime.productCatalog()
    const security = securityReport(rows.filter(row => row.type === 'plugin' && !row.removed)
      .map(row => {
        const owner = row.global ? runtime.globalEnv : env
        const scope = row.global || home === globalHome ? 'global' : home === local ? 'local' : 'custom'
        return { scope, ...owner.diagnose(row, catalog, 'en') }
      }))
    if (v.security) return log(security)
    return log({
      program: base,
      version,
      environment: home,
      security,
      extensions: rows.map(({ meta, ...row }) => ({ ...row, tools: toolsFor(meta) })),
    })
  }
  if (editing) {
    const [action, id] = args
    check(args.length === 2 || (action === 'update' && v.all && !id), usage('extension'))
    const state = env.load()
    const collection = action === 'install' ? id.endsWith('.json') :
      Object.hasOwn(state.toolkits ?? {}, id) ||
      (action === 'rollback' && !state.entries['plugin:' + id] && !Object.hasOwn(env.productCatalog(), id))
    if (collection) check(!v.to, 'Collection versions are declared in their manifest')
    if (action === 'install' && !collection && !dry && !v.home && (v.yes || !process.stdin.isTTY)) {
      const owner = await discover(root)
      if (owner?.projectHost && owner.base === hash(base) && !owner.status.readonly) {
        opts.submitPackage = packageInfo => {
          console.error('Studio · Confirm in the Studio workbench.')
          return owner.dispatch({channel:'cli',project:{action,global:!!v.global,...packageInfo}})
        }
      }
    }
    const result = await env.manage(collection ? 'toolkit' : 'plugin', action, id, {...v, locale:'en'})
    if (action === 'update' && Array.isArray(result) && result.some(row => row.error)) process.exitCode = 1
    return log(result)
  }
  check(cmd === 'launch', 'Unknown command')
  opts.loadWorkspace = !opts.background && !v['safe-mode']
  return launch(opts, runtime, v, t, prepareDevelopment)
}

function describe(client) {
  return { ...client.status, workspace: client.root, url: client.url,
    runtime: client.dev ? 'development' : client.product ? 'product' : 'studio' }
}

function reportBlocked(blocked, json) {
  return report('Workbench status', {
    running: null, status: 'unverified', reason: 'loopback-denied',
    candidateUrls: [...blocked].sort(),
    hint: 'A workbench is registered. No server was started. Confirm the project in an available browser. Local plugin development and deployment work independently.',
  }, json)
}

async function compatible(opts, v, onBlocked) {
  const candidates = await findInstances(opts.root, opts.home, v.port, false, onBlocked)
  return candidates.find(x => (x.clientId??'')===(opts.clientId??'') && !x.detached && x.dev === !!opts.dev &&
    !!x.product === !!opts.composition && x.status.readonly === !!opts.readonly &&
    x.scope === (opts.scope || 'auto') && x.layout === (opts.layout || '') && x.fileSystemProvider === (opts.fileSystemProvider || '') && (!opts.dev || x.base === hash(opts.base)))
}

function announce(opts, app, v) {
  const url = app.url
  if (v.json) report('Workbench', { version, root: opts.root, environment: opts.home,
    readonly: !!v.readonly, reused: !!app.live, url, port: Number(new URL(url).port) }, true)
  else console.log((app.live ? 'Studio is already running · ' + opts.root : 'Studio ' + version) +
    (opts.readonly ? ' · Read-only' : ' · Writable') + '\n' + url)
}

// Serialize the initial build and registration across launchers sharing a checkout.
export function withDevelopmentStart(start, stopped) {
  return withLaunchLock('development:' + base, start, stopped)
}

// Check before starting a builder or installing any source watchers.
export async function reuseDevelopment(argv, clientId) {
  const { values: v, positionals: args } = parseOptions(argv)
  if (v.help || v.version || v['dry-run'] || v.port === '0' || v.global || v.local ||
      args.length > 1 || (args.length && v.cwd) || Object.hasOwn(commands, args[0])) return false
  const target = v.cwd || args[0] || '.'
  if (!fs.existsSync(target)) return false
  const root = fs.realpathSync(target)
  const opts = { root, home: v.home ? resolve(v.home) : join(userStudioHome(),'projects',hash(root)),
    dev: true, base, clientId, readonly: v.readonly, layout: v.layout, fileSystemProvider:v.filesystem, scope: v.home ? 'home' : 'auto' }
  const live = await compatible(opts, v)
  if (!live) return false
  announce(opts, { live, url: live.url }, v)
  if (v.open && !live.status.clients) openBrowser(live.url)
  return true
}

async function launch(opts, runtime, v, t, prepareDevelopment) {
  const port = Number(v.port ?? (opts.initialUri || opts.composition ? 0 : 5173))
  check(Number.isInteger(port) && port >= 0 && port <= 65535, 'Invalid port')
  async function start() {
    let previews
    const releaseBuilds = () => {
      for (const source of opts.workspaceSources ?? []) source.disposeBuild?.()
    }
    try {
      if (opts.loadWorkspace) {
        const mod=await import('./workspace.mjs')
        opts.script=mod.script
        opts.workspaceSources=await mod.workspace(opts)
      }
      if (opts.dev && prepareDevelopment && !opts.detached && !opts.readonly)
        previews = await prepareDevelopment(opts, runtime)
      const app = await serve(opts, previews?.runtime ?? runtime, port, !!v.port)
      if (app.server) {
        app.server.once('close', releaseBuilds)
        previews?.watch(app.server)
      } else {
        previews?.close()
        releaseBuilds()
      }
      return app
    } catch (error) {
      previews?.close()
      releaseBuilds()
      throw error
    }
  }
  // A URI handoff is a separate read-only launch. Never resolve its local environment.
  const shared = !opts.detached && !opts.initialUri && !opts.preview && !v.uri &&
    !(opts.desktop && v.global) &&
    (v.port !== '0' || (opts.desktop && process.send))
  const app = shared ? await withLaunchLock(opts.root, async () => {
    const blocked = new Set()
    const live = await compatible(opts, v, url => blocked.add(url))
    if (live) return { url: live.url, live }
    if (blocked.size && !opts.desktop && !opts.dev && !opts.composition &&
        !opts.background && !opts.readonly && !opts.client && !v.open) return { blocked }
    return start()
  }) : await start()
  if (app.blocked) return reportBlocked(app.blocked, v.json)
  if (app.prepareGuide && process.stdin.isTTY && process.stdout.isTTY && !process.env.CI &&
      !v['no-open'] && !v.json && !opts.dev && !opts.desktop && !opts.background &&
      !opts.composition && !opts.initialUri && !opts.detached && !opts.preview && !opts.readonly) {
    const { promptGuide } = await import('./guide-prompt.mjs')
    await promptGuide(app.prepareGuide)
  }
  if (app.server && opts.scope === 'auto' && !v.local && !opts.dev && !opts.readonly &&
      !opts.composition && !opts.detached && !opts.initialUri && !opts.preview && !opts.dryRun) {
    opts.reviewProject = async (project, review) => {
      const {projectHost} = await import('./project-host.mjs')
      review.valid()
      opts.reviewProject = projectHost(opts.root,app.server)
      return opts.reviewProject(project,review)
    }
  }
  announce(opts, app, v)
  if (opts.preview || (opts.composition && !app.live) || opts.initialUri) check(app.server, 'Preview port already in use')
  if (opts.composition && opts.desktop && process.send)process.send({port:Number(new URL(app.url).port)})
  if (app.hasLayout === false) console.warn('Studio · ' + t('No active shell.root view. CLI and services are available.'))
  if (v.open || (!v['no-open'] && (opts.composition || opts.preview))) {
    if(opts.composition && opts.desktop){
      const self = app.live ?? await discover(undefined,opts.home,app.server.address().port)
      check(self,'Studio app unavailable')
      try {
        if (opts.client.openSession) await opts.client.openSession(self)
        else openBrowser(await (await import('../sdk/client.mjs')).launchUrl(self))
      } catch (error) {
        app.server?.close()
        app.server?.closeAllConnections()
        throw error
      }
    }else openBrowser(app.url)
  }
  if (!app.server) return app
  for (const name of ['SIGTERM', 'SIGINT'])
    process.once(name, () => {
      app.closeHosts?.()
      app.server.close(() => {
        if(!opts.composition) process.exit()
      })
      app.server.closeAllConnections()
    })
  return app
}

export function openBrowser(url) {
  const open =
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open'
  spawn(open, [url], { stdio: 'ignore', detached: true })
    .on('error', () => {})
    .unref()
}
