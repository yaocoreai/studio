import { createHash } from 'node:crypto'
import { installWebsite } from './install.mjs'
import { mediaSnapshot } from './cloud-media.mjs'
import { join, resolve } from 'node:path'
import {
  accountApi,
  prepareImport,
  stageSource,
  provision,
  discover,
  entryConflicts,
  bootstrapKeys,
} from './provision.mjs'
import { databaseTask } from './cloud-database.mjs'
import { lstat, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { prepareSource, runTool, regular } from './source.mjs'
import { identity } from './processes.mjs'
import { cloudTarget, projectModel } from './project.mjs'

const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
async function liveVersion(api, worker) {
  const { result } = await api('workers/scripts/' + worker + '/deployments')
  const version = result?.deployments?.[0]?.id
  check(typeof version === 'string' && version, 'infrastructure')
  return hash(version)
}
const profiles = {
  web: 'wrangler.local.jsonc',
  service: 'wrangler.service.local.jsonc',
  admin: 'apps/admin/wrangler.jsonc',
}
const scripts = {
  web: 'apps/sitenera/scripts/worker/deploy-cloudflare.ts',
  service: 'apps/service/scripts/deploy-cloudflare.mjs',
  admin: 'apps/admin/scripts/deploy-cloudflare.mjs',
}
const active = new Set()
function check(ok, code) {
  if (!ok) throw Error(code)
}
async function profile(root, role, target) {
  const path = profiles[role]
  check((await regular(root, path)) && (await regular(root, scripts[role])), 'profile')
  const text = await readFile(join(root, path), 'utf8')
  const json = text.replace(/"(?:[^"\\]|\\.)*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (s) =>
    s.startsWith('"') ? s : ' ',
  )
  const raw = JSON.parse(json)
  const config = role === 'web' ? raw.env?.cloudflare : raw
  check(
    config?.name === target.workers[role] &&
      [raw.account_id, config.account_id].every(
        (id) => id === undefined || id === target.accountId,
      ),
    'profile',
  )
  if (role === 'web') check(await regular(root, '.env.cloudflare'), 'profile')
  if (role === 'service')
    check(config.vars?.SERVICE_ORIGINS?.split(',')[0].trim() === target.origin, 'profile')
}
export async function deployCloud(
  { project, revision, operation, role, approval, unit, setup, runId, previous, choice },
  ctx,
  run = runTool,
  openApi = accountApi,
  request = fetch,
) {
  check(
    [
      'review',
      'deploy',
      'resume',
      'advance',
      'install',
      'reconnect',
      'compare',
      'resolve',
    ].includes(operation) && process.platform !== 'win32',
    'invalid',
  )
  const source = await prepareSource({ project, revision, operation: 'inspect' }, ctx)
  check(source.state === 'ready', 'prepare')
  const dir = resolve(ctx.root || '', project),
    root = join(dir, 'source')
  const verify = async () => {
    ctx.signal.throwIfAborted()
    const doc = await ctx.resources.read(join(dir, 'project.json'))
    check(doc.revision === revision, 'stale')
    const raw = JSON.parse(doc.text)
    return { target: cloudTarget(raw), connected: projectModel(raw).mode === 'service' }
  }
  const { target, connected } = await verify()
  const managed = !!target.domain
  const connect = managed && role === 'connect'
  const entries = managed && role === 'entries'
  const migrate = entries || (managed && role === 'migrate')
  const action = ['compare', 'resolve'].includes(operation)
  if (action) {
    check(entries && typeof choice === 'string' && Buffer.byteLength(choice) <= 262144, 'invalid')
    const item = JSON.parse(choice)
    if (item.history) {
      check(
        ['local', 'online'].includes(item.side) &&
          (operation === 'compare'
            ? ['list', 'preview'].includes(item.history)
            : item.history === 'restore' &&
              item.backup === true &&
              /^[a-f0-9]{64}$/.test(item.version)) &&
          (item.history === 'list' || /^[a-f0-9-]{36}$/.test(item.id)),
        'invalid',
      )
    } else {
      check(
        [
          item.model,
          ['@model', '@entry', '@module'].includes(item.entry) ? 'structure' : item.entry,
          item.field === '@delete' ? 'delete' : item.field,
        ].every((k) => typeof k === 'string' && /^[a-zA-Z0-9_.-]{1,128}$/.test(k)),
        'invalid',
      )
      if (operation === 'resolve')
        check(
          ['online', 'local', 'manual'].includes(item.mode) && /^[a-f0-9]{64}$/.test(item.version),
          'invalid',
        )
    }
  }
  const local = 'apps/service/runtime/sqlite/default.sqlite'
  const full = managed && role === 'all'
  const resume = ['resume', 'install', 'reconnect'].includes(operation)
  check(!resume || full, 'invalid')
  const inspect = migrate || (full && !connected && (await regular(root, local)))
  const stamp = async () => {
    if (!inspect) return null
    check(await regular(root, local), 'database')
    return Promise.all(
      [local, local + '-wal'].map(async (path) => {
        const stat = await lstat(join(root, path), { bigint: true }).catch((e) => {
          if (e.code !== 'ENOENT') throw e
        })
        if (!stat) return ''
        check(stat.isFile() && stat.nlink === 1n, 'unsafe')
        const [entry] = await ctx.resources.savedBytes([join(root, path)])
        check(entry?.revision, 'unsafe')
        return [entry.revision, stat.ino, stat.size, stat.ctimeNs].join(':')
      }),
    )
  }
  const snapshot = await stamp()
  const inventory = inspect ? await mediaSnapshot(root, local, ctx, entries) : null
  const media = inventory?.media ?? null
  check(!migrate || media, 'database')
  const transfer = media !== null
  check(!entries || inventory?.entryScope, 'database')
  const roles =
    connect || migrate
      ? []
      : Object.keys(profiles).filter((k) => target.workers[k] && (role === 'all' || role === k))
  check(connect || migrate || roles.length, 'invalid')
  const step = operation === 'advance'
  check(!step || (full && roles.includes(unit)), 'invalid')
  const selected = step ? [unit] : roles
  const writable = async () => {
    if (transfer && inventory.entryScope && operation !== 'compare')
      await ctx.resources.checkWrites(
        ['', '-wal', '-shm', '-journal'].map((s) => ({
          path: join(root, local + s),
          remove: false,
        })),
      )
    await ctx.resources.checkWrites(
      (roles.length ? roles : ['database']).map((k) => ({
        path: join(root, 'deploy/cloudflare', k === 'web' ? 'sitenera' : k),
        remove: false,
      })),
    )
  }
  await writable()
  if (roles.includes('service'))
    check(await regular(root, 'apps/sitenera/scripts/pack-runtime-theme.mjs'), 'prepare')
  if (!managed) for (const k of roles) await profile(root, k, target)
  const componentHashes = () =>
    Object.fromEntries(
      ['admin', 'backend', 'shared', 'web', 'service', 'schema'].map((name) => [
        name,
        createHash('sha256'),
      ]),
    )
  const fingerprint = (components = componentHashes()) =>
    identity(
      root,
      'cloud',
      revision,
      [source.approval, role, roles, target, snapshot, inventory],
      components,
    )
  const components = componentHashes()
  const token = await fingerprint(components)
  const parts = Object.fromEntries(
    Object.entries(components).map(([key, value]) => [key, value.digest('hex')]),
  )
  const schema = parts.schema
  const content = hash([inventory?.content, media, inventory?.entryScope, 'model-sync-1'])
  const workerHash = (key) =>
    hash([
      key,
      target.accountId,
      target.domain,
      target.workers[key],
      source.hash,
      parts.shared,
      key === 'admin' ? parts.admin : [parts.backend, parts[key], !!target.workers.admin],
    ])
  const baseline = previous ? JSON.parse(previous) : null
  check(
    !baseline ||
      (typeof baseline === 'object' &&
        Object.values(baseline).every((v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v))),
    'invalid',
  )
  if (operation === 'review') return { approval: token, roles, transfer, ...target }
  check(token === approval, 'stale')
  check(
    runId === undefined || (full && typeof runId === 'string' && /^[0-9a-f-]{36}$/.test(runId)),
    'invalid',
  )
  const receipt = step ? workerHash(unit) : resume && transfer ? hash([content, runId]) : undefined
  const incremental = !!runId && (step || resume)
  let before
  const lock = managed ? target.accountId + '/' + target.domain : root
  check(!active.has(lock), 'busy')
  active.add(lock)
  const completed = []
  let stage,
    phase = 'build',
    current
  try {
    stage = await mkdtemp(join(tmpdir(), 'studio-cf-'))
    const env = {
      CLOUDFLARE_DEPLOY_ORIGIN: target.origin,
      ASTRO_TELEMETRY_DISABLED: '1',
      WRANGLER_SEND_METRICS: 'false',
    }
    let cwd = root,
      api
    const remote = {
      HOME: process.env.HOME,
      CLOUDFLARE_ACCOUNT_ID: target.accountId,
    }
    async function database(siteId) {
      phase = 'database'
      await verify()
      await writable()
      check(JSON.stringify(await stamp()) === JSON.stringify(snapshot), 'stale')
      if (siteId) {
        await writeFile(join(stage, 'media.json'), JSON.stringify(media), {
          mode: 0o600,
          flag: 'wx',
        })
      }
      const output = await run(
        process.execPath,
        [
          '--import',
          './apps/sitenera/tests/register-alias.mjs',
          '--input-type=module',
          '-e',
          databaseTask,
        ],
        cwd,
        stage,
        ctx.signal,
        {
          ...env,
          ...remote,
          ...(siteId && {
            ...(entries && { STUDIO_SHARED_ENTRIES: '1' }),
            ...(action && { STUDIO_ENTRY_ACTION: operation }),
            STUDIO_LOCAL_DATABASE: join(root, local),
            STUDIO_MEDIA: join(stage, 'media.json'),
            STUDIO_OBJECTS: join(root, 'apps/service/runtime/files/objects'),
            STUDIO_TARGET_SITE: siteId,
            ...(receipt && { STUDIO_IMPORT_ID: receipt }),
            STUDIO_HOST: target.domain,
          }),
        },
        action ? choice : undefined,
      )
      await verify()
      if (operation === 'compare') {
        if (JSON.parse(choice).history) return { history: JSON.parse(output) }
        const { local, online, version, migration } = JSON.parse(output)
        check(
          typeof version === 'string' &&
            /^[a-f0-9]{64}$/.test(version) &&
            local !== undefined &&
            online !== undefined,
          'database',
        )
        return { local, online, version, ...(migration && { migration }) }
      }
    }
    async function finish() {
      current = undefined
      phase = 'infrastructure'
      let siteId
      await verify()
      try {
        siteId = await discover(api, target)
      } catch (error) {
        if (error.message !== 'install' || operation !== 'install') throw error
        phase = 'setup'
        await writable()
        await verify()
        await installWebsite(target.origin, target.domain, setup, ctx.signal, request)
        siteId = await discover(api, target)
      }
      let issues
      const readIssues = async () => {
        if (inventory?.entryScope)
          issues = await entryConflicts(api, target, siteId, inventory.entryScope)
      }
      const report = () =>
        issues
          ? {
              conflicts: {
                total: issues.total,
                fields: issues.fields.map(({ model, entry, field }) => ({
                  model,
                  entry,
                  field,
                })),
              },
            }
          : {}
      if (transfer && operation === 'reconnect') await readIssues()
      if (transfer && operation !== 'reconnect') {
        if (incremental && baseline?.site === hash(siteId) && baseline.content === content) {
          await readIssues()
          if (!issues || baseline.pending === hash(issues))
            return { completed, siteId, unchanged: true, ...report() }
        }
        phase = 'database'
        if (resume || migrate) {
          check((await fingerprint()) === token, 'stale')
          cwd = await stageSource(root, stage)
          await prepareImport(api, cwd, target, Object.keys(media).length > 0)
        }
        const comparison = await database(siteId)
        if (comparison) return { comparison }
        await readIssues()
        completed.push('migrate')
      }
      return {
        completed,
        siteId,
        ...report(),
        ...(incremental &&
          completed.includes('migrate') && {
            baseline: {
              site: hash(siteId),
              content,
              ...(issues && { pending: hash(issues) }),
            },
          }),
      }
    }
    if (managed) {
      phase = 'infrastructure'
      await verify()
      api = await openApi(root, stage, target, ctx.signal)
      if (connect || migrate || resume) return await finish()
      if (step) {
        const worker = target.workers[unit]
        const { result } = await api('workers/scripts/' + worker + '/settings')
        check(Array.isArray(result?.bindings), 'infrastructure')
        const marker = result.bindings.find(
          (b) => b.name === 'STUDIO_DEPLOYMENT_ID' && b.type === 'plain_text',
        )?.text
        before = marker ? await liveVersion(api, worker) : undefined
        if (
          baseline &&
          before &&
          baseline.version !== before &&
          baseline.worker === receipt &&
          (unit === 'admin' || baseline.schema === schema)
        ) {
          // Leave an independently deployed Worker alone without adopting its version.
          return { completed: [unit], unchanged: true }
        }
        if (
          baseline &&
          baseline.version !== before &&
          (marker !== receipt || baseline.worker === receipt)
        )
          throw Error('drift')
        if (marker === receipt) {
          await verify()
          if (unit !== 'admin' && baseline?.schema !== schema) {
            await writable()
            if (baseline) {
              cwd = await stageSource(root, stage)
              await prepareImport(api, cwd, target)
              await database()
            }
            await bootstrapKeys(api, worker)
          }
          const version = await liveVersion(api, worker)
          if (baseline && baseline.version !== version && baseline.worker === receipt)
            throw Error('drift')
          return {
            completed: [unit],
            unchanged: unit === 'admin' || baseline?.schema === schema,
            baseline: { worker: receipt, version, schema },
          }
        }
      }
      cwd = await stageSource(root, stage)
      await verify()
      Object.assign(env, await provision(api, cwd, target, selected, receipt))
      for (const unit of selected) await profile(cwd, unit, target)
      if (selected.some((k) => k !== 'admin') && (!step || baseline?.schema !== schema))
        await database()
      phase = 'build'
    }
    for (const k of selected) {
      current = k
      await verify()
      const releaseDir = join(stage, 'theme-release')
      if (k === 'service') {
        await run(
          process.execPath,
          ['apps/sitenera/scripts/pack-runtime-theme.mjs', releaseDir],
          cwd,
          stage,
          ctx.signal,
          env,
        )
        await verify()
      }
      await run(
        'npm',
        [
          'run',
          k === 'service' ? 'build:cloudflare:service' : 'build:cloudflare',
          ...(k === 'admin'
            ? ['--prefix', 'apps/admin']
            : k === 'service'
              ? ['--', releaseDir]
              : []),
        ],
        cwd,
        stage,
        ctx.signal,
        env,
      )
    }
    for (const k of selected) {
      current = k
      phase = 'publish'
      await verify()
      await writable()
      await profile(cwd, k, target)
      if (step && before) check((await liveVersion(api, target.workers[k])) === before, 'drift')
      const output = join(stage, k + '.jsonl')
      const args =
        k === 'web'
          ? [
              '--env-file=.env.cloudflare',
              '--env-file-if-exists=.env.cloudflare.local',
              '--import',
              './apps/sitenera/tests/register-alias.mjs',
            ]
          : []
      await run(process.execPath, [...args, scripts[k]], cwd, stage, ctx.signal, {
        ...env,
        ...(k === 'web' && { CLOUDFLARE_ENV: 'cloudflare' }),
        HOME: process.env.HOME,
        CLOUDFLARE_ACCOUNT_ID: target.accountId,
        WRANGLER_OUTPUT_FILE_PATH: output,
      })
      phase = 'receipt'
      const rows = (await readFile(output, 'utf8'))
        .trim()
        .split(/\r?\n/)
        .map((s) => JSON.parse(s))
        .filter((r) => r.type === 'deploy')
      check(
        rows.length === 1 &&
          rows[0].worker_name === target.workers[k] &&
          typeof rows[0].version_id === 'string' &&
          rows[0].version_id,
        'receipt',
      )
      completed.push(k)
      if (managed && k !== 'admin') {
        phase = 'infrastructure'
        await bootstrapKeys(api, target.workers[k])
      }
    }
    await verify()
    if (managed && !step) return await finish()
    if (step)
      return {
        completed,
        baseline: {
          worker: receipt,
          schema,
          version: await liveVersion(api, target.workers[unit]),
        },
      }
    return { completed }
  } catch (e) {
    return {
      completed,
      current,
      error: ctx.signal.aborted
        ? 'cancelled'
        : ['stale', 'install', 'infrastructure', 'drift'].includes(e.message)
          ? e.message
          : phase,
    }
  } finally {
    active.delete(lock)
    if (stage) await rm(stage, { recursive: true, force: true })
  }
}
