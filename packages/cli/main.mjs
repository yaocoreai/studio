import { selectionOnly, projectSkills, skillText } from '../services/project-skills.mjs'
import { discover } from '../services/control.mjs'
import { setTimeout as delay } from 'node:timers/promises'
import { cliText, userLanguage } from '../services/language.mjs'
import { serverProviders } from '../services/providers.mjs'
import { toolsFor } from '../services/tools.mjs'
import { parseArgs } from 'node:util'
import { resolve, join } from 'node:path'
import { homedir } from 'node:os'
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { check } from '../contracts/index.mjs'
import { environment, workspaceExtensions, base, version } from '../services/environment.mjs'
import { json, exists, filesystem, hash } from '../services/files.mjs'
import { serve } from '../server/index.mjs'
export async function main(argv, dev = false, desktop = '', installedUpdate = false) {
  const appOptions = argv[0] === 'app' && ['start', 'install'].includes(argv[1])
  const { values: v, positionals: args } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      ...Object.fromEntries(
        [
          'json',
          'security',
          'start',
          'debug',
          'local',
          'global',
          'readonly',
          'no-open',
          'dry-run',
          'yes',
          'check',
          'all',
          'allow-headless',
        ].map((k) => [k, { type: 'boolean' }]),
      ),
      ...(appOptions ? { window: { type: 'boolean' }, browser: { type: 'boolean' } } : {}),
      layout: { type: 'string' },
      workspace: { type: 'string', short: 'w' },
      home: { type: 'string' },
      port: { type: 'string', short: 'p' },
      output: { type: 'string' },
      to: { type: 'string' },
      version: { type: 'boolean', short: 'v' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (v.security) check(args[0] === 'doctor', 'studio doctor [--security] [--json]')
  if (!dev && args[0] === 'app' && (args.length > 1 || v.help)) {
    const usage = 'studio app install|start [--window | --browser] [-w DIR] | uninstall | status'
    if (v.help) return console.log(usage)
    check(
      args.length === 2 &&
        ['install', 'start', 'uninstall', 'status'].includes(args[1]) &&
        !(v.window && v.browser) &&
        Object.keys(v).every((k) => ['workspace', 'window', 'browser'].includes(k)),
      usage,
    )
    const { appCommand } = await import('./mac-app.mjs')
    return appCommand(args[1], v.workspace, main, v.window ? 'window' : 'browser')
  }
  if (v.version) return console.log(version)
  if (
    !v.help &&
    args[0] === 'plugin' &&
    (args[1] === 'build' || (args[1] === 'create' && !v.global && !v.local && !v.home))
  ) {
    check(
      argv.length === args.length &&
        (args.length === 3 || (args[1] === 'build' && args.length === 2)),
      'studio plugin create <id> | studio plugin build [directory]',
    )
    const { createPlugin, buildPlugin } = await import('./plugin.mjs')
    return argv[1] === 'create' ? createPlugin(argv[2]) : buildPlugin(resolve(argv[2] || '.'))
  }
  const locale = userLanguage()
  const t = (text) => cliText(text, locale)
  if (v.help)
    return console.log(
      t(
        'studio [directory | -w directory] [--local | --global | --home path] [-p port] [--layout ID] [--readonly] [--no-open]\nLoads ~/.studio and the workspace .studio when present. Local extensions take precedence. Use --local to create a local environment or --global to use ~/.studio alone.\nstudio rotate NEW_VAULT OLD_RECOVERY_KEY NEW_DAILY_KEY NEW_RECOVERY_KEY\nstudio init | doctor | sync | rollback\nstudio plugin create <id> | studio plugin build [directory]\nstudio plugin|skill|toolkit list|info|install|enable|disable|update|uninstall|rollback [ID or npm package] [--dry-run]',
      ) +
        '\nstudio doctor [--security] [--json] [--global | --local | --home path]\nstudio update [--all] [--check | --dry-run] [--yes] [--global] [-w DIR]\nstudio app install|start [--window | --browser] [-w DIR] | uninstall | status (macOS)\nstudio skill active [--json] | select|unselect|show ID\nstudio docs sdk|ui|slots|services|actions|events|contexts|keybindings|settings [NAME] [--json]\nstudio docs service|action|event|context ID [--json]\nstudio docs types [--output FILE.d.ts]\nstudio plugin interfaces|slots|services|actions|events|contexts|commands|keybindings|settings [ID] [--json]\nstudio status [-w DIR] [-p PORT] [--json]\nstudio open PATH... [-w DIR] [-p PORT] [--json] [--start]\nstudio plugin create <id> [--global | --local]\nstudio plugin dev|deploy <id|./directory> (--global | --local) [--dry-run | --yes]',
    )
  if (args[0] === 'update') {
    check(!dev && args.length === 1 &&
      Object.keys(v).every(k => ['global','check','dry-run','all','yes','workspace'].includes(k)),
      'studio update [--all] [--check | --dry-run] [--yes] [--global] [-w DIR]')
    v.global = true
  }
  const owner = Object.values(json(join(base, 'dist/official.json'), {})).find((m) =>
    m.server?.commands?.includes(args[0]),
  )
  const cmd = owner
    ? args.shift()
    : [
          'open',
          'status',
          'dev',
          'doctor',
          'update',
          'docs',
          'sync',
          'init',
          'rollback',
          'plugin',
          'skill',
          'toolkit',
        ].includes(args[0])
      ? args.shift()
      : 'dev'
  check(
    [v.local, v.global, v.home].filter(Boolean).length <= 1,
    '--local, --global and --home are mutually exclusive',
  )
  if (cmd === 'dev')
    check(args.length <= 1 && !(args.length && v.workspace), 'Specify only one workspace')
  const target = resolve(v.workspace || (cmd === 'dev' && args[0]) || '.')
  const root = fs.realpathSync(target)
  check(fs.statSync(root).isDirectory(), 'Workspace must be a directory')
  if (owner) {
    check(
      !v.readonly && !v['dry-run'] && !v.check && !v.home && !v.global,
      'This command only runs locally offline',
    )
    return (await import('./provider.mjs')).runProviderCommand(owner, cmd, root, args)
  }
  const local = join(root, '.studio')
  check(!dev || !v.global, 'Development mode cannot sync to the global environment')
  const inherit =
    !v.home && !v.local && !v.global && (dev || (exists(local) && !selectionOnly(local)))
  if ((inherit || v.local) && exists(local))
    check(
      fs.lstatSync(local).isDirectory(),
      'Workspace .studio must be a directory, not a file or symbolic link',
    )
  const home = v.home ? resolve(v.home) : v.local || inherit ? local : join(homedir(), '.studio')
  check(root !== home, 'Cannot use the user environment as a workspace')
  if (
    process.platform === 'darwin' &&
    !dev &&
    cmd === 'dev' &&
    desktop &&
    desktop !== 'worker' &&
    Object.keys(v).every((key) => key === 'workspace') &&
    argv[0] !== 'dev'
  ) {
    const { routeDesktop } = await import('./mac-app.mjs')
    if (await routeDesktop(root, home, desktop)) return
  }
  if (cmd === 'open' || cmd === 'status') {
    check(!v.port || (/^\d+$/.test(v.port) && +v.port > 0 && +v.port <= 65535), 'Invalid port')
    check(
      cmd === 'open' ? args.length > 0 && args.length <= 64 : !args.length && !v.start,
      'studio open PATH... | studio status',
    )
    const lookup = () => discover(root, v.home || v.local || v.global ? home : undefined, v.port)
    let client = await lookup()
    if (!client && v.start) {
      const flags = ['global', 'local', 'readonly'].filter((k) => v[k]).map((k) => '--' + k)
      if (v.home) flags.push('--home', home)
      if (v.port) flags.push('-p', v.port)
      const child = spawn(
        process.execPath,
        [join(base, 'packages/cli/index.mjs'), 'dev', '-w', root, ...flags],
        { stdio: 'ignore', detached: true },
      )
      child.unref()
      for (let i = 0; i < 60 && !client; i++) {
        await delay(150)
        client = await lookup()
      }
    } else if (client && v.start && !client.status.clients) openBrowser(client.url)
    const paths = [
      ...new Set(args.map((p) => p.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, ''))),
    ]
    const result = !client
      ? { running: false, status: 'offline' }
      : cmd === 'status'
        ? client.status
        : !client.status.clients && !v.start
          ? { status: 'no-client' }
          : await client.open(paths)
    if (result.results)
      result.results = result.results.map((status, i) => ({
        path: paths[i],
        status,
      }))
    if (cmd === 'open' && result.status !== 'ok') process.exitCode = 1
    return console.log(JSON.stringify(result, null, v.json ? 0 : 2))
  }
  const opts = {
    desktop: desktop === 'worker',
    terminal:
      process.platform === 'darwin' &&
      cmd === 'dev' &&
      !dev &&
      !desktop &&
      !v['dry-run'] &&
      !v.check &&
      !v.home &&
      !v.local &&
      !v.global &&
      !v.layout,
    layout: v.layout,
    inherited: !dev && home === local && home !== join(homedir(), '.studio'),
    trustDir:
      home === local && home !== join(homedir(), '.studio') && !dev
        ? join(homedir(), '.studio-trust')
        : undefined,
    root,
    home,
    dev,
    base,
    readonly: v.readonly,
    dryRun: v['dry-run'] || v.check,
    debug: v.debug,
    wid: hash(root),
  }
  if (opts.desktop || opts.terminal) {
    const { defaultSpace } = await import('../services/app-spaces.mjs')
    opts.needsDefault = () => !defaultSpace()
    opts.repairDefault = (context) => import('./mac-app.mjs').then((m) => m.repairDefault(context))
    opts.manageSpaces = (context, request) =>
      import('./mac-app.mjs').then((m) => m.manageSpaces(context, request))
  }
  const env = environment(opts)
  const globalHome = join(homedir(), '.studio')
  const runtime =
    inherit && home !== globalHome
      ? workspaceExtensions(env, environment({ home: globalHome, readonly: v.readonly }))
      : env
  const dry = v['dry-run'] || v.check
  if (
    cmd === 'docs' ||
    (cmd === 'plugin' &&
      [
        'interfaces',
        'slots',
        'services',
        'actions',
        'contexts',
        'events',
        'commands',
        'keybindings',
        'settings',
      ].includes(args[0]))
  ) {
    const { interfaces } = await import('./catalog.mjs')
    if (cmd === 'docs' && args[0] === 'types') {
      const { declarations } = await import('./types.mjs')
      const text = declarations(interfaces(runtime, base, 'interfaces'))
      if (!v.output) return process.stdout.write(text)
      const file = resolve(root, v.output)
      check(
        !opts.readonly &&
          file.endsWith('.d.ts') &&
          file.startsWith(root + '/') &&
          fs.realpathSync(resolve(file, '..')) === resolve(file, '..') &&
          !exists(file),
        'Choose a new .d.ts file in this workspace',
      )
      const providers = await serverProviders(runtime.official(), opts)
      try {
        filesystem({ ...opts, filters: providers.filters }).save(
          { path: file.slice(root.length + 1), text },
          { requireUnchangedText: true },
        )
        return console.log(file)
      } finally {
        providers.refresh([])
      }
    }
    return console.log(
      JSON.stringify(
        interfaces(runtime, base, args[0] || 'interfaces', args[1]),
        null,
        v.json ? 0 : 2,
      ),
    )
  }
  if (cmd === 'plugin' && args[0] === 'info' && v.json) {
    const { interfaces } = await import('./catalog.mjs')
    return console.log(JSON.stringify(interfaces(runtime, base, 'interfaces', args[1])))
  }

  if (cmd === 'plugin' && ['create', 'dev', 'deploy'].includes(args[0])) {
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
  if (cmd === 'skill' && ['active', 'select', 'unselect', 'show'].includes(args[0])) {
    const [action, id] = args
    check(
      args.length === (action === 'active' ? 1 : 2),
      'studio skill active | select|unselect|show ID',
    )
    const providers = await serverProviders(runtime.official(), opts)
    try {
      const files = filesystem({ ...opts, filters: providers.filters })
      const project = projectSkills(
        { ...opts, strictSource: !!(v.local || v.global || v.home) },
        files,
      )
      const rows = runtime.inspect((r) => r.type === 'skill')
      const { skills, invalid } = project.describe(rows)
      check(!invalid, 'Invalid .studio/skills.json')
      if (action === 'active')
        return console.log(
          JSON.stringify(
            skills
              .filter((r) => r.active)
              .map((r) => ({
                id: r.id,
                title: t(r.meta.title || r.id),
                description: t(r.meta.description || '').slice(0, 360),
              })),
            null,
            v.json ? 0 : 2,
          ),
        )
      if (action === 'show')
        return console.log(
          skillText(
            skills.find((r) => r.id === id),
            locale,
          ),
        )
      const row = rows.find((r) => r.type === 'skill' && r.id === id && !r.removed)
      check(row || action === 'unselect', 'Skill not installed')
      return console.log(
        JSON.stringify(
          project.change(row || { id, type: 'skill' }, action === 'select', undefined, {
            dry,
            rows,
            language: locale,
          }),
        ),
      )
    } finally {
      for (const provider of providers.routes.values()) provider.dispose()
    }
  }
  if (cmd === 'update') {
    if (installedUpdate) return refreshIndex()
    const { updateProgram } = await import('./update.mjs')
    return updateProgram(env, v, dry)
  }
  if (!dry && !v.readonly && cmd !== 'doctor') env.recover()
  const log = (value) => console.log(JSON.stringify(value, null, 2))
  if (cmd !== 'doctor' || !v.json)
    console.log(t('Workspace') + ' ' + root + '\n' + t('Studio environment') + ' ' + home)
  if (cmd === 'doctor') {
    const { securityReport } = await import('../services/plugin-security.mjs')
    const rows = runtime.inspect(row => !v.security || row.type === 'plugin')
    const catalog = runtime.official()
    const security = securityReport(rows.filter(row => row.type === 'plugin' && !row.removed)
      .map(row => {
        const owner = row.global ? runtime.globalEnv : env
        const scope = row.global || home === globalHome ? 'global' : home === local ? 'local' : 'custom'
        return { scope, ...owner.diagnose(row, catalog) }
      }))
    if (v.security) return log(security)
    return log({
      program: base,
      version,
      environment: env.load().version,
      security,
      extensions: rows.map(({ meta, ...row }) => ({ ...row, tools: toolsFor(meta) })),
    })
  }
  async function refreshIndex(connect = false) {
    if (!connect && (dry || v.readonly)) return
    const providers = await serverProviders(runtime.official(), opts)
    try {
      const files = filesystem({ ...opts, filters: providers.filters })
      const rows = runtime.inspect((row) => row.type === 'skill')
      return projectSkills(opts, files).syncIndex(rows, locale, {
        connect,
        dry,
      })
    } finally {
      for (const provider of providers.routes.values()) provider.dispose()
    }
  }
  if (cmd === 'init') {
    check(!v.readonly, 'Cannot write instructions')
    const changed = await refreshIndex(true)
    if (dry)
      console.log(
        t(changed ? 'Append Studio instructions to' : 'Studio already connected') +
          ' ' +
          join(root, 'AGENTS.md'),
      )
    return
  }
  if (cmd === 'sync' || cmd === 'rollback') {
    const result =
      cmd === 'sync'
        ? env.sync(dry).map((line) => line.replace(/^\S+/, t))
        : env.rollback('sync', dry)
    await refreshIndex()
    return log(result)
  }
  if (
    ['plugin', 'skill', 'toolkit'].includes(cmd) &&
    args[0] === 'install' &&
    !dry &&
    !v.readonly &&
    !exists(env.lock)
  )
    env.sync()
  if (['plugin', 'skill', 'toolkit'].includes(cmd)) {
    const action = args[0] || 'list'
    const result = await env.manage(cmd, action, args[1], v)
    if (action === 'update' && Array.isArray(result) && result.some(row => row.error))
      process.exitCode = 1
    if (cmd !== 'plugin' && !['info', 'list'].includes(action)) await refreshIndex()
    if (cmd !== 'toolkit' && ['info', 'list'].includes(action)) {
      for (const row of Array.isArray(result) ? result : [result]) {
        if (row?.source !== 'builtin' || !row.meta) continue
        row.meta = {
          ...row.meta,
          title: t(row.meta.title),
          description: t(row.meta.description),
        }
      }
    }
    return log(result)
  }
  if ((!exists(env.lock) && !v.readonly) || (dev && !v.readonly)) env.sync()
  if (env.load().version !== version && !v.readonly)
    console.log(t('Environment version differs. Check studio sync --dry-run.'))
  return launch(opts, runtime, v, t)
}

async function launch(opts, runtime, v, t) {
  const port = Number(v.port ?? 5173)
  check(Number.isInteger(port) && port >= 0 && port <= 65535, 'Invalid port')
  const app = await serve(opts, runtime, port, !!v.port)
  console.log(
    'Studio ' + version + ' ' + t(v.readonly ? '· Read-only' : '· Writable') + '\n' + app.url,
  )
  if (opts.preview) check(app.server, 'Preview port already in use')
  if (!v['no-open']) {
    const connected =
      opts.terminal &&
      (await import('../services/control.mjs'))
        .desktopInstances()
        .then((instances) => instances.some((instance) => instance.status.appTabs?.length))
        .catch(() => false)
    if (!connected) openBrowser(app.url)
  }
  if (!app.server) return
  for (const name of ['SIGTERM', 'SIGINT'])
    process.once(name, () => {
      app.server.close(() => process.exit())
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
