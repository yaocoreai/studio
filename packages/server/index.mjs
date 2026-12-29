import { developmentTrust } from '../services/development-trust.mjs'
import { installReview } from '../services/install-review.mjs'
import { nativeTrust } from '../services/native-trust.mjs'
import { projectList, exportTexts } from '../services/project-list.mjs'
import { granted, validateViewGrants } from '../contracts/view-grants.mjs'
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
import { rememberOpened, waitForFolderChange } from '../services/recent-folders.mjs'
import { controlChannel, registerControl } from '../services/control.mjs'
import { languageSettings, saveLanguage, validLanguage } from '../services/language.mjs'
import { guideCatalog } from '../cli/extension-query.mjs'
import { connectDiscovery, discoveryState, guideRevision } from '../services/skill-guide.mjs'
import { identifyProject } from '../services/project-types.mjs'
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
import { filesystem, atomic, json, exists, hash, userStudioHome } from '../services/files.mjs'
export async function serve(opts, env, port, fixed) {
  const { root, home, readonly, dev } = opts
  // A discovered project cannot supply its own trusted copy of the bundled host or UI.
  const useBundled = dev || opts.inherited
  const title = (opts.product?.name || 'Studio').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  const icon = opts.product?.icon ? '/product.icns' : exists(join(base,'dist/product-logo.svg')) ? '/product-logo.svg' : 'data:,'
  const serverCatalog=opts.serverCatalog??env.productCatalog()
  const providers = await serverProviders(serverCatalog, opts)
  const files = filesystem({ ...opts, filters: providers.filters, fileRules: () => config.fileRules }),
    hosts = pool({root,native:trustedNative}),
    token = randomUUID(),
    nonce = randomUUID()
  const user = join(home, 'config.json'),
    session = join(home, 'cache', hash(opts.singleFile ? resolve(root, opts.singleFile) : root), 'state.json')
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
      opts.layout,
      !!opts.inherited,
      !!opts.preview,
      !!opts.desktop,
      env.globalLock,
      storage,
    ]),
  )
  const stamp = (file = 'app.js') => fs.statSync(join(base, 'dist', file)).mtimeMs
  const devSession = dev || opts.preview ? randomUUID() : undefined
  let temporaryLanguage
  let config = json(user, {}),
    state = json(session, {}),
    plugins = [],
    rows = [],
    revision = '',
    build = stamp()
  const activated = lifecycle(hosts)
  const installations = new WeakMap()
  const viewGrants = opts.composition ? opts.viewGrants ?? {} :
    validateViewGrants(json(join(base,'presets/view-grants.json'),{}),new Set(Object.keys(env.productCatalog())))
  function bindInstallation(plugin, row, directory, product) {
    installations.set(plugin, {row, directory})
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
    p.runtime !== 'native' && p.services?.includes('installReview') && p.contributions.some(r=>r.slot==='shell.root' && r.render))
  function reviewBinding(site) {
    check(opts.reviewProject && !readonly && !opts.preview && !opts.detached &&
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
        row.registry,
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
        catalog: selected.size ? guideCatalog(rows.filter(row => selected.has(row.id)), preferences().language) : [],
      })
    } catch {
      console.warn('Studio · AGENTS.md discovery instructions could not be refreshed.')
    }
  }
  function refresh() {
    const next = hash(
      JSON.stringify(env.load()) +
        (dev ? ':' + stamp('catalog.json') + ':' + stamp('style.css') : ''),
    )
    if (revision === next && build === stamp()) return
    if (build !== stamp()) providers.refresh([])
    build = stamp()
    const updating = !!revision
    revision = next
    const previous = plugins
    const catalog = env.productCatalog()
    rows = env.inspect()
    plugins = []
    // Resolve installation provenance once. Every view uses the same public manifest below.
    const installed = []
    for (const [id, meta] of Object.entries(catalog)) {
      const row=rows.find(r=>r.type==='plugin' && r.id===id)
      if(row && row.source!=='builtin')continue
      const active=!!row?.active
      installed.push({row,product:true,meta,active,installed:row?!row.removed:active,
        directory:join(base,'dist/plugins',id),
        generation:String(dev ? stamp('plugins/'+id+'/'+(meta.viewBundle || 'plugin.json')) : useBundled ? build : row?.hash || build)})
    }
    for(const row of rows){
      if(row.type!=='plugin'||row.source!=='npm'||!row.meta||row.removed)continue
      installed.push({row,meta:row.meta,product:env.isProduct?.(row)===true,
        active:row.active,installed:true,directory:row.path,generation:installedGeneration(row)})
    }
    const slotProviders=installed.filter(p=>p.active&&p.meta.viewDefaults)
      .map(p=>p.meta).sort((a,b)=>a.id.localeCompare(b.id))
    for (const {row,meta:m,product,active,installed:present,directory,generation} of installed) {
      const r=row??{}
      const permissions=product?m.permissions:r.permissions
      plugins.push({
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
        provides: m.provides || [],
        consumes: m.consumes || [],
        lifecycle: m.lifecycle || {},
        viewBundle: m.viewBundle,
        viewStyles:m.viewStyles===true,
        portable: installedFormat(m,product && Object.hasOwn(serverCatalog,m.id)),
        server: product ? serverCatalog[m.id]?.server : undefined,
        viewDefaults:m.viewDefaults,
        assetNames: viewAssets(m),
        services: grantedHostServices(m, permissions),

        layout: m.layout === true,
        ext: m.ext,
        host: m.host,
        runtime:m.runtime,
        externalOpen:m.externalOpen,
      })
      bindInstallation(plugins.at(-1),row,directory,product)
    }
    providers.refresh(plugins)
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
      trust.cancel(old.id)
      if (old.runtime === 'native') hosts.stop(old.id)
      void activated.deactivate(old).catch(() => console.warn('Plugin shutdown failed', old.id))
    }
  }
  const trust = nativeTrust({
    available: !readonly && !opts.detached && !opts.preview && !opts.dryRun && process.platform !== 'win32',
    stop: id => hosts.stop(id),
    resolve(id) {
      const plugin = plugins.find(p => p.id === id && p.active && p.runtime === 'native')
      check(plugin?.permissions?.includes('system.native.run'), 'NATIVE_UNAVAILABLE')
      const row = currentInstallation(plugin)
      const product = env.isProduct?.(row) === true
      const builtin = row.source === 'builtin'
      const code = fs.readFileSync(sourceFor(plugin), 'utf8')
      const installed = !builtin && !product && !row.preview && row.source === 'npm' &&
        row.runtime === 'native'
      check((builtin || product || installed) &&
        row.hostDigest === hash(code), 'NATIVE_UNAVAILABLE')
      return {
        code, installed: true, version: plugin.version, permissions: plugin.permissions,
        source: builtin ? 'Studio' : product ? opts.product?.id ?? 'Signed product' : row.packageName,
        identity: builtin ? 'builtin' : product ? ['signed', home] : ['npm', row.registry, row.hash],
      }
    },
  })
  refresh()
  const initialOwner=opts.initialUri?resolveResource(plugins,opts.initialUri,undefined,opts.protocols).owner:null
  const receiver=initialOwner?.contributions.find(c=>c.acceptsUri)
  check(!opts.initialUri || receiver,'VIEW_REQUIRED')
  function preferences() {
    return {
      ...config,
      ...languageSettings(temporaryLanguage),
      ...(opts.layout ? { layout: opts.layout } : {}),
      ...(receiver?(receiver.slot==='shell.root'?{layout:receiver.id}:{startPage:receiver.id}):{}),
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
      providerBindings: Object.fromEntries([
        ...plugins.filter(p=>p.active).flatMap(p=>(p.server?.roles??[]).map(role=>[role,p.id])),
        ...Object.entries(opts.providers??{}).filter(([,id])=>plugins.some(p=>p.active && p.id===id))
      ]),
      plugins: plugins.map((p) => {
        const row = rows.find((r) => r.type === 'plugin' && r.id === p.id)
        return {
          ...p,
          ...installation('plugin', p.id, row),
          hasGuide: !!row?.meta?.skill,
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
  function trustedNative(id,code) {
    if(readonly)return false
    if(opts.nativeHosts?.has(id))return opts.nativeHosts.get(id)===hash(code)
    return trust.trusted(id,code)
  }
  function sourceFor(plugin) {
    check(plugin.host,'No host entry')
    return join(installations.get(plugin).directory,plugin.host)
  }
  async function invoke(plugin, request, scope={}) {
    currentInstallation(plugin)
    const code = fs.readFileSync(sourceFor(plugin), 'utf8')
    if(plugin.runtime==='native') check(trustedNative(plugin.id,code),'NATIVE_AUTHORIZATION_REQUIRED')
    const generation = revision
    const call=async args=>{
      check(!scope.nested && generation===revision && plugins.includes(plugin),'PROVIDER_INACTIVE')
      if(args.id?.projectList === true){
        check(scope.resourceOperation === 'list' && request.kind === 'service-call' &&
          !scope.nested, 'PERMISSION_DENIED')
        return projectList({plugin,uri:request.payload?.uri,base:args.payload?.base,
          folder:args.payload?.folder,projectAt,files})
      }
      if(args.id?.localResource){
        const path=args.payload?.path
        check(plugin.runtime==='native' && plugin.services?.includes('resource') && plugin.permissions?.includes('read'),
          'PERMISSION_DENIED')
        if(['savedBytes','verifySaved'].includes(args.id.localResource)){
          check(scope.effect==='write' && plugin.permissions.includes('write') && !readonly,'PERMISSION_DENIED')
          const options = { signal: args.signal, onProgress: args.onProgress }
          return args.id.localResource==='savedBytes' ? files.savedBytes(args.payload.paths,options) : files.verifySaved(args.payload.entries,options)
        }
        if(args.id.localResource==='checkWrites'){
          check(plugin.permissions.includes('write') && !readonly,'PERMISSION_DENIED')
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
      const target=capabilities.resolve(plugin,args)
      check(target.owner!==plugin && ((target.row.runtime??'host')==='host' || (target.row.runtime==='server' && providers.modules.has(target.owner.id))) && target.row.input && target.row.output,'UNSUPPORTED')
      check(!['write','interactive'].includes(target.row.effect)||scope.effect==='write','PERMISSION_DENIED')
      const result=target.row.runtime==='server'
        ? await capabilities.call(plugin,args,services,true)
        : await services.call(plugin,args.id,args.payload,true)
      check(generation===revision && plugins.includes(plugin),'PROVIDER_INACTIVE')
      return result
    }
    await activated.activate(plugin, code,call)
    check(generation === revision && plugins.includes(plugin), 'Plugin changed')
    const result = await hosts.run(plugin.id, code, request, true,call,plugin.lifecycle?.deactivate,scope.signal)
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
  const projectAt = (path) => {
    const item = files.list(dirname(path) === '.' ? '' : dirname(path)).find((i) => i.path === path)
    check(item?.dir && !item.blocked && !item.guarded, 'Access denied')
    return identify(item)
  }
  const services = extensionServices(() => plugins, invoke, opts.contracts)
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
    bindings: opts.contracts,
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
        consumes: caller.consumes ?? [],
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
      let actionInput = a.payload || {}
      if (row.permissions?.includes('read') && Array.isArray(actionInput.paths)) {
        check(actionInput.paths.length > 0 && actionInput.paths.length <= 32, 'INVALID_INPUT')
        const items = actionInput.paths.map((path) => {
          const item = files
            .list(dirname(path) === '.' ? '' : dirname(path))
            .find((i) => i.path === path)
          check(item && !item.blocked && !item.guarded, 'PROTECTED_RESOURCE')
          return identify(item)
        })
        actionInput = { ...actionInput, items }
      }
      if (
        row.permissions?.includes('read') &&
        typeof actionInput.path === 'string'
      ) {
        const item = files
          .list(dirname(actionInput.path) === '.' ? '' : dirname(actionInput.path))
          .find((i) => i.path === actionInput.path)
        check(item && !item.blocked && !item.guarded, 'PROTECTED_RESOURCE')
        actionInput = { ...actionInput, item: identify(item) }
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
      }
    }
    if (op === 'overview') {
      return files.overview(a.foldersOnly === true, identify)
    }
    if (op === 'connectDiscovery') {
      if (a.action === 'inspect')
        return discoveryState(files, opts.detached ? null : root, guideCatalog(env.inspect(), preferences().language))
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
        catalog: guideCatalog(env.inspect(), preferences().language),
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
    if (op === 'list') {
      const generation = revision
      const items = await files.listAsync(a.path, a.metadata === true)
      check(generation === revision, 'Plugin changed')
      return items.map(identify)
    }
    if (op === 'read')
      return a.previewStep === undefined
        ? files.read(a.path)
        : files.readPreview(a.path, a.previewStep, a.version)
    if (op === 'search') {
      return files.search(a.query, a, identify)
    }
    if (op === 'save') return files.save(a)
    if (op === 'transfer') return files.transfer(a)
    if (op === 'rename') return files.rename(a)
    if (op === 'state' || op === 'config') {
      check(typeof a.key === 'string' && /^[a-zA-Z][\w.-]{0,80}$/.test(a.key), 'Invalid key')
      if (op === 'config' && !readonly) refreshConfig()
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
        const selected = roots.find((row) => row.id === (opts.layout || config.layout)) || roots[0]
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
  const dispatchResource=resourceBridge({snapshot:()=>{refresh();return plugins},files,root,readonly,services,bindings:opts.protocols,projectAt,
    external:capabilities.external.bind(capabilities),
    canConfirm:()=>!!root && !opts.detached && !opts.preview && !opts.dryRun,
    allowed:()=>!!root && !opts.detached && !opts.preview && !opts.dryRun && ['develop','edit'].includes(development.current().mode),
    hasDraft:path=>Object.entries(editorState()).some(([key,value])=>
      value && key.startsWith('dirty:') && resolve(root,key.slice(6))===path)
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
        !['develop','edit'].includes(development.current().mode)) return
      return dispatchResource({channel:'cli',id:viewer+'.verify-resource',payload:{project}})
    },
  )
  const autoRetire = opts.desktop || opts.background
  const awaitingRequest = new Set()
  let retiring = false
  const server = createServer(async (req, res) => {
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
        if(input.action==='development'){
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
        const call = async (id, payload, version) => {
          verifySite()
          check(
            provider.active && site.consumes?.includes(id) && Number.isInteger(version),
            'Access denied',
          )
          const args = { id, payload, version }
          check(capabilities.resolve(site, args).row.runtime === 'server', 'Service unavailable')
          const result = await capabilities.call(site, args, services)
          verifySite()
          return result
        }
        const out = await provider.handle(files, Buffer.concat(chunks), upload, call)
        verifySite()
        check(provider.active && provider.owner===site,'Service unavailable')
        return Buffer.isBuffer(out) ? send(200, 'application/octet-stream', out) : reply(out)
      }
      if (site && path !== '/api')
        check(site.services?.includes(path.slice(1)), 'Transfer not authorized')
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
        if (op === 'nativeTrust') {
          check(site.services?.includes(op) && granted(site, 'native.approve') &&
            site.runtime !== 'native', 'PERMISSION_DENIED')
          if (args?.action !== 'pending') currentInstallation(site)
          return reply({ value: trust.manage(args, site.id) })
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
            // Host events are explicitly published. Never run a native host to establish a subscription.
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
            capabilities.resolve(site, { id: args.id, version: args.version }, true)
            return reply({ value: true })
          } catch {
            return reply({ value: false })
          }
        }
        if (op === 'services') return reply({ value: services.list() })
        if (op === 'callService') {
          if (site.runtime === 'native' && !opts.nativeHosts?.has(site.id)) {
            const { owner, row } = capabilities.resolve(site, args)
            if (owner === site && (row.runtime ?? 'host') === 'host' &&
                !trustedNative(site.id, fs.readFileSync(sourceFor(site), 'utf8'))) {
              check(plugins.some(p => granted(p, 'native.approve') && p.services.includes('nativeTrust')),
                'NATIVE_AUTHORIZATION_REQUIRED')
              const controller = new AbortController()
              res.once('close', () => controller.abort())
              check(await trust.request(site.id, controller.signal), 'NATIVE_AUTHORIZATION_REQUIRED')
              verifySite()
            }
          }
          if (args.controlled === true) {
            const { owner, row } = capabilities.resolve(site, args)
            check(owner === site && owner.runtime === 'native' && row.visibility === 'private' &&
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
        if (root && !opts.detached && !readonly && !opts.initialUri) rememberOpened(root)
        return reply({ value })
      }
      if (op === 'appFolders') {
        const { origin: caller, session, mode, request, tab } = args
        const plugin = plugins.find((p) => p.active && sessions.has(p.id) && viewOrigin(p.id) === caller)
        check(
          opts.manageFolders &&
            plugin?.services?.includes('manageFolders') &&
            control.authorized(session, mode),
          'Access denied',
        )
        if (request?.action === 'child') {
          check(plugin.permissions?.includes('read') && !readonly && !opts.detached && typeof request.id === 'string', 'Access denied')
          const entry = files.locate(request.id)
          check(!entry.managed && !entry.guard && !entry.protectedPath, 'Access denied')
        }
        if (request?.action === 'watch') {
          const changed = await waitForFolderChange(request.version, res)
          if (!res.destroyed) reply({ value: changed })
          return
        }
        const value = await opts.manageFolders(
          { root: opts.detached ? '' : root, readonly, mode, port: req.socket.localPort },
          request,
        )
        if (value.destination) control.leave(tab)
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
        if (trust.revision) value.nativeRevision = trust.revision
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
    for (const [id, entry] of hosts.children)
      if (entry.native && !trustedNative(id, entry.code)) hosts.stop(id)
  }, 1000).unref()
  server.on('close', () => {
    clearInterval(revocations)
    review.cancel()
    trust.close()
    providers.refresh([])
    control.close()
    const closing = plugins.filter((p) => p.active)
    for (const plugin of closing) if (plugin.runtime === 'native') hosts.stop(plugin.id)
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
