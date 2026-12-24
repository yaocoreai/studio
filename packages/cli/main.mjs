import {filePath,parseResource} from '../contracts/resources.mjs'
import { commands, usage, development, management, queries } from './commands.mjs'
import { discover, withLaunchLock } from '../services/control.mjs'
import { resolveInstance } from '../services/recent-folders.mjs'
import { setTimeout as delay } from 'node:timers/promises'
import { report, reportText } from './output.mjs'
import { serverProviders } from '../services/providers.mjs'
import { toolsFor } from '../services/tools.mjs'
import { parseArgs } from 'node:util'
import { basename, dirname, resolve, join } from 'node:path'
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { check } from '../contracts/index.mjs'
import { environment, directoryExtensions, base, version } from '../services/environment.mjs'
import { managedProjectEnvironment, json, exists, filesystem, userStudioHome } from '../services/files.mjs'
import { serve } from '../server/index.mjs'
export async function main(argv, dev = false, desktop = '') {
  const commandArgs = argv.filter(arg => arg !== '--json')
  const appOptions = commandArgs[0] === 'app' && ['start', 'install'].includes(commandArgs[1])
  const { values: v, positionals: args } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      ...Object.fromEntries(
        [
          'json',
          'security',
          'safe-mode',
          'project',
          'debug',
          'local',
          'global',
          'readonly',
          'no-open',
          'dry-run',
          'yes',
          'all',
          'allow-headless',
        ].map((k) => [k, { type: 'boolean' }]),
      ),
      ...(commandArgs[0] === 'distribution' && commandArgs[1] === 'run' ? { desktop: {type:'boolean'} } : {}),
      ...(appOptions ? { window: { type: 'boolean' }, browser: { type: 'boolean' } } : {}),
      uri:{type:'string'},revision:{type:'string'},stdin:{type:'boolean'},ui:{type:'boolean'},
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
  if (v.help) return reportText(usage(Object.hasOwn(commands, args[0]) ? args[0] : undefined), v.json, true)
  if (v.version) return v.json ? report('Version', {version}, true) : reportText(version, false, true)
  const group = Object.hasOwn(commands, args[0]) ? args[0] : null
  const extension = group === 'extension'
  if (['app','file','distribution','extension'].includes(group) && !args[1])
    return reportText(usage(group), v.json, true)
  check([v.local, v.global, v.home].filter(Boolean).length <= 1, '--local, --global and --home are mutually exclusive')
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
    if(!args.length)return report('Verifier status',{id,active:!!row?.active,changed:!!row?.changed},v.json)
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
  if (!dev && args[0] === 'app') {
    check(
      (args.length === 2 || (args.length === 3 && args[1] === 'start' && !v.cwd && args[2].startsWith('studio://'))) &&
        ['install', 'start', 'uninstall', 'status'].includes(args[1]) &&
        !(v.window && v.browser) &&
        Object.keys(v).every((k) => ['cwd', 'window', 'browser', 'json'].includes(k)),
      usage('app'),
    )
    const { appCommand } = await import('./mac-app.mjs')
    return appCommand(args[1], v.cwd || args[2], main, v.window ? 'window' : 'browser', v.json)
  }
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
  const opening = cmd === 'launch' && !dev && !v.cwd && !desktop
  const worker = desktop==='worker' || desktop==='empty-worker'
  const empty = desktop==='empty-worker' || (desktop && !worker && !v.cwd && !args.length) || !!initialUri&&!v.cwd || opening && !args.length && !v.local && !v.home
  const raw = positionalUri ? initialUri?undefined:filePath(positionalUri) : args[0]
  const target = empty ? '' : fs.realpathSync(resolve(v.cwd || (cmd === 'launch' && raw) || '.'))
  const singleFile = cmd === 'launch' && target && fs.statSync(target).isFile() ? basename(target) : undefined
  const detached = !!singleFile || empty
  check(!detached || !v.local,'Directory required for --local')
  const root = singleFile ? dirname(target) : target
  check(empty || fs.statSync(root).isDirectory(), 'Folder must be a directory')
  if (extension && args[0] === 'run') {
    const [, id, command, ...params] = args
    const owner = Object.values(json(join(base, 'dist/catalog.json'), {})).find(m => m.id === id)
    check(owner?.server?.commands?.includes(command) && !Object.keys(v).some(k => !['cwd','json'].includes(k)), usage('extension'))
    const installed = environment({home:userStudioHome()})
    check(installed.inspect(row => row.id === id)[0]?.active, 'Extension unavailable')
    return (await import('./provider.mjs')).runProviderCommand(owner, command, root, params, v.json)
  }
  const local = join(root, '.studio')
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
  if (
    process.platform === 'darwin' &&
    !dev &&
    cmd === 'launch' &&
    desktop &&
    !worker &&
    (positionalUri || Object.keys(v).every((key) => ['cwd','json'].includes(key)))
  ) {
    const { routeDesktop } = await import('./mac-app.mjs')
    const routed = await routeDesktop(root, home, desktop, positionalUri || (singleFile ? target : undefined))
    if (routed) return report('App started', routed, v.json)
  }
  if (cmd === 'open' || cmd === 'status') {
    check(!v.port || (/^\d+$/.test(v.port) && +v.port > 0 && +v.port <= 65535), 'Invalid port')
    check(
      cmd === 'open' ? args.length > 0 && args.length <= 64 : !args.length,
      'studio open PATH... | studio status',
    )
    const lookup = () => discover(v.port && !v.cwd ? undefined : root, v.home || v.local || v.global ? home : undefined, v.port)
    let client = await lookup()
    if (!client && cmd === 'open') {
      const flags = ['global', 'local', 'readonly'].filter((k) => v[k]).map((k) => '--' + k)
      if (v.home) flags.push('--home', home)
      if (v.port) flags.push('-p', v.port)
      const child = spawn(
        process.execPath,
        [join(base, 'packages/cli/index.mjs'), '-w', root, ...flags],
        { stdio: 'ignore', detached: true },
      )
      child.unref()
      for (let i = 0; i < 60 && !client; i++) {
        await delay(150)
        client = await lookup()
      }
    } else if (client && cmd === 'open' && !client.status.clients) openBrowser(client.url)
    if (cmd === 'open' && client && !client.status.clients) {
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
        ? client.status
        : !client.status.clients
          ? { status: 'no-client' }
          : await client.open(paths)
    if (result.results)
      result.results = result.results.map((status, i) => ({
        path: paths[i],
        status,
      }))
    if (cmd === 'open' && result.status !== 'ok') process.exitCode = 1
    return report(cmd === 'status' ? 'Workbench status' : 'Open resources', result, v.json)
  }
  const opts = {
    desktop: worker,
    detached, singleFile, initialUri,
    terminal:
      !detached &&
      process.platform === 'darwin' &&
      cmd === 'launch' &&
      !dev &&
      !desktop &&
      !v['dry-run'] &&
      !v.home &&
      !v.local &&
      !v.global &&
      !v.layout,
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
  if (opts.desktop || opts.terminal) {
    opts.manageFolders = (context, request) =>
      import('./mac-app.mjs').then((m) => m.manageFolders(context, request))
  }
  const env = environment(dev && detached ? { ...opts, dev: false } : opts)
  const runtime =
    inherit && home !== globalHome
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
        filesystem({ ...opts, filters: providers.filters }).save(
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
  if (scoped || (extension && args[0] === 'deploy')) {
    check(
      args.length === 2 && (v.local || v.global) && !dev,
      'Specify a plugin and --local or --global',
    )
    check(!v.readonly, 'Read-only mode')
    const { localPlugin } = await import('./plugin-development.mjs')
    const preview = await localPlugin(args[0], args[1], {
      opts,
      env,
      dry,
      yes: v.yes,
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
    check(Object.keys(v).every(k=>['stdin','revision','cwd','port','global','local','home','json'].includes(k)),'Unexpected option')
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
    const result = await env.manage(collection ? 'toolkit' : 'plugin', action, id, {...v, locale:'en'})
    if (action === 'update' && Array.isArray(result) && result.some(row => row.error)) process.exitCode = 1
    return log(result)
  }
  check(cmd === 'launch', 'Unknown command')
  return launch(opts, runtime, v, t)
}

async function launch(opts, runtime, v, t) {
  const port = Number(v.port ?? (opts.initialUri || opts.composition ? 0 : 5173))
  check(Number.isInteger(port) && port >= 0 && port <= 65535, 'Invalid port')
  async function start() {
    return serve(opts, runtime, port, !!v.port)
  }
  const shared = (opts.desktop || opts.terminal) && !opts.detached && !opts.initialUri &&
    !opts.preview && !v.global && !v.local && !v.home && (!v.port || (opts.desktop && process.send))
  const app = shared ? await withLaunchLock(opts.root, async () => {
    const live = await resolveInstance(opts.root, undefined, opts.composition ? opts.home : undefined, !!opts.readonly)
    return live ? { url: live.url, live } : start()
  }) : await start()
  if (v.json) report('Workbench', {version, root:opts.root, environment:opts.home, readonly:!!v.readonly, url:app.url, port:Number(new URL(app.url).port)}, true)
  else console.log('Studio ' + version + ' ' + t(v.readonly ? '· Read-only' : '· Writable') + '\n' + app.url)
  if (opts.preview || (opts.composition && !app.live) || opts.initialUri) check(app.server, 'Preview port already in use')
  if (opts.composition && opts.desktop && process.send)process.send({port:Number(new URL(app.url).port)})
  if (app.hasLayout === false) console.warn('Studio · ' + t('No active shell.root view. CLI and services are available.'))
  if (!v['no-open']) {
    const connected =
      opts.terminal &&
      (await import('../services/control.mjs'))
        .desktopInstances()
        .then((instances) => instances.some((instance) => instance.status.appTabs?.length))
        .catch(() => false)
    if(opts.composition && opts.desktop){
      const self = app.live ?? await discover(undefined,opts.home,app.server.address().port)
      check(self,'Studio app unavailable')
      const {ticket}=await self.grant('browser')
      openBrowser(self.url+'/?studioApp=1#launch='+ticket)
    }else if (!connected) openBrowser(app.url)
  }
  if (!app.server) return app
  for (const name of ['SIGTERM', 'SIGINT'])
    process.once(name, () => {
      app.server.close(() => {
        if(!opts.composition) process.exit()
      })
      app.server.closeAllConnections()
    })
  return app
}

function openBrowser(url) {
  const open =
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open'
  spawn(open, [url], { stdio: 'ignore', detached: true })
    .on('error', () => {})
    .unref()
}
