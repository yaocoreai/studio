import { packaged } from '../services/package-source.mjs'
import {searchResources} from '../services/resource-search.mjs'
import {mounts} from '../services/resource-mounts.mjs'
import {mountProvider} from '../services/mount-worker.mjs'
import { publishers, declarationGroup } from '../contracts/registry.mjs'
import { developmentTrust } from '../services/development-trust.mjs'
import {authenticate,describeVerifier} from '../services/verification.mjs'
import { installReview } from '../services/install-review.mjs'
import { digest } from '../services/extension-store.mjs'
import { projectBinary, projectText, projectList, verifyProjectEntry, exportTexts } from '../services/project-list.mjs'
import { granted, validateViewGrants } from '../contracts/view-grants.mjs'
import { contractCatalog, definition, resolveAll } from '../contracts/registry.mjs'
import {fileOpener,resolveResource} from '../contracts/resources.mjs'
import {validateFont} from '../contracts/appearance.mjs'
import {resourceBridge} from '../services/resource-bridge.mjs'
import { mappingKeys, mappingToken, mappingTuples, acceptsMapping } from '../contracts/mappings.mjs'
import { descriptor, grantedHostServices } from '../contracts/descriptors.mjs'
import { subscriptions } from '../services/subscriptions.mjs'
import { publicAPI } from '../services/public-api.mjs'
import {
  installationNamespace,
  pluginStorageRequest,
  storageLocations,
} from '../services/plugin-storage.mjs'
import { publicSettings } from '../services/plugin-settings.mjs'
import { controlChannel, registerControl } from '../services/control.mjs'
import { languageSettings, saveLanguage, validLanguage } from '../services/language.mjs'
import { proactiveCatalog, guidePaths } from '../cli/extension-query.mjs'
import { connectDiscovery, discoveryState, guideRevision } from '../services/skill-guide.mjs'
import { identifyProject } from '../services/project-types.mjs'
import { createRouter, selectExport } from './router.mjs'
import {resourceRouter} from '../services/resource-router.mjs'
import { hostSignature } from '../services/host-profile.mjs'
import { serverProviders } from '../services/providers.mjs'
import { installedFormat, viewAssets } from '../contracts/project.mjs'
import { archiveOperation, directoryArchive, projectTransfer } from '../services/projects.mjs'
import { lifecycle } from '../extension-host/lifecycle.mjs'
import { extensionServices } from '../services/extensions.mjs'
import { validateSetting } from '../contracts/configuration.mjs'
import { contributions } from '../contracts/contributions.mjs'
import { transport } from '../services/streams.mjs'
import { createServer } from 'node:http'
import fs from 'node:fs'
import { join, basename, dirname, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { check, idPattern } from '../contracts/index.mjs'
import { pool } from '../extension-host/index.mjs'
import { toolsFor } from '../services/tools.mjs'
import { base, version } from '../services/environment.mjs'
import { atomic, json, exists, hash, userStudioHome } from '../services/files.mjs'
export async function serve(opts, env, port, fixed) {
  const { root, home, readonly, dev } = opts
  const sources=(opts.workspaceSources??[]).flatMap(p=>p.row?[p.row]:[])
  if(opts.client?.view){
    const row=opts.client.view
    check(!sources.some(p=>p.id===row.id),'Client view conflict')
    sources.push(row)
  }
  if(sources.length){
    const original=env
    const reserved=original.productCatalog()
    for(const row of sources)check(!Object.hasOwn(reserved,row.id),'Reserved plugin ID '+row.id)
    env={...original,inspect(predicate=()=>true){
      const installed=original.inspect(predicate).filter(r=>!sources.some(s=>s.id===r.id))
      return [...installed,...sources.filter(predicate)]
    }}
  }
  // A discovered project cannot supply its own trusted copy of the bundled host or UI.
  const useBundled = dev || opts.inherited
  const title = (opts.product?.name || 'Studio').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  const icon = opts.product?.icon ? '/product.icns' : exists(join(base,'dist/product-logo.svg')) ? '/product-logo.svg' : 'data:,'
  const serverCatalog=opts.serverCatalog??env.productCatalog()
  const bundledCatalog = !opts.serverCatalog && Object.keys(serverCatalog).length > 0
  const replacements = new Set(sources.filter(r=>r.meta?.runtime==='server').map(r=>r.meta.server.namespace).filter(Boolean))
  const dormant = new Set(replacements.size ? env.inspect().filter(r=>r.source==='builtin' && !r.active &&
    replacements.has(serverCatalog[r.id]?.server?.namespace)).map(r=>r.id) : [])
  const providers = await serverProviders(serverCatalog, opts, dormant)
  const {files,service:localProvider} = resourceRouter(providers,{ ...opts, projectBoundaries: () => plugins.flatMap(p => p.active ?
    (p.contributions || []).filter(row => row.slot === 'project.types' && row.disallowNested).flatMap(row => row.match.extensions) : []), filters: providers.filters, fileRules: () => config.fileRules }),
    hosts = pool(),
    token = randomUUID(),
    nonce = randomUUID()
  const user = join(home, 'config.json'),
    session = join(home, 'cache', hash(opts.singleFile ? resolve(root, opts.singleFile) : root), opts.clientId ? hash(opts.clientId+'|'+(opts.client?.profile??'main'))+'.json':'state.json')
  const storage = storageLocations()
  const instance = hash(
    JSON.stringify([
      root,
      home,
      !!opts.detached,
      opts.singleFile,
      !!readonly,
      version,
      dev,
      opts.layout,opts.clientId,
      opts.fileSystemProvider,
      !!opts.inherited,
      !!opts.preview,
      !!opts.desktop,
      env.globalLock,
      storage,
    ]),
  )
  const stamp = (file = 'app.js') => fs.statSync(join(base, 'dist', file)).mtimeMs
  const devSession = dev || opts.preview ? randomUUID() : undefined
  let mounted
  let temporaryLanguage
  let config = json(user, {}),
    state = json(session, {}),
    plugins = [],
    rows = [],
    revision = '',
    build = stamp()
  const extensions=()=>Array.from(providers.modules.values()).filter(p=>p.active&&p.host)
  let listeningHost
  const router=createRouter([root,home])
  const bindHost=p=>{
    const active=()=>p.active&&listeningHost
    return p.host.bind?.({
      get files(){check(active()&&p.owner.permissions.includes('read'),'PERMISSION_DENIED');return files},
      origin(id){check(active(),'Inactive provider');return router.allocate(p,id,listeningHost.address().port)},
      ancestors:()=>['http://127.0.0.1:'+listeningHost.address().port,...plugins.filter(x=>x.active&&x.viewBundle).map(x=>viewOrigin(x.id)).filter(Boolean)],
      contract(contract,version=1){
        const id={contract,version}
        check(active()&&p.owner.consumes?.some(d=>d.contract===contract&&d.version===version),'PERMISSION_DENIED')
        try{resolveAll(plugins,id,contractBindings)}
        catch(error){if(['CONTRACT_NOT_FOUND','SERVICE_NOT_FOUND'].includes(error.message))return;throw error}
        return payload=>capabilities.call(p.owner,{id,payload},services)
      },
      provide(name, binding = name, version = 1) {
        check(active(), 'Inactive provider')
        const resolve = () => selectExport(extensions(), contractBindings(), name, binding, version)
        const entry = resolve()
        if (!entry) return
        return (...args) => {
          check(active() && entry.active && resolve() === entry, 'Inactive provider')
          return entry.host.exports[name](...args)
        }
      }
    })
  }
  const closeHosts=()=>{listeningHost=undefined;for(const p of extensions()){router.revoke(p);p.host.close?.()}}
  const routeHost=router.dispatch
  const runHost=async(p,action,target)=>{
    check(p?.active&&typeof p.host?.manage==='function'&&(!readonly||action==='list'),'PROVIDER_UNAVAILABLE')
    const value=await p.host.manage(action,target)
    check(p.active,'PROVIDER_UNAVAILABLE')
    return value
  }
  const activated = lifecycle(hosts)
  const installations = new WeakMap()
  const viewGrants = opts.composition ? opts.viewGrants ?? {} :
    validateViewGrants(json(join(base,'presets/view-grants.json'),{}),new Set(Object.keys(json(join(base,'dist/catalog.json'),{}))))
  function bindInstallation(plugin, row, directory, product) {
    installations.set(plugin, {row, directory})
    if(row&&row===opts.client?.view)plugin.viewGrants=['commands.send','commands.receive']
    if (plugin.runtime === 'server') {
      if (!plugin.active || readonly || opts.detached || opts.dryRun || process.platform === 'win32') return
      if (providers.worker(row)) providers.bind(plugin)
      else {
        const approved = row?.preview && opts.workerGrants?.get(plugin.id)
        check(row && (product || approved) && (!row.preview || approved), 'Server grant required')
        const actual = digest(directory)
        check(actual === row.hash &&
          (!approved || approved === actual), 'Server package changed')
        providers.bindWorker(plugin, {...row, path:directory, hash:actual})
      }
      return
    }
    if(product){
      providers.bind(plugin)
      if (plugin.viewBundle && Object.hasOwn(viewGrants,plugin.id)) plugin.viewGrants = viewGrants[plugin.id]
    }
  }
  function currentInstallation(plugin, message='Plugin unavailable') {
    const binding=installations.get(plugin)
    check(binding && plugin.active && plugins.includes(plugin),message)
    const current=env.inspect(r=>r.type==='plugin' && r.id===plugin.id).find(r=>r.type==='plugin' && r.id===plugin.id)
    check(current?.active && binding.row && current.source===binding.row.source &&
      installedGeneration(current)===installedGeneration(binding.row),message)
    return current
  }
  const events = subscriptions()
  const sessions = new Map()
  const development = developmentTrust(root)
  const review = installReview()
  const reviewer = () => plugins.find(p => granted(p,'install.approve') &&
    p.runtime !== 'server' && p.services?.includes('installReview') && p.contributions.some(r=>r.slot==='shell.root' && r.render))
  function reviewBinding(site) {
    check(!readonly && !opts.preview && !opts.dryRun && !opts.detached &&
      site && site === reviewer(), 'PERMISSION_DENIED')
    currentInstallation(site)
    return sessions.get(site.id)
  }
  const installedGeneration = (row) =>
    hash(
      JSON.stringify([
        row.hash,
        row.path,
        row.installationHome,
        row.packageName,
        row.source, row.repository, row.registry,
        row.localBuild,
        row.installationHome ? undefined : row.global,
        row.permissions,
      ]),
    )
  const canConnect = !opts.detached && !readonly && !opts.preview && !opts.dryRun
  const dismissed = canConnect && join(userStudioHome(), 'app', 'guide-dismissals', hash(root))
  let terminalReview = false
  // Local closure only. It never crosses the control channel or the extension boundary.
  function prepareGuide() {
    if (!dismissed || exists(dismissed)) return
    const state = discoveryState(files, root)
    if (!state.valid || state.actual) return
    const { text, token } = connectDiscovery(files, root, { preview: true })
    terminalReview = true
    return {
      text,
      ...(opts.scope==='auto' && {develop(){
        this.apply()
        development.set('folder','develop')
      }}),
      close() { terminalReview = false },
      apply() {
        check(!exists(dismissed), 'Guide dismissed')
        connectDiscovery(files, root, { token })
      },
      dismiss() { atomic(dismissed, true) },
    }
  }
  function reconcileDiscovery() {
    if (!canConnect) return
    try {
      const selected = new Set()
      const revision = guideRevision(files, selected)
      if (revision) connectDiscovery(files, root, {
        connect: false, revision,
        catalog: selected.size ? proactiveCatalog(rows.filter(row => selected.has(row.id)), preferences().language) : [],
      })
    } catch {
      console.warn('Studio · AGENTS.md discovery instructions could not be refreshed.')
    }
  }
  function refresh() {
    // An in-place installation can replace the shell and catalog separately.
    // Only publish a revision after every plugin and provider has been prepared.
    const nextBuild = stamp()
    const catalogStamp = bundledCatalog || dev ? stamp('catalog.json') : ''
    const next = hash(
      JSON.stringify(env.load()) + ':' + catalogStamp + (dev ? ':' + stamp('style.css') : ''),
    )
    if (revision === next && build === nextBuild) return
    const updating = !!revision
    const previous = plugins
    const catalog = env.productCatalog()
    if(!opts.serverCatalog)check(hostSignature(serverCatalog)===hostSignature(catalog),'Host profile changed. Restart Studio.')
    check(!bundledCatalog || Object.keys(catalog).length, 'Bundled catalog unavailable')
    const nextRows = env.inspect()
    const nextPlugins = []
    // Resolve installation provenance once. Every view uses the same public manifest below.
    const installed = []
    for (const [id, meta] of Object.entries(catalog)) {
      const row=nextRows.find(r=>r.type==='plugin' && r.id===id)
      if(row && row.source!=='builtin')continue
      const active=!!row?.active
      installed.push({row,product:true,meta,active,installed:row?!row.removed:active,
        directory:join(base,'dist/plugins',id),
        generation:String(dev ? stamp('plugins/'+id+'/'+(meta.viewBundle || 'package.json')) : useBundled ? nextBuild : row?.hash || nextBuild)})
    }
    for(const row of nextRows){
      if(row.type!=='plugin'||!packaged(row)||!row.meta||row.removed)continue
      installed.push({row,meta:row.meta,product:env.isProduct?.(row)===true,
        active:row.active,installed:true,directory:row.path,generation:installedGeneration(row)})
    }
    const slotProviders=installed.filter(p=>p.active&&p.meta.viewDefaults)
      .map(p=>p.meta).sort((a,b)=>a.id.localeCompare(b.id))
    for (const {row,meta:m,product,active,installed:present,directory,generation} of installed) {
      const r=row??{}
      const permissions=product?m.permissions:r.permissions
      nextPlugins.push({
        id: r.id ?? m.id,
        title: m.title || m.id,
        description: m.description,
        pending: r.pending,
        global: r.global,
        packageName: r.packageName,
        version: m.version,
        generation, installed:present,
        active,
        source: r.source,
        trustedCatalog: product && (!opts.composition || !!opts.viewGrants),
        requires: m.requires,
        permissions,
        view: m.view ? fs.readFileSync(join(directory, m.view), 'utf8') : null,
        script: m.viewScript ? fs.readFileSync(join(directory, m.viewScript), 'utf8') : null,
        contributes: {
          keybindings: m.contributes?.keybindings,
          authorizations: m.contributes?.authorizations,
        },
        commands: m.commands || [],
        contributions: contributions(m, slotProviders),
        apiVersion: m.apiVersion,
        exposes: m.exposes,
        consumesSettings: m.consumesSettings,
        declarationGroup: declarationGroup(m),
        contracts: active && (product || !catalog[m.id]) ? m.contracts ?? [] : [],
        provides: m.provides || [],
        consumes: m.consumes || [],
        lifecycle: m.lifecycle || {},
        viewBundle: m.viewBundle,
        viewStyles:m.viewStyles===true,
        portable: installedFormat(m,product && Object.hasOwn(serverCatalog,m.id)),
        server: m.runtime === 'server' ? m.server : product ? serverCatalog[m.id]?.server : undefined,
        viewDefaults:m.viewDefaults,
        assetNames: viewAssets(m),
        services: grantedHostServices(m, permissions),

        ext: m.ext,
        host: m.host,
        runtime:m.runtime,
        externalOpen:m.externalOpen,
      })
      bindInstallation(nextPlugins.at(-1),row,directory,product)
    }
    check(stamp() === nextBuild && (!(bundledCatalog || dev) || stamp('catalog.json') === catalogStamp),
      'Studio installation changed during refresh')
    const bound=new Map(extensions().map(p=>[p,p.generation]))
    if (build !== nextBuild) {for(const p of bound.keys())router.revoke(p);providers.refresh([]);bound.clear()}
    publishers(nextPlugins)
    providers.refresh(nextPlugins)
    for(const [p,generation] of bound)if(!p.active||generation!==p.generation)router.revoke(p)
    rows = nextRows
    plugins = nextPlugins
    mounted?.reconcile()
    if(listeningHost)for(const p of extensions()){
      if(bound.has(p)&&bound.get(p)===p.generation)continue
      Promise.resolve().then(()=>bindHost(p)).catch(error=>{router.revoke(p);p.host.close?.();console.error(error)})
    }
    build = nextBuild
    revision = next
    if (updating) reconcileDiscovery()
    for (const [id, session] of sessions) {
      if (plugins.some((p) => p.active && p.id === id && p.generation === session.generation))
        continue
      review.revoke(session)
      sessions.delete(id)
      for (const response of session.transfers) response.destroy()
    }
    for (const p of plugins) {
      if (p.active && p.viewBundle && !sessions.has(p.id))
        sessions.set(p.id, {
          generation: p.generation,
          domain:randomUUID().replaceAll("-",""),
          secret: randomUUID(),
          transfers: new Set(),
        })
    }
    for (const old of previous) {
      if (
        !old.active ||
        plugins.some(
          (p) =>
            p.active &&
            p.id === old.id &&
            p.generation === old.generation &&
            p.version === old.version,
        )
      )
        continue
      void activated.deactivate(old).catch(() => console.warn('Plugin shutdown failed', old.id))
    }
  }
  refresh()
  const initialOwner=opts.initialUri?resolveResource(plugins,opts.initialUri,undefined,opts.protocols).owner:null
  const receiver=initialOwner?.contributions.find(c=>c.acceptsUri)
  check(!opts.initialUri || receiver,'VIEW_REQUIRED')
  function preferences() {
    return {
      ...config,
      ...languageSettings(temporaryLanguage, plugins.flatMap(plugin => plugin.active
        ? plugin.contributions.filter(row => row.slot === 'ui.languages').map(row => row.id)
        : [])),
      ...(opts.layout ? { layout: opts.layout } : {}),
      ...(receiver?(receiver.slot==='shell.root'?{layout:initialOwner.id + ':' + receiver.id}:{startPage:receiver.id}):{}),
    }
  }
  function discoveryStamp() {
    if (opts.detached) return ''
    try { return files.stamp('AGENTS.md') } catch { return '' }
  }
  function snapshot() {
    refresh()
    const discovery = discoveryState(files, opts.detached ? null : root)
    const membership = new Map()
    const { toolkits, globalEntries, projectOverlay } = env.load()
    const scope = projectOverlay !== undefined ? (projectOverlay ? 'local' : 'global') :
      home === userStudioHome() ? 'global' : home === join(root, '.studio') ? 'local' : 'custom'
    // The global flag routes mutations to the fallback environment. Keep display scope separate.
    function installation(type, id, row) {
      const installationScope = row?.global ? 'global' : scope
      const fallback = installationScope === 'local' && globalEntries?.[type + ':' + id]
      return {
        installationScope,
        distribution:
          !row || row.source === 'builtin' || env.isProduct?.(row)
            ? 'official'
            : row.localBuild || row.preview
              ? 'local'
              : 'community',
        shadowedGlobalVersion: fallback && !fallback.removed ? fallback.version : undefined,
      }
    }
    for (const kit of Object.values(toolkits || {})) {
      for (const member of kit.members) {
        const key = member.type + ':' + member.id
        const ids = membership.get(key) || []
        ids.push(kit.id)
        membership.set(key, ids)
      }
    }
    return {
      name:opts.singleFile || opts.product?.name || basename(root),
      root,
      ...(opts.singleFile ? {initialResource:files.list()[0]} : {}),
      home,
      readonly,
      version,
      debug: opts.debug,
      devSession,
      styles: dev ? stamp('style.css') : undefined,
      catalog: plugins.map(descriptor),
      contractCatalog: contractCatalog(plugins, contractBindings),
      plugins: plugins.map((p) => {
        const row = rows.find((r) => r.type === 'plugin' && r.id === p.id)
        return {
          ...p,
          ...installation('plugin', p.id, row),
          hasGuide: !!row?.meta?.skill,
          guidePaths: row?.active && row.meta?.skill ? guidePaths(row.meta) : undefined,
          tools: toolsFor(row?.meta),
          toolkits: membership.get('plugin:' + p.id),
          origin: p.viewBundle ? viewOrigin(p.id) : undefined,
        }
      }),
      changed: rows.filter((r) => r.changed && !r.removed).map((r) => r.id),
      discoveryStamp: discoveryStamp(),
      discoveryConnected: !!discovery.actual,
      askDiscovery: !!(!terminalReview && dismissed && discovery.valid && !discovery.actual && !exists(dismissed)),
      canConnect: canConnect && discovery.valid,
      state,
      config: preferences(),
      revision,
      build,
    }
  }
  const archiveFiles = () =>
    plugins.filter((p) => p.active && p.services?.includes('pack')).flatMap((p) => p.portable?.includeHidden || [])
  function sourceFor(plugin) {
    check(plugin.host,'No host entry')
    return join(installations.get(plugin).directory,plugin.host)
  }
  async function invoke(plugin, request, scope={}) {
    currentInstallation(plugin)
    const worker = plugin.runtime === 'server' ? providers.modules.get(plugin.id) : undefined
    if (plugin.runtime === 'server') check(!readonly && worker?.active && worker.owner === plugin &&
      worker.consent?.allowed(), 'WORKER_AUTHORIZATION_REQUIRED')
    const code = worker ? undefined : fs.readFileSync(sourceFor(plugin), 'utf8')
    const generation = revision
    let verifiedProject
    const call=async args=>{
      check(!scope.nested && generation===revision && plugins.includes(plugin),'PROVIDER_INACTIVE')
      if (worker) currentInstallation(plugin, 'PROVIDER_INACTIVE')
      if (args.id?.projectBinary === true) {
        check(worker && verifiedProject && request.kind==='service-call' &&
          ['cli','mcp'].includes(request.resourceChannel) && scope.resourceOperation===request.command &&
          scope.effect===(request.command==='stat'?'read':request.command), 'PERMISSION_DENIED')
        verifiedProject()
        return projectBinary({plugin, projectAt, files, readonly, hasDraft:hasFileDraft,
          operation:scope.effect, uri:request.payload.uri, payload:request.payload,
          base:args.payload.base, save:args.payload.save})
      }
      if (args.id?.projectText === true) {
        check(request.kind === 'service-call' && ['cli','mcp'].includes(request.resourceChannel) &&
          scope.resourceOperation === request.command && scope.effect === request.command, 'PERMISSION_DENIED')
        return projectText({ plugin, projectAt, files, readonly, hasDraft: hasFileDraft,
          operation: scope.resourceOperation, uri: request.payload.uri, payload: request.payload, create: args.payload.create === true, base: args.payload.base })
      }
      if (args.id?.projectVerify === true) {
        check(!readonly && request.resourceChannel && scope.resourceOperation && request.kind === 'service-call',
          'PERMISSION_DENIED')
        const { base, name, revision, text } = args.payload
        const verify = () => verifyProjectEntry({plugin, uri:request.payload.uri, base, name, revision, projectAt, files})
        verify()
        if (text !== undefined) {
          check(typeof text === 'string' && text.length <= 524288, 'INVALID_INPUT')
          const uri = request.payload.uri
          const read = files.filter('file.afterRead', uri, {text, editableText:false})
          check(!read.protectedFields && read.text === text &&
            files.filter('file.afterRead',uri,read,{snapshotPreview:true}).text === text, 'PROTECTED_RESOURCE')
        }
        verifiedProject = verify
        return text === undefined ? true : hash(text)
      }
      if(args.id?.projectList === true){
        check(scope.resourceOperation === 'list' && request.kind === 'service-call' &&
          !scope.nested, 'PERMISSION_DENIED')
        return projectList({plugin,uri:request.payload?.uri,base:args.payload?.base,
          folder:args.payload?.folder,projectAt,files})
      }
      if(args.id?.localResource){
        const path=args.payload?.path
        check(worker && plugin.services?.includes('resource') && plugin.permissions?.includes('read'),
          'PERMISSION_DENIED')
        if(['savedBytes','verifySaved'].includes(args.id.localResource)){
          check(scope.effect==='write' && plugin.permissions.includes('write') && !readonly,'PERMISSION_DENIED')
          const options = { signal: args.signal, onProgress: args.onProgress }
          return args.id.localResource==='savedBytes' ? files.savedBytes(args.payload.paths,options) : files.verifySaved(args.payload.entries,options)
        }
        if(args.id.localResource==='checkWrites'){
          check(scope.effect==='write' && plugin.permissions.includes('write') && !readonly,'PERMISSION_DENIED')
          return files.checkWrites(args.payload.paths)
        }
        if(args.id.localResource==='previewFile') return files.previewFile(path)
        if(args.id.localResource==='previewText') return files.previewText(path,args.payload.text)
        if(args.id.localResource==='exportTexts'){
          check(plugin.services.includes('download') && !readonly, 'PERMISSION_DENIED')
          return exportTexts(files,path)
        }
        check(typeof path==='string' && path && ['read','list'].includes(args.id.localResource),'PERMISSION_DENIED')
        if(args.id.localResource==='read'){
          const result=files.read(path)
          check(typeof result.text==='string' && result.editableText,'READ_ONLY')
          return {text:result.text,revision:result.revision}
        }
        return files.list(path).filter(item=>!item.blocked && !item.guarded).map(({name,dir})=>({name,dir}))
      }
      verifiedProject?.()
      if (args.id?.contract && definition(plugins,args.id).selection !== 'single') {
        const targets = resolveAll(plugins,args.id,contractBindings).rows
        check(targets.every(r => r.owner !== plugin && r.row.effect === 'pure'), 'PERMISSION_DENIED')
        const result = await capabilities.call(plugin,args,services,true)
        check(generation === revision && plugins.includes(plugin), 'PROVIDER_INACTIVE')
        return result
      }
      const target=capabilities.resolve(plugin,args)
      check(target.owner!==plugin && ((target.row.runtime??'host')==='host' || (target.row.runtime==='server' && providers.modules.has(target.owner.id))) && target.row.input && target.row.output,'UNSUPPORTED')
      check(!['write','interactive'].includes(target.row.effect)||scope.effect==='write','PERMISSION_DENIED')
      const result=target.row.runtime==='server'
        ? await capabilities.call(plugin,args,services,worker ? "worker" : true,verifiedProject && request.resourceChannel)
        : await services.call(plugin,args.id,args.payload,true)
      check(generation===revision && plugins.includes(plugin),'PROVIDER_INACTIVE')
      return result
    }
    if (!worker) await activated.activate(plugin, code,call)
    check(generation === revision && plugins.includes(plugin), 'Plugin changed')
    const result = worker ? await worker.request(request, call, scope.signal) : await hosts.run(plugin.id, code, request, true,call,plugin.lifecycle?.deactivate,scope.signal)
    refresh()
    check(generation === revision, 'Plugin changed')
    return result
  }
  const mappingFile = join(home, 'storage', 'projects.json')
  let projectChoices = json(mappingFile, {})
  const identify = (item) =>
    identifyProject(
      plugins,
      files,
      item,
      item.dir ? projectChoices[resolve(root,item.path)] : undefined,
    )
  if(opts.fileSystemProvider){
    const provider=providers.modules.get(opts.fileSystemProvider)
    check(provider?.active&&provider.scheme==='file','FILESYSTEM_UNAVAILABLE')
  }
  const projectAt = (path) => {
    const item = files.list(dirname(path) === '.' ? '' : dirname(path)).find((i) => i.path === path)
    check(item?.dir && !item.blocked && !item.guarded, 'Access denied')
    return identify(item)
  }
  const contractBindings = () => ({ ...opts.contracts, ...config.contractBindings })
  const services = extensionServices(() => plugins, invoke, contractBindings)
  // Ephemeral editor claims, scoped to one browser tab and server instance.
  const dirtyTabs = new Map()
  function editorState() {
    const merged = { ...state }
    for (const [tab, record] of dirtyTabs) {
      if (record.until < Date.now()) {
        dirtyTabs.delete(tab)
        continue
      }
      for (const key of record.keys) merged[key] = true
    }
    return merged
  }
  const capabilities = publicAPI({
    changed: () => events.notify({}),
    eventStamp: events.stamp,
    modules: providers.modules,
    bindings: contractBindings,
    identify,
    projectAt,
    snapshot: () => {
      refresh()
      return {
        plugins,
        state: editorState(),
        config: preferences(),
        name: basename(root),
      }
    },
    readonly,
    files,
    isProject: (item) => identify(item).project === true,
    setting: (owner, key) =>
      publicSettings(
        join(home, 'storage', 'public-settings.json'),
        readonly,
        plugins,
        owner,
        { owner: owner.id, key, action: 'read' },
      ).value,
    invoke(owner, caller, row, payload) {
      const instance = providers.modules.get(owner.id)
      check(instance?.active, 'PROVIDER_INACTIVE')
      check(instance?.invoke && !opts.preview && !opts.dryRun, 'UNAVAILABLE')
      const installation = currentInstallation(caller,'PERMISSION_DENIED')
      return instance.invoke(row.command, payload, {
        id: caller.id,
        generation: caller.generation,
        source: installation.source==='builtin' || env.isProduct?.(installation)
          ? 'Official'
          : installation.installationHome === userStudioHome()
            ? 'Global'
            : installation.installationHome === join(root, '.studio')
              ? 'Project'
              : 'Custom',
        namespace: installationNamespace(home, caller, opts.composition ? {...installation,path:undefined} : installation ?? {}),
        permissions: caller.permissions ?? [],
        // Private providers verify the caller's actual granted endpoints, never
        // unresolved names or another implementation's permissions.
        consumes: (caller.consumes ?? []).flatMap(dep => {
          if (typeof dep === 'string') return [dep]
          try {
            return resolveAll(plugins, dep, contractBindings).rows
              .filter(r => r.owner === owner).map(r => owner.id + '.' + r.row.id)
          } catch { return [] }
        }),
        authorizations: caller.contributes?.authorizations ?? [],
      })
    },
    verify(...targets) {
      for(const p of new Set(targets)) currentInstallation(p,'PROVIDER_INACTIVE')
    },
  })
  async function api(op, a) {
    const value = await perform(op, a)
    if (op === 'state' || op === 'config') events.notify({ state: op === 'state' })
    return value
  }
  async function perform(op, a) {
    refresh()
    check(op!=='activate' && op!=='service','Service not authorized')
    if (op === 'reference') return json(join(base, 'dist/reference.json'))
    if (op === 'services') return services.list()
    if (op === 'authorizeAction') {
      const caller = plugins.find((p) => p.active && sessions.has(p.id) && viewOrigin(p.id) === a.origin)
      const { owner, row } = capabilities.resolve(caller, {
        ...a,
        kind: 'action',
      })
      check(row.runtime === 'view' && sessions.has(owner.id), 'VIEW_UNAVAILABLE')
      const resolveItem=async path=>{
        const virtual=path.startsWith('studio://resource/')
        if(virtual)check(row.acceptsMounted===true,'INVALID_INPUT')
        const item=virtual?await mounted.call(path,'stat'):(await localProvider().list(dirname(path)==='.'?'':dirname(path))).find(i=>i.path===path)
        check(item&&!item.blocked&&!item.guarded&&!item.sourceBlob,'PROTECTED_RESOURCE')
        return virtual?item:identify(item)
      }
      let actionInput = a.payload || {}
      if (row.permissions?.includes('read') && Array.isArray(actionInput.paths)) {
        check(actionInput.paths.length > 0 && actionInput.paths.length <= 32, 'INVALID_INPUT')
        const items=await Promise.all(actionInput.paths.map(resolveItem))
        actionInput = { ...actionInput, items }
      }
      if (
        row.permissions?.includes('read') &&
        typeof actionInput.path === 'string'
      ) {
        actionInput={...actionInput,item:await resolveItem(actionInput.path)}
      }
      return {
        output: row.output,
        input: actionInput,
        origin: viewOrigin(owner.id),
        command: owner.id + '.' + row.command,
        caller: caller.id,
      }
    }
    if (op === 'callService') throw Error('PERMISSION_DENIED')
    if (op === 'bootstrap') return snapshot()
    if (op === 'poll') {
      if (typeof a.tab === 'string' && a.tab.length === 36 && Array.isArray(a.editors)) {
        const keys = a.editors.filter((k) => typeof k === 'string' && k.startsWith('dirty:'))
        if (keys.length) dirtyTabs.set(a.tab, { keys, until: Date.now() + 90000 })
        else dirtyTabs.delete(a.tab)
      }
      if (!readonly) refreshConfig()
      const prefs = preferences()
      return {
        revision,
        build,
        discoveryStamp: discoveryStamp(),
        config: JSON.stringify(prefs) === a.current ? undefined : prefs,
        contractCatalog: JSON.stringify(prefs) === a.current ? undefined : contractCatalog(plugins, contractBindings),
      }
    }
    if (op === 'overview') {
      return files.overview(a.foldersOnly === true, identify)
    }
    if (op === 'connectDiscovery') {
      if (a.action === 'inspect')
        return discoveryState(files, opts.detached ? null : root, proactiveCatalog(env.inspect(), preferences().language))
      check(canConnect, 'DIRECTORY_REQUIRED')
      if (a.action === 'dismiss') {
        atomic(dismissed, true)
        return snapshot()
      }
      const preview = a.action === 'preview'
      check(preview || (a.action === 'apply' && a.confirmed === true && typeof a.token === 'string'),
        'Confirm project discovery')
      check(typeof a.id === 'string' && idPattern.test(a.id) && typeof a.enabled === 'boolean')
      const result = connectDiscovery(files, root, {
        id: a.id, enabled: a.enabled, preview, token: a.token,
        catalog: proactiveCatalog(env.inspect(), preferences().language),
      })
      if (preview) return result
      if (!a.enabled) atomic(dismissed, true)
      return snapshot()
    }
    if (op === 'skillText') {
      const { queryRegistry } = await import('../cli/extension-query.mjs')
      return queryRegistry(['skill', a.id], opts, env, files, preferences().language)
    }
    if (op === 'chooseProject') {
      const item = projectAt(a.path)
      const dirtyKey = 'dirty:' + item.path
      check(
        !Object.entries(editorState()).some(
          ([key, dirty]) => dirty && (key === dirtyKey || key.startsWith(dirtyKey + '/')),
        ),
        'Save changes first',
      )
      check(
        !readonly &&
          item.projectState !== 'denied' &&
          (a.projectType === null
            ? item.projectPreference
            : item.projectCandidates?.length > 1 && item.projectCandidates.includes(a.projectType)),
        'Access denied',
      )
      const key = resolve(root,a.path)
      const next = { ...json(mappingFile, {}), [key]: a.projectType }
      if (!a.projectType) delete next[key]
      atomic(mappingFile, next)
      projectChoices = next
      return projectAt(a.path)
    }
    if(typeof a.path==='string' && a.path.startsWith('studio://resource/')){
      if(op==='list'||op==='read')return mounted.call(a.path,op)
      if(op==='save')return mounted.call(a.path,'write',a)
      throw Error('UNSUPPORTED')
    }
    if (op === 'list') {
      const generation = revision
      const items = await localProvider().list(a.path,a)
      check(generation === revision, 'Plugin changed')
      return Promise.all(items.map(item=>mounted.localItem(identify(item))))
    }
    if (op === 'read') return localProvider().read(a.path,a)
    if (op === 'search') {
      return resourceSearch(a.query,a)
    }
    if (op === 'save') return localProvider().write(a.path,a)
    if (op === 'transfer') return localProvider().transfer(a)
    if (op === 'rename') return localProvider().rename(a)
    if (op === 'state' || op === 'config') {
      check(typeof a.key === 'string' && /^[a-zA-Z][\w.-]{0,80}$/.test(a.key), 'Invalid key')
      if (op === 'config' && !readonly) refreshConfig()
      if (op === 'config' && a.key === 'contractBindings') {
        check(!readonly, 'READ_ONLY')
        const { contract, version, provider } = a.value ?? {}
        const dep = { contract, version }
        const schema = definition(plugins, dep)
        check(schema.selection === 'single', 'Invalid provider')
        const key = (schema.group ?? contract) + '@' + version
        const next = { ...config.contractBindings }
        if (provider === null) delete next[key]
        else {
          check(typeof provider === 'string' && provider, 'Invalid provider')
          next[key] = provider
          const { definition, rows } = resolveAll(plugins, dep, next)
          check(definition.selection === 'single' && rows[0].owner.id === provider, 'Invalid provider')
        }
        const updated = { ...config, contractBindings: next }
        atomic(user, updated)
        refreshConfig(updated)
        return next
      }
      if (op === 'config' && a.key === 'fileRules') {
        const fields = [
          'directories', 'files', 'deletionDirectories', 'deletionFiles', 'hiddenDirectories', 'hiddenFiles',
          'searchDirectories', 'searchFiles', 'indexDirectories', 'indexFiles',
        ]
        check(!readonly && a.value && Object.keys(a.value).length === fields.length &&
          fields.every(key => typeof a.value[key] === 'string' && a.value[key].length <= 2048 &&
            !/[\\/\x00-\x1f]/.test(a.value[key])), 'Invalid setting option')
        const updated = { ...config, fileRules: a.value }
        atomic(user, updated)
        refreshConfig(updated)
        return updated.fileRules
      }
      if (op === 'config' && a.key === 'slotAssociations') {
        // Merge just the selected type into the latest config, even across windows.
        const { token, choice } = a.value ?? {}
        check(typeof token === 'string', 'Invalid mapping')
        const pair = JSON.parse(token)
        check(
          Array.isArray(pair) &&
            pair.length >= 2 &&
            typeof pair[0] === 'string' &&
            token === JSON.stringify(pair),
          'Invalid mapping',
        )
        const [slot, ...values] = pair
        const next = { ...config.slotAssociations }
        if (choice === null) delete next[token]
        else {
          check(
            typeof choice?.owner === 'string' && typeof choice.id === 'string',
            'Invalid choice',
          )
          const policy = plugins
            .filter((p) => p.active)
            .flatMap((p) => p.exposes?.slots || [])
            .find((r) => r.id === slot)
          const owner = plugins.find((p) => p.active && p.id === choice.owner)
          const row =
            owner &&
            (owner.contributions || []).find(
              (r) => r.slot === slot && r.id === choice.id && (r.render || r.create || r.converter),
            )
          check(policy?.selectable && policy.mode === 'single' && row, 'Unavailable choice')
          const keys = mappingKeys(policy.mapping)
          check(mappingToken(slot, keys, values) === token, 'Invalid mapping')
          check(acceptsMapping(row, keys, values), 'Unsupported type')
          check(
            plugins.some(
              (p) =>
                p.active &&
                (p.contributions || []).some(
                  (r) =>
                    (r.render || r.create || r.converter) &&
                    r.slot === slot &&
                    mappingTuples(r, keys).some(
                      (tuple) => mappingToken(slot, keys, tuple) === token,
                    ),
                ),
            ),
            'Unknown type',
          )
          next[token] = { owner: choice.owner, id: choice.id }
          check(Object.keys(next).length <= 4096, 'Too many associations')
        }
        const updated = { ...config, slotAssociations: next }
        if (!readonly) atomic(user, updated)
        config = updated
        return next
      }
      if (op === 'config' && a.key === 'languageProviders') {
        check(a.value && typeof a.value === 'object' && !Array.isArray(a.value) &&
          Object.entries(a.value).every(([key, values]) => validLanguage(key) &&
            Array.isArray(values) && values.length <= 128 && new Set(values).size === values.length &&
            values.every(v => typeof v === 'string' && /^[a-z0-9.-]+:[a-zA-Z0-9-]+$/.test(v))),
          'Invalid language providers')
      }
      if (op === 'config' && a.key === 'language') {
        if (readonly) {
          check(validLanguage(a.value), 'Invalid setting option')
          temporaryLanguage = a.value
        } else {
          try {
            saveLanguage(a.value)
            temporaryLanguage = undefined
          } catch (error) {
            if (!['EPERM', 'EACCES', 'EROFS'].includes(error.code)) throw error
            temporaryLanguage = a.value
            return { temporary: true }
          }
        }
        return true
      }
      const obj = op === 'state' ? state : config
      if (op === 'config') {
        const field = plugins
          .filter((p) => p.active)
          .flatMap((p) => p.contributions || [])
          .find((r) => r.slot === 'settings.fields' && r.id === a.key)
        validateSetting(field, a.value)
      }
      obj[a.key] = a.value
      if (!readonly) atomic(op === 'state' ? session : user, obj)
      return true
    }
    if (op === 'toggle' || op === 'extension') {
      check(
        !readonly &&
          a.type === 'plugin' &&
          typeof a.id === 'string' &&
          idPattern.test(a.id),
      )
      const uninstall = op === 'extension'
      if (uninstall)
        check(
          a.action === 'uninstall' && (a.dry === true || a.confirmed === true),
          'Use the CLI to install and update extensions',
        )
      else check(typeof a.enabled === 'boolean')
      const row = env.inspect().find((r) => r.type === a.type && r.id === a.id && !r.removed)
      check(row, 'Not installed')
      check(!opts.preview && !row.preview, 'Stop the preview to manage this plugin')
      check(!!row.global === (a.global === true), 'Extension source changed. Refresh settings.')
      const owner = row.global ? env.globalEnv : env
      const plugin =
        a.type === 'plugin' ? plugins.find((p) => p.id === a.id && p.active) : undefined
      if (uninstall || !a.enabled) {
        const roots = plugins
          .filter((p) => p.active)
          .flatMap((p) =>
            (p.contributions || [])
              .filter((row) => row.slot === 'shell.root' && row.render)
              .map((row) => ({ ...row, owner: p.id })),
          )
          .sort((a, b) => (a.order || 0) - (b.order || 0))
        const selected = roots.find((row) => row.owner + ':' + row.id === (opts.layout || config.layout)) || roots[0]
        check(
          !plugin || selected?.owner !== plugin.id,
          'Cannot disable or uninstall the current layout',
        )
        if (uninstall) {
          const plan = await owner.manage(a.type, 'uninstall', a.id, {
            'dry-run': true,
          })
          if (a.dry) return plan
        }
      }

      if (uninstall) await owner.manage(a.type, 'uninstall', a.id)
      else owner.toggle(a.type, a.id, a.enabled)
      revision = ''
      const result = snapshot()
      if (plugin && (uninstall || !a.enabled)) await activated.deactivate(plugin)
      return result
    }
    if (op === 'execute') {
      const plugin = plugins.find((p) => p.active && p.id === a.id)
      check(plugin?.host && idPattern.test(a.id), 'Plugin inactive')
      if (a.version) check(plugin.version === a.version, 'Plugin version changed')
      const started = revision
      check(
        !plugin.provides?.some(
          (s) => s.command === a.command && !plugin.commands?.some((c) => c.id === a.command),
        ),
        'Service only',
      )
      const args = { command: a.command, payload: a.payload }
      check(
          plugin.commands?.some((c) => c.id === a.command),
          'Undeclared command',
        )
      if (a.path && plugin.permissions?.includes('read')) {
        check(plugin.permissions?.includes('read'), 'No file read permission')
        args.resource = files.read(a.path)
      }
      const value = await invoke(plugin, args)
      refresh()
      check(started === revision, 'Extension changed')
      if (value && Object.hasOwn(value, 'write')) {
        check(
          plugin.permissions?.includes('write') && a.path && args.resource,
          'No write permission',
        )
        files.save({
          path: a.path,
          text: value.write,
          revision: args.resource?.revision,
        })
      }
      return value
    }
    throw Error('Unknown service')
  }
  const viewOrigin = id => sessions.has(id)
    ? 'http://' + sessions.get(id).domain + '.localhost:' + server.address().port
    : undefined
  const transfer = transport(files, opts.singleFile)
  function refreshConfig(next = json(user, {})) {
    const before = files.indexRulesKey()
    config = next
    if (before !== files.indexRulesKey()) transfer.schedule()
  }
  const projectServicesAvailable = () => !!root && !opts.detached && !opts.preview && !opts.dryRun
  function hasFileDraft(path) {
    return Object.entries(editorState()).some(([key,value])=>
      value && key.startsWith('dirty:') && resolve(root,key.slice(6))===path)
  }
  const mountProviders = (opts.workspaceSources ?? [])
    .filter(p => p.row?.meta?.mount && !opts.preview && !opts.detached && !opts.dryRun && !readonly && process.platform !== 'win32')
    .map(mountProvider)
  mounted=mounts({root,files,readonly,plugins:()=>plugins,
    providers:()=>mountProviders.filter(m=>plugins.some(p=>p.active && installations.get(p)?.row === m.row))})
  const resourceSearch=(query,options,signal)=>searchResources({files,mounted,root,identify,signal,local:localProvider(),
    projectSearch(item,entries,request){
      const provider=providers.modules.get(item.projectType?.split(':')[0])
      check(provider?.active && provider.search,'SEARCH_UNAVAILABLE')
      return provider.search(item,entries,request)
    }
  },query,options)
  const dispatchResource=resourceBridge({mounted,snapshot:()=>{refresh();return plugins},files,root,readonly,services,bindings:opts.protocols,projectAt,
    external:capabilities.external.bind(capabilities),
    allowed: projectServicesAvailable,
    hasDraft:hasFileDraft
  })
  const control = controlChannel(
    files,
    () => {
      refresh()
      try{
        const owner=fileOpener(plugins,opts.fileOpener)
        if(owner.externalOpen && owner.permissions?.includes('read') && sessions.has(owner.id)){
          const {command,page}=owner.externalOpen
          return {owner:owner.id,command,page,generation:owner.generation}
        }
      }catch{
        return
      }
    },
    readonly,
    opts.desktop || opts.terminal,
    root,
    async (request,signal)=>{
      if(request.manage){
        check(request.channel==='cli','PERMISSION_DENIED')
        const {action,target,provider}=request
        refresh()
        if(request.manage==='search')return resourceSearch(target,request.options,signal)
        if(request.manage!=='contract'){
          const hosts=extensions().filter(p=>p.namespace===request.manage)
          check(hosts.length===1,'PROVIDER_UNAVAILABLE')
          const args=request.args??[]
          const verb=hosts[0].owner.server.cli?.find(r=>(r.action??r.usage.split(' ')[0])===action)
          check(verb,'Unknown service command')
          const parameters=verb.usage.split(' ').slice(1)
          check(args.length<=parameters.length && args.length>=parameters.filter(p=>!p.startsWith('[')).length,'Invalid service arguments')
          return runHost(hosts[0],action,args)
        }
        check(request.manage==='contract','UNSUPPORTED')
        refresh()
        const all=contractCatalog(plugins,contractBindings)
        if(action==='list')return all
        const d=all.find(d=>[d.contract,d.contract+'@'+d.version].includes(target))
        check(d,'CONTRACT_NOT_FOUND')
        if(action==='providers')return d.providers
        if(action==='info')return d
        check(action==='bind' && provider && !readonly,'INVALID_INPUT')
        return api('config',{key:'contractBindings',value:{contract:d.contract,version:d.version,provider:provider==='--reset'?null:provider}})
      }
      if(request.project){
        check(request.channel==='cli' && opts.reviewProject && !readonly && !opts.preview && !opts.detached,'PERMISSION_DENIED')
        refresh()
        const binding = reviewBinding(reviewer())
        return review.run(binding,signal, context => opts.reviewProject(request.project, {
          ...context,
          valid() {
            context.valid()
            refresh()
            check(binding === reviewBinding(reviewer()), 'PERMISSION_DENIED')
          },
        }))
      }
      if(request.management){
        check(request.channel==='cli' && Array.isArray(request.management) && !opts.preview && !readonly,'PERMISSION_DENIED')
        const [action,id]=request.management
        check(['enable','disable','uninstall'].includes(action)&&idPattern.test(id),'INVALID_INPUT')
        const row=env.inspect().find(r=>r.id===id && r.type==='plugin')
        check(row && (env.isProduct?.(row) || row.source==='builtin'),'NOT_FOUND')
        if(!request.dry){
          if(row.removed && action==='enable'){
            env.toggle('plugin',id,true)
            refresh()
          }else await api(action==='uninstall'?'extension':'toggle',
            {type:'plugin',id,enabled:action==='enable',action,confirmed:true})
        }
        return {id,action,dry:!!request.dry}
      }
      if (!request.query) return dispatchResource(request)
      check(Array.isArray(request.query) && (request.channel==='cli'||(request.channel==='mcp'&&request.query[0]==='skill')), 'INVALID_INPUT')
      const {queryRegistry}=await import('../cli/extension-query.mjs')
      return queryRegistry(request.query,opts,env,files)
    },
    opts.singleFile,
    () => !!opts.reviewProject && !!reviewer(),
    async (viewer,project)=>{
      const plugin=plugins.find(p=>p.id===viewer && p.active)
      if(!plugin?.server || !plugin.provides.some(r=>r.id==='verify-resource' && r.effect==='read' && r.expose?.includes('cli')) ||
        !projectServicesAvailable()) return
      return dispatchResource({channel:'cli',id:viewer+'.verify-resource',payload:{project}})
    },
  )
  const autoRetire = opts.desktop || opts.background
  const awaitingRequest = new Set()
  let retiring = false
  const server = createServer(async (req, res) => {
    try { if (routeHost(req,res)) return }
    catch { res.writeHead(400).end(); return }
    // close() only sweeps connections that are already idle. A watch or a
    // transfer can finish later and leave its socket waiting for keep-alive.
    if (autoRetire) {
      awaitingRequest.delete(req.socket)
      res.once('finish', () => {
        if (retiring) server.closeIdleConnections()
      })
    }
    const send = (status, type, data) => {
      res.writeHead(status, {
        'content-type': type,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      })
      res.end(data)
    }
    // Only fixed application assets can use the browser cache. Never use this
    // for HTML, folder reads, service responses or third-party view code.
    const assetResponse = (file, mime, immutable = false) => {
      const stat = fs.lstatSync(file)
      check(stat.isFile(), 'Resource unavailable')
      const tag = '"' + [stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join('-') + '"'
      const cached = req.headers['if-none-match'] === tag
      const bytes = cached ? undefined : fs.readFileSync(file)
      res.writeHead(cached ? 304 : 200, {
        'Content-Type': mime,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': immutable ? 'private, max-age=31536000, immutable' : 'private, no-cache',
        ETag: tag,
      })
      res.end(bytes)
    }
    const reply = (data, status = 200) => send(status, 'application/json', JSON.stringify(data))
    if (retiring) return reply({}, 503)
    try {
      const host = 'http://127.0.0.1:' + req.socket.localPort
      const origin = 'http://' + req.headers.host
      if (origin !== host) refresh()
      const site = plugins.find(
        (p) => p.viewBundle && p.active && viewOrigin(p.id) === origin,
      )
      const path = req.url.split('?')[0]
      check(
        site ||
          (origin === host &&
            (!['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']) ||
              control.acceptNavigation(req))),
        'Local access only',
      )
      res.setHeader('Origin-Agent-Cluster', '?1')
      res.setHeader('Referrer-Policy', 'strict-origin')
      const session = site && sessions.get(site.id)
      const secret = site ? session.secret : token
      const origins = plugins
        .filter((p) => p.viewBundle && p.active)
        .map((p) => viewOrigin(p.id))
        .join(' ')
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'nonce-" +
          nonce +
          "'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' blob:; frame-src 'self' " +
          (site ? 'http: https: data: blob:' : origins) +
          '; frame-ancestors ' +
          (site ? host + ' ' + origins : "'none'") +
          "; base-uri 'none'; object-src 'none'",
      )
      if (!site && path === '/control')
        return reply(await control.request(req, req.socket.localPort,res))
      if (!site && path === '/instance') return reply({ instance, devSession })
      if (path === '/')
        return send(
          200,
          'text/html; charset=utf-8',
          '<!doctype html><html lang="' +
            preferences().language +
            '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="frame" content="' +
            nonce +
            '"><meta name="studio" content="' +
            secret +
            '"><link rel="icon" href="' + icon + '"><title>' + title + '</title><link rel="stylesheet" href="/style.css">'+(site?.viewStyles?'<link rel="stylesheet" href="/view.css">':'')+'</head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>',
        )
      if (!site && path==='/product.icns' && opts.product?.icon)
        return assetResponse(join(base,'product.icns'),'image/icns')
      if (site) {
        if(site.viewStyles && path==='/view.css'){
          const file=join(installations.get(site).directory,'view.css')
          const stat=fs.lstatSync(file)
          check(stat.isFile() && stat.nlink===1,'Resource unavailable')
          return assetResponse(file,'text/css')
        }
        const name=path.slice(1)
        const chunk=/^chunk-[A-Z0-9]{8}\.js$/.test(name)
        if(name==='app.js' || site.assetNames?.includes(name) || Object.hasOwn(site.assets??{},name) || chunk){
          const file=join(installations.get(site).directory,name==='app.js'?site.viewBundle:name)
          const stat=fs.lstatSync(file)
          check(stat.isFile() && stat.nlink===1,'Resource unavailable')
          return assetResponse(file,'text/javascript',chunk)
        }
      }
      if (
        site &&
        /^\/monaco\/(?:(?:monaco|editor|ts|css|html|json)\.js|monaco\.css|codicon\.ttf)$/.test(path)
      ) {
        const mime = path.endsWith('.js')
          ? 'text/javascript'
          : path.endsWith('.css')
            ? 'text/css'
            : 'font/ttf'
        return assetResponse(join(base, 'dist', path), mime)
      }
      const font=/^\/font\/([a-z][a-z0-9-]*)\/(assets\/[a-zA-Z0-9_-]+\.woff2)$/.exec(path)
      if(font){
        refresh()
        const row=rows.find(r=>r.type==='plugin'&&r.active&&r.id===font[1])
        check(row?.meta?.contributes?.slots?.some(s=>s.slot==='ui.fonts'&&s.file===font[2]),'Unavailable font')
        const file=join(row.path,font[2])
        const stat=fs.lstatSync(file)
        check(stat.isFile()&&stat.nlink===1&&stat.size<=4*1024*1024&&fs.realpathSync(file)===file,'Unavailable font')
        return send(200,'font/woff2',validateFont(fs.readFileSync(file)))
      }
      if (path === '/product-logo.svg' && exists(join(base,'dist/product-logo.svg')))
        return send(200, 'image/svg+xml', fs.readFileSync(join(base, 'dist/product-logo.svg')))
      if (['/geist-sans-latin.woff2', '/geist-mono-latin.woff2'].includes(path))
        return send(200, 'font/woff2', fs.readFileSync(join(base, 'dist', path)))
      if (['/app.js', '/style.css'].includes(path))
        return assetResponse(
          join(base, 'dist', path),
          path.endsWith('js') ? 'text/javascript' : 'text/css',
        )
      if (
        ![
          '/api',
          '/install-review',
          '/download',
          '/upload',
          '/watch',
          '/pack',
          '/unpack',
          '/archive',
          ...providers.routes.keys(),
        ].includes(path)
      )
        return reply({}, 404)
      check(
        req.method === 'POST' &&
          req.headers.origin === origin &&
          req.headers['x-studio'] === secret,
        'Access denied',
      )
      function verifySite() {
        if (!site) return
        refresh()
        check(sessions.get(site.id) === session, 'View authorization expired')
      }
      function verifier(){
        const selected=Object.values(serverCatalog).filter(p=>p.server?.verifier)
        check(selected.length===1&&providers.modules.get(selected[0].id)?.active,'Verifier unavailable')
        if(!opts.serverCatalog)check(hostSignature(serverCatalog)===hostSignature(env.productCatalog()),'Restart Studio')
        return selected[0]
      }
      async function verifyChange(plan,fields){
        const owner=verifier()
        const binding=reviewBinding(reviewer())
        const abort=new AbortController()
        res.once('close',()=>{if(!res.writableEnded)abort.abort()})
        return review.run(binding,abort.signal,async context=>{
          const valid=()=>{
            context.valid()
            verifySite()
            check(binding===reviewBinding(reviewer())&&verifier()===owner,'PERMISSION_DENIED')
          }
          valid()
          await authenticate(owner,{root,scope:'global',...plan},{...fields,review:{...context,valid}})
        })
      }
      if (path === '/install-review') {
        check(site && (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin'), 'PERMISSION_DENIED')
        let payload = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          payload += chunk
          check(payload.length <= 32768, 'INVALID_INPUT')
        }
        verifySite()
        check(reviewBinding(site) === session, 'PERMISSION_DENIED')
        const input = JSON.parse(payload)
        payload = ''
        if(input.action==='verification'){
          const meta=verifier()
          if(input.method!==undefined){
            check(typeof input.method==='string'&&input.method.length<=80,'INVALID_INPUT')
            await verifyChange({action:'authorization.change',method:input.method,provider:meta.id},
              {method:input.method,details:meta.id+' → '+input.method})
          }
          return reply({value:(await describeVerifier(meta)).public})
        }
        if(input.action==='development'){
          check(opts.reviewProject,'PERMISSION_DENIED')
          if(input.mode==='develop'){
            check(['folder','parent'].includes(input.scope),'INVALID_INPUT')
            const target=input.scope==='parent'?dirname(root):root
            await verifyChange({action:'development.trust',scope:'project',target},
              {id:'development',details:'Trust local builds · '+JSON.stringify(target)})
          }
          const policy=input.mode===undefined ? development.current() : development.set(input.scope,input.mode)
          return reply({value:{mode:policy.mode,path:policy.path,parent:dirname(root)}})
        }
        const answer = review.handle(session,input)
        if(input.action === 'confirm') res.once('close', () => {
          if (!res.writableEnded) review.revoke(session)
        })
        delete input.value
        delete input.repeat
        return reply({ value:await answer })
      }
      const provider = providers.routes.get(path)
      if (provider) {
        check(site && provider.active && provider.owner === site, 'Access denied')
        const upload = provider.uploadHeader && req.headers[provider.uploadHeader]
        const chunks = []
        let size = 0
        for await (const part of req) {
          size += part.length
          check(
            size <= (upload ? provider.uploadLimit : provider.requestLimit),
            'Request too large',
          )
          chunks.push(part)
        }
        verifySite()
        check(provider.active, 'Service unavailable')
        // Bind private provider calls to the authenticated view and the same registry
        // checks as view calls. Never accept a caller identity from the request body.
        const call = async (id, payload, version, expectedProvider) => {
          verifySite()
          check(provider.active && Number.isInteger(version), 'Access denied')
          const args = { id, payload, version, expectedProvider }
          const { owner } = capabilities.resolve(site, args)
          const value = await capabilities.call(site, args, services)
          verifySite()
          return { provider: owner.id, value }
        }
        const out = await provider.handle(files, Buffer.concat(chunks), upload, call, identify,
          path => hasFileDraft(resolve(root, path)),
          dep => resolveAll(plugins, dep, contractBindings).rows.some(r => r.owner === site))
        verifySite()
        check(provider.active && provider.owner===site,'Service unavailable')
        return Buffer.isBuffer(out) ? send(200, 'application/octet-stream', out) : reply(out)
      }
      if (site && path !== '/api')
        check(site.services?.includes(path.slice(1)), 'Transfer not authorized')
      if(path==='/download'){
        const q=new URL(req.url,origin).searchParams
        const uri=q.get('path')
        if(uri?.startsWith('studio://resource/')){
          verifySite()
          const result=await mounted.call(uri,'read')
          verifySite()
          check(!result.protectedFields && !q.has('guarded'),'PROTECTED_RESOURCE')
          const data=Buffer.from(result.text,result.encoding==='base64'?'base64':'utf8')
          check(files.filter('file.beforeExport',uri,data).equals(data),'FILTER_CHANGED')
          const start=Number(q.get('start')??0),end=Number(q.get('end')??data.length)
          check(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>=start,'INVALID_RANGE')
          res.setHeader('X-Size',String(data.length))
          res.setHeader('X-Revision',result.revision)
          return send(200,'application/octet-stream',data.subarray(start,end))
        }
      }
      if (path === '/archive') {
        check(site?.services?.includes('archive') && site.permissions?.includes('read'), 'Transfer not authorized')
        verifySite()
        const folder = new URL(req.url, origin).searchParams.get('path')
        return send(200, 'application/zip', directoryArchive(files, folder, 0, archiveFiles()))
      }
      if (path === '/pack' || path === '/unpack') {
        verifySite()
        const format = site?.portable
        check(format, 'Project exchange disabled')
        const types =
          site.contributions?.filter(
            (r) => r.slot === 'project.types' && r.match?.extensions.includes(format.extension),
          ) || []
        if (types.length && path === '/pack') {
          const item = projectAt(new URL(req.url, origin).searchParams.get('path'))
          check(
            types.some((r) => site.id + ':' + r.id === item.projectType),
            'Project type mismatch',
          )
        }
        const result = await projectTransfer(req, files, format, verifySite, types)
        return path === '/pack' ? send(200, 'application/zip', result) : reply({ path: result })
      }
      if (path !== '/api') {
        if (session) {
          session.transfers.add(res)
          res.once('close', () => session.transfers.delete(res))
        }
        return await transfer(path, req, res, reply, verifySite)
      }
      let data = ''
      req.setEncoding('utf8')
      for await (const part of req) {
        data += part
        check(data.length < 6e6, 'Request too large')
      }
      verifySite()
      const { op, args } = JSON.parse(data)
      if (
        !site &&
        devSession &&
        op === 'poll' &&
        typeof args?.tab === 'string' &&
        args.tab.length === 36
      )
        server.emit('dev-edit', args.tab, args.dirty === true)
      if (site) {
        if (op === 'workerTrust') {
          check(site === reviewer() && site.services.includes(op) && !readonly, 'PERMISSION_DENIED')
          currentInstallation(site)
          const provider = providers.modules.get(args.id)
          check(provider?.active && provider.consent, 'PERMISSION_DENIED')
          currentInstallation(provider.owner)
          const info = provider.consent.inspect()
          if (args.action === 'inspect') return reply({value: info})
          check(args.binding === info.binding && ['restore','revoke'].includes(args.action), 'PERMISSION_DENIED')
          if (args.action === 'restore')
            await verifyChange({action:'server.restore', info, permissions:['system.native.run']},
              {id:info.id,worker:true,details:info.id+' · '+info.version+' · '+info.digest})
          check(provider.active && providers.modules.get(args.id) === provider, 'PROVIDER_INACTIVE')
          currentInstallation(provider.owner)
          provider.consent.change(args.action, args.binding)
          if (args.action === 'revoke') { router.revoke(provider); provider.host.suspend() }
          else await bindHost(provider)
          return reply({value:provider.consent.inspect()})
        }
        if (op === 'pluginStorage') {
          check(site.services?.includes(op), 'STORAGE_DENIED')
          const installation=currentInstallation(site,'STORAGE_DENIED')
          return reply({
            value: pluginStorageRequest(opts, storage, site, installation, args),
          })
        }
        function setting(input) {
          currentInstallation(site)
          for (const p of plugins.filter(p => p.id === input.owner)) currentInstallation(p)
          return publicSettings(join(home, 'storage', 'public-settings.json'), readonly, plugins, site, input)
        }
        if (op === 'pluginSetting') {
          const value = setting(args)
          if (args.action === 'write') {
            events.notify({ owner: args.owner, setting: args.key })
            events.notify({})
          }
          return reply({ value })
        }
        if (op === 'publishEvent')
          return reply({ value: events.publish(site, args, capabilities.resolve) })
        if (op === 'observeChanges') {
          session.transfers.add(res)
          res.once('close', () => session.transfers.delete(res))
          return events.observe(args.topics, res, async (topic, explicit) => {
            verifySite()
            if (topic.kind === 'setting') return setting({ ...topic, action: 'read' }).revision
            const { owner, row } = capabilities.resolve(site, topic)
            // Host events are explicitly published. Never start a worker to establish a subscription.
            if (row.runtime !== 'server') {
              explicit()
              return owner.generation
            }
            const value = await capabilities.call(site, topic, services)
            verifySite()
            return value
          }, transfer.observeChanges)
        }
        if(op==='initialUri')return reply({value:site===initialOwner?opts.initialUri:null})
        if(op==='resource'){
          const value=await dispatchResource({...args,channel:'view'},site)
          verifySite()
          return reply({value})
        }
        if (op === 'canCall') {
          try {
            if (args.id?.contract) {
              const { rows } = resolveAll(plugins,args.id,contractBindings)
              for (const row of rows) capabilities.resolve(site, { id: args.id }, true, row.owner)
            } else capabilities.resolve(site, { id: args.id, version: args.version }, true)
            return reply({ value: true })
          } catch {
            return reply({ value: false })
          }
        }
        if (op === 'services') return reply({ value: services.list() })
        if (op === 'callService') {
          if (args.controlled === true) {
            const { owner, row } = capabilities.resolve(site, args)
            check(owner === site && owner.runtime === 'server' && row.visibility === 'private' &&
              ['read', 'write'].includes(row.effect) && (row.runtime ?? 'host') === 'host', 'PERMISSION_DENIED')
            const controller = new AbortController()
            const abort = () => controller.abort()
            res.once('close', abort)
            try {
              check(!res.destroyed, 'ABORTED')
              return reply({ value: await services.call(site,args.id,args.payload,false,controller.signal) })
            } finally {
              res.off('close', abort)
            }
          }
          return reply({ value: await capabilities.call(site, args, services) })
        }
        if(op==='execute' && (args?.id===site.id || granted(site,'commands.send'))){
          verifySite()
          return reply({value:await api(op,args)})
        }
        check(
          site.services?.includes(op) &&
            !['service', 'bootstrap', 'activate'].includes(op) &&
            (op !== 'execute' || args?.id === site.id),
          'Service not authorized',
        )
        verifySite()
        if(op==='archive')return reply({value:await archiveOperation(files,args,readonly,archiveFiles())})
        if(op==='remove')return reply({value:await files.remove(args)})
        return reply({value:await api(op,args)})
      }
      if (op === 'appClaim') {
        const value = control.claim(args.ticket, args.mode)
        if (root && !opts.detached && !readonly && !opts.initialUri) opts.client?.opened?.(root)
        return reply({ value })
      }
      if (op === 'clientMessage') {
        const { origin: caller, session, mode, request, tab } = args
        const plugin = plugins.find((p) => p.active && sessions.has(p.id) && viewOrigin(p.id) === caller)
        check(
          opts.client?.request && opts.client.view && plugin?.id===opts.client.view.id &&
            plugin?.services?.includes('clientRequest') &&
            control.authorized(session, mode),
          'Access denied',
        )
        if (request?.watch === true) {
          check(opts.client.watch && !request.navigate,'Invalid client subscription')
          const changed = await opts.client.watch?.(request.version, res)
          if (!res.destroyed) reply({ value: changed })
          return
        }
        const value = await opts.client.request(
          { root: opts.detached ? '' : root, readonly, mode, port: req.socket.localPort },
          request,
        )
        if (value.destination) {
          check(request.navigate === true,'Unexpected client navigation')
          control.leave(tab)
        }
        return reply({ value })
      }
      if (op === 'controlResource') return reply({ value: control.resource(args?.id) ?? null })
      // The request body may have been in flight when the last tab left.
      if (op === 'controlWait') {
        if (retiring) return reply({}, 503)
        return control.listen(args?.tab, res)
      }
      if (op === 'controlAck') {
        return reply({ value: !!control.ack(args) })
      }
      const value = await api(op, args || {})
      if (op === 'poll') {
        value.control = control.poll(args || {})
        if (review.pending) value.reviewPending = true
      }
      reply({ value })
    } catch (e) {
      if (res.headersSent) res.destroy()
      else reply({ error: e.message }, 400)
    }
  })
  // A browser may open a TCP connection and never send its first request.
  // Node does not include those sockets in its idle HTTP connection sweep.
  if (autoRetire) {
    server.on('connection', (socket) => {
      if (retiring) return socket.destroy()
      awaitingRequest.add(socket)
      socket.once('close', () => awaitingRequest.delete(socket))
    })
  }
  const revocations = setInterval(() => {
    for (const p of extensions()) if (p.running?.() && !p.consent.allowed()) {
      router.revoke(p)
      p.host.suspend()
    }
  }, 1000).unref()
  server.on('close', () => {
    transfer.closeWatches()
    events.close()
    mounted.close()
    clearInterval(revocations)
    review.cancel()
    providers.refresh([])
    control.close()
    const closing = plugins.filter((p) => p.active)
    plugins = []
    for (const plugin of closing)
      void activated
        .deactivate(plugin)
        .catch(() => console.warn('Plugin shutdown failed', plugin.id))
    hosts.close()
  })
  for (let i = 0; i < 100; i++) {
    const result = await new Promise((resolve) => {
      function error(err) {
        server.off('listening', listening)
        resolve(err)
      }
      function listening() {
        server.off('error', error)
        resolve(null)
      }
      server.once('error', error)
      server.once('listening', listening)
      server.listen(port, '127.0.0.1')
    })
    if (!result) {
      server.on('upgrade',(req,socket,head)=>{if(!routeHost(req,socket,head))socket.destroy()})
      listeningHost=server
      try { for(const p of extensions())await bindHost(p);server.once('close',closeHosts) }
      catch (error) { closeHosts(); server.close(); throw error }
      // Reconcile only this connected folder after binding the port. Never opt it in.
      reconcileDiscovery()
      try {
        registerControl(server, opts, control.key)
        if (autoRetire) {
          const timer = setInterval(() => {
            if (!control.expired()) return
            // Long-lived file subscriptions can outlive a navigation. Drain regular
            // requests and transfers while explicitly retiring the watch streams.
            clearInterval(timer)
            retiring = true
            server.close()
            for (const socket of awaitingRequest) socket.destroy()
            events.close()
            transfer.closeWatches()
          }, 5000)
          timer.unref()
          server.once('close', () => clearInterval(timer))
        }
      } catch {
        console.warn('Studio CLI control unavailable')
      }
      return {
        server,
        closeHosts,
        prepareGuide,
        hasLayout: plugins.some(p => p.active && p.contributions.some(c => c.slot === 'shell.root' && c.render)),
        hosts,
        url: 'http://127.0.0.1:' + server.address().port,
      }
    }
    if (result.code !== 'EADDRINUSE') throw result
    // Only the authenticated control channel can establish instance ownership.
    check(!fixed, 'Port in use')
    port++
  }
  throw Error('No available port')
}
