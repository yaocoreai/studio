import { mappingKeys, mappingToken, mappingTuples, acceptsMapping } from '../contracts/mappings.mjs'
import { descriptor, grantedHostServices } from '../contracts/descriptors.mjs'
import { publicAPI } from '../services/public-api.mjs'
import {
  installationNamespace,
  pluginStorageRequest,
  storageLocations,
} from '../services/plugin-storage.mjs'
import { publicSettings } from '../services/plugin-settings.mjs'
import { projectSkills, previewSkillText } from '../services/project-skills.mjs'
import { controlChannel, registerControl } from '../services/control.mjs'
import { userLanguage, saveLanguage, validLanguage } from '../services/language.mjs'
import { projectSkillsEnabled } from '../services/skill-guide.mjs'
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
import { join, basename, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { check, idPattern } from '../contracts/index.mjs'
import { pool } from '../extension-host/index.mjs'
import { toolsFor } from '../services/tools.mjs'
import { base, version, defaults } from '../services/environment.mjs'
import { filesystem, atomic, json, exists, hash, userStudioHome } from '../services/files.mjs'
export async function serve(opts, env, port, fixed) {
  const { root, home, wid, readonly, dev } = opts
  // A discovered project cannot supply its own trusted copy of the bundled host or UI.
  const useBundled = dev || opts.inherited
  const providers = await serverProviders(env.official(), opts)
  const files = filesystem({ ...opts, filters: providers.filters, fileRules: () => config.fileRules }),
    hosts = pool(),
    token = randomUUID(),
    nonce = randomUUID(),
    domain = randomUUID().slice(0, 12)
  const user = join(home, 'config.json'),
    session = join(home, 'workspaces', wid, 'state.json')
  const storage = storageLocations()
  const instance = hash(
    JSON.stringify([
      root,
      home,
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
  const declared = new Map()
  const sessions = new Map()
  const installedGeneration = (row) =>
    hash(
      JSON.stringify([
        row.hash,
        row.path,
        row.packageName,
        row.registry,
        row.localBuild,
        row.global,
        row.permissions,
      ]),
    )
  function refresh() {
    const next = hash(
      JSON.stringify(env.load()) +
        (dev ? ':' + stamp('official.json') + ':' + stamp('style.css') : ''),
    )
    if (revision === next && build === stamp()) return
    if (build !== stamp()) providers.refresh([])
    build = stamp()
    revision = next
    const previous = plugins
    const catalog = env.official()
    rows = env.inspect()
    plugins = []
    for (const [id, meta] of Object.entries(catalog)) {
      const row = rows.find((r) => r.id === id && r.type === 'plugin')
      if (row?.source === 'npm') continue
      const active = row
        ? row.active && row.source === 'builtin'
        : !exists(env.lock) && defaults.includes(id)
      plugins.push({
        ...meta,
        generation: String(
          dev ? stamp('plugins/' + id + '/view.js') : useBundled ? build : row?.hash || build,
        ),
        active,
        official: true,
        installed: row ? !row.removed : active,
      })
    }
    for (const r of rows.filter((r) => r.type === 'plugin' && r.source === 'npm' && !r.removed)) {
      if (!r.meta) continue
      const m = r.meta
      plugins.push({
        id: r.id,
        title: m.title || r.id,
        description: m.description,
        pending: r.pending,
        global: r.global,
        packageName: r.packageName,
        version: r.version,
        generation: installedGeneration(r),
        active: r.active,
        source: r.source,
        requires: m.requires,
        permissions: r.permissions,
        view: m.view ? fs.readFileSync(join(r.path, m.view), 'utf8') : null,
        script: m.viewScript ? fs.readFileSync(join(r.path, m.viewScript), 'utf8') : null,
        contributes: {
          keybindings: m.contributes?.keybindings,
          authorizations: m.contributes?.authorizations,
        },
        commands: m.commands || [],
        contributions: contributions(
          m,
          plugins.filter((p) => p.official && p.active),
        ),
        apiVersion: m.apiVersion,
        exposes: m.exposes,
        consumesSettings: m.consumesSettings,
        provides: m.provides || [],
        consumes: m.consumes || [],
        lifecycle: m.lifecycle || {},
        viewBundle: m.viewBundle,
        portable: installedFormat(m),
        assetNames: viewAssets(m),
        services: grantedHostServices(m, r.permissions),

        layout: m.layout === true,
        ext: m.ext,
        host: m.host,
      })
    }
    providers.refresh(plugins)
    for (const [id, session] of sessions) {
      if (plugins.some((p) => p.active && p.id === id && p.generation === session.generation))
        continue
      sessions.delete(id)
      for (const response of session.transfers) response.destroy()
    }
    for (const p of plugins) {
      if (p.active && (p.official || p.viewBundle) && !sessions.has(p.id))
        sessions.set(p.id, {
          generation: p.generation,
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
            p.version === old.version &&
            p.global === old.global,
        )
      )
        continue
      declared.delete(old.id)
      void activated.deactivate(old).catch(() => console.warn('Plugin shutdown failed', old.id))
    }
  }
  refresh()
  function preferences() {
    return {
      ...config,
      language: temporaryLanguage ?? userLanguage(),
      ...(opts.layout ? { layout: opts.layout } : {}),
    }
  }
  const project = projectSkills(opts, files)
  const skillRows = () => env.inspect((r) => r.type === 'skill')
  function selectionStamp() {
    return ['AGENTS.md', '.studio/skills.json']
      .map((name) => {
        try {
          if (name === 'AGENTS.md') return files.stamp(name)
          if (name.startsWith('.') && !fs.lstatSync(join(root, '.studio')).isDirectory()) return ''
          const stat = fs.lstatSync(join(root, name))
          return [stat.ino, stat.ctimeMs, stat.size].join('-')
        } catch {
          return ''
        }
      })
      .join('/')
  }
  function snapshot() {
    const selection = project.describe(skillRows())
    refresh()
    const membership = new Map()
    const { toolkits, globalEntries } = env.load()
    const scope =
      home === userStudioHome() ? 'global' : home === join(root, '.studio') ? 'local' : 'custom'
    // The global flag routes mutations to the fallback environment. Keep display scope separate.
    function installation(type, id, row) {
      const installationScope = row?.global ? 'global' : scope
      const fallback = installationScope === 'local' && globalEntries?.[type + ':' + id]
      return {
        installationScope,
        distribution:
          !row || row.source === 'builtin'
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
      name: basename(root),
      root,
      home,
      readonly,
      version,
      debug: opts.debug,
      devSession,
      styles: dev ? stamp('style.css') : undefined,
      catalog: plugins.map(descriptor),
      plugins: plugins.map((p) => {
        const row = rows.find((r) => r.type === 'plugin' && r.id === p.id)
        return {
          ...p,
          ...installation('plugin', p.id, row),
          tools: toolsFor(row?.meta),
          toolkits: membership.get('plugin:' + p.id),
          origin: p.official || p.viewBundle ? viewOrigin(p.id) : undefined,
        }
      }),
      changed: rows.filter((r) => r.changed && !r.removed).map((r) => r.id),
      skillStamp: selectionStamp(),
      missingSkills: selection.missing,
      skills: selection.skills.map((r) => ({
        ...installation('skill', r.id, r),
        id: r.id,
        active: r.active,
        projectDisconnected: r.projectDisconnected,
        selected: r.selected,
        reason: r.reason,
        skillSource: r.skillSource,
        selectionVersion: r.selectionVersion,
        pending: r.pending,
        tools: toolsFor(r.meta),
        source: r.source,
        global: r.global,
        title: r.meta?.title,
        description: r.meta?.description,
        toolkits: membership.get('skill:' + r.id),
        version: r.version,
      })),
      state,
      config: preferences(),
      revision,
      build,
    }
  }
  const archiveFiles = () =>
    plugins.filter((p) => p.active && p.official).flatMap((p) => p.portable?.includeHidden || [])
  function sourceFor(plugin) {
    const row = rows.find((r) => r.id === plugin.id && r.type === 'plugin')
    return plugin.official
      ? join(
          !useBundled && row?.active ? row.path : join(base, 'dist/plugins', plugin.id),
          'activation.js',
        )
      : join(row.path, plugin.host)
  }
  async function invoke(plugin, request) {
    if (!plugin.official)
      check(
        env
          .inspect((r) => r.type === 'plugin' && r.id === plugin.id)
          .some((r) => r.type === 'plugin' && r.id === plugin.id && r.active),
        'Plugin unavailable',
      )
    const code = fs.readFileSync(sourceFor(plugin), 'utf8')
    const generation = revision
    await activated.activate(plugin, code)
    check(generation === revision && plugins.includes(plugin), 'Plugin changed')
    const result = await hosts.run(plugin.id, code, request)
    refresh()
    check(generation === revision, 'Plugin changed')
    return result
  }
  const mappingFile = join(home, 'workspaces', wid, 'projects.json')
  let projectChoices = json(mappingFile, {})
  const identify = (item) =>
    identifyProject(
      plugins,
      files,
      item,
      Object.hasOwn(projectChoices, item.path) ? projectChoices[item.path] : undefined,
    )
  const projectAt = (path) => {
    const item = files.list(path.split('/').slice(0, -1).join('/')).find((i) => i.path === path)
    check(item?.dir && !item.blocked && !item.guarded, 'Access denied')
    return identify(item)
  }
  const services = extensionServices(() => plugins, invoke)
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
        join(home, 'workspaces', wid, 'public-settings.json'),
        readonly,
        plugins,
        owner,
        { owner: owner.id, key, action: 'read' },
      ).value,
    invoke(owner, caller, row, payload) {
      const instance = [...providers.routes.values()].find((p) => p.id === owner.id && p.active)
      check(instance?.invoke && !opts.preview && !opts.dryRun, 'UNAVAILABLE')
      const installation = rows.find((r) => r.type === 'plugin' && r.id === caller.id)
      check(
        caller.official ||
          (installation?.active &&
            !installation.preview &&
            installedGeneration(installation) === caller.generation),
        'PERMISSION_DENIED',
      )
      return instance.invoke(row.command, payload, {
        id: caller.id,
        generation: caller.generation,
        source: caller.official
          ? 'Official'
          : installation.path === join(userStudioHome(), 'plugins', caller.id)
            ? 'Global'
            : installation.path === join(root, '.studio', 'plugins', caller.id)
              ? 'Project'
              : 'Custom',
        namespace: installationNamespace(home, caller, installation ?? {}),
        permissions: caller.permissions ?? [],
        consumes: caller.consumes ?? [],
        authorizations: caller.contributes?.authorizations ?? [],
      })
    },
    verify(...targets) {
      if (targets.every((p) => p.official)) return
      const checked = env.inspect((r) => r.type === 'plugin' && targets.some((p) => p.id === r.id))
      for (const p of targets)
        check(
          p.official ||
            checked.some(
              (r) =>
                r.type === 'plugin' &&
                r.id === p.id &&
                r.active &&
                installedGeneration(r) === p.generation,
            ),
          'PROVIDER_INACTIVE',
        )
    },
  })
  async function api(op, a) {
    refresh()
    if (op === 'activate' || op === 'service') {
      const plugin = plugins.find((p) => p.active && p.official && p.id === a.id)
      check(plugin, 'Plugin disabled')
      const code = fs.readFileSync(sourceFor(plugin), 'utf8')
      const generation = revision
      const result =
        op === 'activate' && plugin.contributions
          ? plugin.contributions
          : await hosts.run(plugin.id, code, { kind: op, op: a.op }, op === 'service')
      refresh()
      check(generation === revision, 'Plugin changed')
      if (op === 'activate') {
        declared.set(plugin.id, result)
        return result
      }
      check(
        result === true && a.op !== 'service' && (a.op !== 'execute' || a.args?.id === plugin.id),
        'Service not authorized',
      )
      if (a.op === 'archive') return archiveOperation(files, a.args, readonly, archiveFiles())
      if (a.op === 'remove') return files.remove(a.args)
      return api(a.op, a.args || {})
    }
    if (op === 'reference') return json(join(base, 'dist/reference.json'))
    if (op === 'services') return services.list()
    if (op === 'authorizeAction') {
      const caller = plugins.find((p) => p.active && viewOrigin(p.id) === a.origin)
      const { owner, row } = capabilities.resolve(caller, {
        ...a,
        kind: 'action',
      })
      check(row.runtime === 'view', 'VIEW_UNAVAILABLE')
      let actionInput = a.payload || {}
      if (owner.official && row.permissions?.includes('read') && Array.isArray(actionInput.paths)) {
        check(actionInput.paths.length > 0 && actionInput.paths.length <= 32, 'INVALID_INPUT')
        const items = actionInput.paths.map((path) => {
          const item = files
            .list(path.split('/').slice(0, -1).join('/'))
            .find((i) => i.path === path)
          check(item && !item.blocked && !item.guarded, 'PROTECTED_RESOURCE')
          return identify(item)
        })
        actionInput = { ...actionInput, items }
      }
      if (
        owner.official &&
        row.permissions?.includes('read') &&
        typeof actionInput.path === 'string'
      ) {
        const item = files
          .list(actionInput.path.split('/').slice(0, -1).join('/'))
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
        skillStamp: selectionStamp(),
        config: JSON.stringify(prefs) === a.current ? undefined : prefs,
      }
    }
    if (op === 'overview') {
      return files.overview(a.foldersOnly === true, identify)
    }
    if (op === 'connectSkills') {
      check(!readonly && a.confirmed === true, 'Confirm project skill integration')
      project.syncIndex(skillRows(), preferences().language, { connect: true })
      return snapshot()
    }
    if (op === 'skillText') {
      return previewSkillText(
        skillRows().find((r) => r.id === a.id),
        a.language ?? preferences().language,
      )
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
      const next = { ...projectChoices, [a.path]: a.projectType }
      if (!a.projectType) delete next[a.path]
      atomic(mappingFile, next)
      projectChoices = next
      return projectAt(a.path)
    }
    if (op === 'list') return files.list(a.path).map(identify)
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
            (owner.contributions || declared.get(owner.id) || []).find(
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
                (p.contributions || declared.get(p.id) || []).some(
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
          .flatMap((p) => p.contributions || declared.get(p.id) || [])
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
          ['plugin', 'skill'].includes(a.type) &&
          typeof a.id === 'string' &&
          idPattern.test(a.id),
      )
      const uninstall = op === 'extension'
      if (!uninstall && a.type === 'skill')
        check(projectSkillsEnabled(files), 'Connect project skills first')
      if (uninstall)
        check(
          a.action === 'uninstall' && (a.dry === true || a.confirmed === true),
          'Use the CLI to install and update extensions',
        )
      else check(typeof a.enabled === 'boolean')
      const row = env.inspect().find((r) => r.type === a.type && r.id === a.id && !r.removed)
      check(row, 'Not installed')
      check(!row.preview, 'Stop the preview to manage this plugin')
      check(!!row.global === (a.global === true), 'Extension source changed. Refresh settings.')
      if (!uninstall && a.type === 'skill') {
        check(typeof a.selectionVersion === 'string', 'Refresh project skills')
        project.change(row, a.enabled, a.selectionVersion, {
          rows: skillRows(),
          language: preferences().language,
        })
        return snapshot()
      }
      const owner = row.global ? env.globalEnv : env
      const plugin =
        a.type === 'plugin' ? plugins.find((p) => p.id === a.id && p.active) : undefined
      if (uninstall || !a.enabled) {
        check(
          a.type !== 'plugin' || !Object.hasOwn(env.official(), a.id),
          'Official plugins can only be replaced through slots',
        )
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
      if (a.type === 'skill') project.syncIndex(skillRows(), preferences().language)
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
      const row = rows.find((r) => r.id === a.id && r.type === 'plugin')
      const src = plugin.official
        ? !useBundled && row?.active
          ? row.path
          : join(base, 'dist/plugins', a.id)
        : row.path
      if (!plugin.official)
        check(
          env.inspect().some((r) => r.id === a.id && r.type === 'plugin' && r.active),
          'Extension changed',
        )
      check(
        !plugin.provides?.some(
          (s) => s.command === a.command && !plugin.commands?.some((c) => c.id === a.command),
        ),
        'Service only',
      )
      const args = { command: a.command, payload: a.payload }
      if (!plugin.official)
        check(
          plugin.commands.some((c) => c.id === a.command),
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
  const viewOrigin = (id) => 'http://' + domain + '-' + id + '.localhost:' + server.address().port
  const transfer = transport(files)
  function refreshConfig(next = json(user, {})) {
    const before = files.indexRulesKey()
    config = next
    if (before !== files.indexRulesKey()) transfer.schedule()
  }
  const control = controlChannel(
    files,
    () => {
      refresh()
      const owner = plugins.find((p) => p.active && p.official && p.externalOpen)
      return owner && { owner: owner.id, ...owner.externalOpen }
    },
    readonly,
    opts.desktop || opts.terminal,
    root,
  )
  const server = createServer(async (req, res) => {
    const send = (status, type, data) => {
      res.writeHead(status, {
        'content-type': type,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      })
      res.end(data)
    }
    // Only fixed application assets can use the browser cache. Never use this
    // for HTML, workspace reads, service responses or third-party view code.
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
    try {
      const host = 'http://127.0.0.1:' + req.socket.localPort
      const origin = 'http://' + req.headers.host
      if (origin !== host) refresh()
      const site = plugins.find(
        (p) => (p.official || p.viewBundle) && p.active && viewOrigin(p.id) === origin,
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
        .filter((p) => p.official || p.viewBundle)
        .map((p) => viewOrigin(p.id))
        .join(' ')
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'nonce-" +
          nonce +
          "'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' blob:; frame-src 'self' " +
          origins +
          '; frame-ancestors ' +
          (site ? host + ' ' + origins : "'none'") +
          "; base-uri 'none'; object-src 'none'",
      )
      if (!site && path === '/control')
        return reply(await control.request(req, req.socket.localPort))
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
            '"><link rel="icon" type="image/svg+xml" href="/sitenera-logo.svg"><title>Studio</title><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>',
        )
      if (site?.viewBundle && site.assetNames?.includes(path.slice(1))) {
        const row = rows.find((r) => r.id === site.id && r.type === 'plugin' && r.active)
        const file = join(row.path, path.slice(1))
        const stat = fs.lstatSync(file)
        check(stat.isFile() && stat.nlink === 1, 'Resource unavailable')
        return send(200, 'text/javascript', fs.readFileSync(file))
      }
      if (site?.official && Object.hasOwn(site.assets || {}, path.slice(1))) {
        const asset = join(dirname(sourceFor(site)), path.slice(1))
        return assetResponse(asset, 'text/javascript')
      }
      // Only serve generated ESM chunks from the active official plugin's own directory.
      if (site?.official && (path === '/app.js' || /^\/chunk-[A-Z0-9]{8}\.js$/.test(path))) {
        const file = join(dirname(sourceFor(site)), path === '/app.js' ? 'view.js' : path.slice(1))
        return assetResponse(file, 'text/javascript', path !== '/app.js')
      }
      if (site && path === '/app.js') {
        const row = rows.find((r) => r.id === site.id && r.type === 'plugin')
        return send(200, 'text/javascript', fs.readFileSync(join(row.path, site.viewBundle)))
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
      if (path === '/sitenera-logo.svg')
        return send(200, 'image/svg+xml', fs.readFileSync(join(base, 'dist/sitenera-logo.svg')))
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
      const provider = providers.routes.get(path)
      if (provider) {
        check(site?.official && provider.active && site.id === provider.id, 'Access denied')
        const upload = req.headers[provider.uploadHeader]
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
        return Buffer.isBuffer(out) ? send(200, 'application/octet-stream', out) : reply(out)
      }
      if (site && path !== '/api')
        check(site.services?.includes(path.slice(1)), 'Transfer not authorized')
      if (path === '/archive') {
        check(site?.official, 'Transfer not authorized')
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
        if (op === 'pluginStorage') {
          check(site.services?.includes(op), 'STORAGE_DENIED')
          const current = env
            .inspect((r) => r.type === 'plugin' && r.id === site.id)
            .find((r) => r.type === 'plugin' && r.id === site.id)
          if (!site.official)
            check(
              current?.active && installedGeneration(current) === site.generation,
              'STORAGE_DENIED',
            )
          const installation =
            current ??
            (site.official && !exists(env.lock)
              ? { id: site.id, type: 'plugin', active: true, source: 'builtin' }
              : undefined)
          return reply({
            value: pluginStorageRequest(opts, storage, site, installation, args),
          })
        }
        if (op === 'pluginSetting') {
          const target = args.owner
          const checked = env.inspect(
            (r) => r.type === 'plugin' && (r.id === site.id || r.id === target),
          )
          for (const p of [site, ...plugins.filter((p) => p.id === target)])
            check(
              p.official || checked.some((r) => r.type === 'plugin' && r.id === p.id && r.active),
              'Plugin unavailable',
            )
        }
        if (op === 'pluginSetting')
          return reply({
            value: publicSettings(
              join(home, 'workspaces', wid, 'public-settings.json'),
              readonly,
              plugins,
              site,
              args,
            ),
          })
        if (op === 'canCall') {
          try {
            capabilities.resolve(site, { id: args.id, version: args.version }, true)
            return reply({ value: true })
          } catch {
            return reply({ value: false })
          }
        }
        if (op === 'services') return reply({ value: services.list() })
        if (op === 'callService')
          return reply({
            value: await capabilities.call(site, args, services),
          })
        if (
          (site.official || (site.viewBundle && args?.id === site.id)) &&
          op === 'execute' &&
          plugins.some((p) => !p.official && p.active && p.id === args?.id)
        )
          return reply({ value: await api(op, args) })
        check(
          site.services?.includes(op) &&
            !['service', 'bootstrap', 'activate'].includes(op) &&
            (op !== 'execute' || args?.id === site.id),
          'Service not authorized',
        )
        return reply({
          value: await api(
            site.official ? 'service' : op,
            site.official ? { id: site.id, op, args } : args,
          ),
        })
      }
      if (op === 'appClaim') return reply({ value: control.claim(args.ticket, args.mode) })
      if (op === 'appRepair') {
        const { session, mode, tab } = args
        check(!readonly && opts.repairDefault && control.authorized(session, mode), 'Access denied')
        const value = await opts.repairDefault({
          root,
          mode,
          port: req.socket.localPort,
        })
        if (value.destination) control.leave(tab)
        return reply({ value })
      }
      if (op === 'appSpaces') {
        const { origin: caller, session, mode, request, tab } = args
        const plugin = plugins.find((p) => p.active && p.official && viewOrigin(p.id) === caller)
        check(
          opts.manageSpaces &&
            plugin?.services?.includes('manageSpaces') &&
            control.authorized(session, mode),
          'Access denied',
        )
        const value = await opts.manageSpaces(
          { root, readonly, mode, port: req.socket.localPort },
          request,
        )
        if (value.destination) control.leave(tab)
        return reply({ value })
      }
      if (op === 'controlWait') return control.listen(args?.tab, res)
      if (op === 'controlAck') {
        return reply({ value: !!control.ack(args) })
      }
      const value = await api(op, args || {})
      if (op === 'poll') {
        value.control = control.poll(args || {})
        if (
          !readonly &&
          args?.app &&
          args.visible &&
          opts.needsDefault &&
          control.authorized(args.session, args.windowMode ? 'window' : 'browser')
        )
          value.missingDefault = opts.needsDefault()
      }
      reply({ value })
    } catch (e) {
      if (res.headersSent) res.destroy()
      else reply({ error: e.message }, 400)
    }
  })
  server.on('close', () => {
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
      if (!opts.preview) {
        // Reconcile only this connected workspace after binding the port. Never opt it in.
        if (!readonly && !opts.dryRun) {
          try {
            project.syncIndex(rows, preferences().language)
          } catch {
            console.warn(
              'Studio · AGENTS.md skill index was not refreshed. Check project selection and file permissions.',
            )
          }
        }
        try {
          registerControl(server, opts, control.key)
          if (opts.desktop) {
            const timer = setInterval(() => {
              if (control.expired()) server.close()
            }, 5000)
            timer.unref()
            server.once('close', () => clearInterval(timer))
          }
        } catch {
          console.warn('Studio CLI control unavailable')
        }
      }
      return {
        server,
        hosts,
        url: 'http://127.0.0.1:' + server.address().port,
      }
    }
    if (result.code !== 'EADDRINUSE') throw result
    const url = 'http://127.0.0.1:' + port
    const other = await fetch(url + '/instance', {
      signal: AbortSignal.timeout(300),
      redirect: 'error',
    })
      .then((r) => r.json())
      .catch(() => null)
    if (other?.instance === instance) return { url }
    check(!fixed, 'Port in use')
    port++
  }
  throw Error('No available port')
}
