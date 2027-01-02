import { findPublication, verifyProduction } from '../../../../tools/sitenera/session.mjs'
import { installWebsite } from '../../../../tools/sitenera/install.mjs'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { cloudSource } from '../../../../tests/fixtures/sitenera-dev.mjs'
import { deployCloud } from '../../../../tools/sitenera/cloud.mjs'
import { cloudTarget } from '../../../../tools/sitenera/project.mjs'
function fixture(t, render = 'ssr') {
  const root = fs.mkdtempSync(join(tmpdir(), 'cf-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const project = 'Demo.sitenera'
  const put = cloudSource(root, project)
  const config = {
    version: 3,
    name: 'Test',
    render,
    cloudflare: {
      accountId: 'a'.repeat(32),
      origin: 'https://cms.example',
      siteId: 'demo',
      workers: {
        ...(render === 'ssr' ? { web: 'demo-web' } : { service: 'demo-service' }),
        admin: 'demo-admin',
      },
    },
  }
  const read = (path) => ({
    text: path.endsWith('/project.json')
      ? JSON.stringify(config)
      : fs.readFileSync(resolve(root, path), 'utf8'),
    revision: 'one',
  })
  const controller = new AbortController()
  const ctx = {
    root,
    signal: controller.signal,
    resources: {
      read,
      exportTexts: (paths) => paths.map(read),
      checkWrites() {},
    },
  }
  const call = (approval, run, role = 'all', openApi, operation = approval ? 'deploy' : 'review') =>
    deployCloud({ project, revision: 'one', operation, approval, role }, ctx, run, openApi)
  return { call, put, config, ctx, controller }
}
for (const render of ['ssg', 'ssr'])
  test('local simulated Worker deployments for ' + render, async (t) => {
    const { call } = fixture(t, render)
    const { approval } = await call()
    assert.deepEqual(await call(approval), {
      completed: [render === 'ssr' ? 'web' : 'service', 'admin'],
    })
  })
test('reject changed source, role substitution, wrong profile and denial', async (t) => {
  const { call, put, ctx, config } = fixture(t)
  const { approval } = await call()
  await assert.rejects(call(approval, undefined, 'admin'), /stale/)
  put('scripts/test.mjs', '// changed')
  await assert.rejects(call(approval), /stale/)
  ctx.resources.checkWrites = () => {
    throw Error('denied')
  }
  await assert.rejects(call(), /denied/)
  ctx.resources.checkWrites = () => {}
  config.cloudflare.workers.web = 'wrong'
  await assert.rejects(call(), /profile/)
  config.cloudflare.workers.service = 'demo-service'
  assert.throws(() => cloudTarget(config))
})
test('build before publishing, isolate receipt failures and clean up', async (t) => {
  const { call } = fixture(t)
  const { approval } = await call()
  let stage
  const log = []
  const result = await call(approval, async (file, args, root, temp, signal, env) => {
    stage = temp
    if (file === 'npm') {
      log.push('build')
      return
    }
    log.push('publish')
    fs.writeFileSync(
      env.WRANGLER_OUTPUT_FILE_PATH,
      JSON.stringify({
        type: 'deploy',
        worker_name: 'demo-web',
        version_id: 'test',
      }),
    )
  })
  assert.deepEqual(log, ['build', 'build', 'publish', 'publish'])
  assert.deepEqual(result, {
    completed: ['web'],
    current: 'admin',
    error: 'receipt',
  })
  assert(!fs.existsSync(stage))
  const failure = await call(approval, () => {
    throw Error('private')
  })
  assert.deepEqual(failure, { completed: [], current: 'web', error: 'build' })
})
test('abort before publication', async (t) => {
  const { call, controller } = fixture(t)
  const { approval } = await call()
  const result = await call(approval, () => controller.abort())
  assert.equal(result.error, 'cancelled')
  assert.deepEqual(result.completed, [])
})

for (const render of ['ssg', 'ssr'])
  test(
    'managed ' + render + ' provisions, binds, initializes and resumes without duplicate resources',
    async (t) => {
      const { call, config, put, ctx } = fixture(t, render)
      config.cloudflare = {
        accountId: 'a'.repeat(32),
        domain: 'north.example',
      }
      const { prefix, workers } = cloudTarget(config)
      const template = {
        d1_databases: [{ binding: 'DB' }],
        kv_namespaces: [{ binding: 'SERVICE_CACHE' }],
        r2_buckets: [{ binding: 'STORAGE' }],
        queues: {
          producers: [
            { binding: 'QUEUE', queue: 'a' },
            { binding: 'QUEUE_DLQ', queue: 'b' },
          ],
          consumers: [{ queue: 'a', dead_letter_queue: 'b' }],
        },
      }
      for (const path of ['wrangler.jsonc', 'wrangler.service.jsonc']) {
        put(
          path,
          process.env.STUDIO_TEST_WEBUNIT
            ? fs.readFileSync(join(process.env.STUDIO_TEST_WEBUNIT, path))
            : JSON.stringify(
                path.includes('service') ? template : { env: { cloudflare: template } },
              ),
        )
      }
      put('wrangler.local.jsonc', 'CUSTOMER')
      let issueRows = []
      const catalog = new Map(),
        writes = [],
        events = []
      let installed = false,
        otherSite = false,
        conflict = false
      const openApi =
        async () =>
        async (path, method = 'GET', body) => {
          const name = path.split('?')[0]
          if (name.endsWith('/deployments'))
            return {
              result: {
                deployments: [{ id: versions.get(name.split('/')[2]) }],
              },
            }
          if (name.endsWith('/settings')) {
            const text = markers.get(name.split('/')[2])
            return {
              result: {
                bindings: text ? [{ name: 'STUDIO_DEPLOYMENT_ID', type: 'plain_text', text }] : [],
              },
            }
          }
          if (name === 'zones')
            return {
              result: [
                {
                  name: 'north.example',
                  id: 'b'.repeat(32),
                  account: { id: config.cloudflare.accountId },
                  status: 'active',
                },
              ],
            }
          if (name.endsWith('/query') && body.sql.includes('SELECT id,entry_epoch'))
            return {
              result: [{ results: [{ id: 'news', entry_epoch: onlineEpoch }] }],
            }
          if (name.endsWith('/query') && body.sql.includes('studio_cms_entry_sync')) {
            assert.equal(body.params[0], 'online')
            assert.match(body.params[1], /^[a-f0-9]{64}$/)
            return { result: [{ results: issueRows }] }
          }
          if (name.endsWith('/query'))
            return {
              result: [
                {
                  results:
                    installed || (otherSite && body.sql.includes('cms_sites'))
                      ? [{ site_id: 'online' }]
                      : [],
                },
              ],
            }
          if (!catalog.has(name)) catalog.set(name, [])
          const rows = catalog.get(name)
          if (method === 'GET') {
            if (conflict && name.endsWith('/dns_records')) return { result: [{ type: 'A' }] }
            if (name.endsWith('/dns_records'))
              return {
                result: rows.filter((row) => path.endsWith('=' + row.name)),
              }
            return { result: name === 'r2/buckets' ? { buckets: rows } : rows }
          }
          writes.push(name)
          const result = {
            ...body,
            id: 'c'.repeat(32),
            uuid: '11111111-2222-4333-8444-555555555555',
          }
          rows.push(result)
          return { result }
        }
      const localPath = 'apps/service/runtime/sqlite/default.sqlite'
      put(localPath, '')
      const sqlite = new DatabaseSync(join(ctx.root, 'Demo.sitenera/source', localPath))
      sqlite.exec(
        "CREATE TABLE cms_sites(id);INSERT INTO cms_sites VALUES('local');CREATE TABLE storage_entries(id,storage_key,entry_kind,object_key,mount_key,logical_path,delivery_path,visibility,asset_type,asset_state,created_at,updated_at,physical_delete_status,deleted_at)",
      )
      sqlite.close()
      ctx.resources.savedBytes = ([path]) => [
        {
          revision: createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
        },
      ]
      const markers = new Map(),
        versions = new Map()
      let staged
      const run = async (file, args, cwd, temp, signal, env) => {
        staged = temp
        if (args.includes('-e')) {
          if (env.STUDIO_LOCAL_DATABASE) {
            assert.equal(env.STUDIO_TARGET_SITE, 'online')
            assert.equal(env.STUDIO_HOST, 'north.example')
            events.push('import')
            return
          }
          events.push('database')
          const cfg = JSON.parse(fs.readFileSync(join(cwd, 'wrangler.local.jsonc'))).env.cloudflare
          assert.equal(cfg.d1_databases[0].database_name, prefix + '-db')
          if (!cfg.queues) return
          assert.equal(cfg.queues.consumers[0].dead_letter_queue, prefix + '-dlq')
          assert.equal(cfg.kv_namespaces[0].id, 'c'.repeat(32))
          assert.equal(cfg.r2_buckets[0].bucket_name, prefix + '-storage')
          assert.equal(
            cfg.vars.SERVICE_ORIGINS,
            'https://north.example,https://admin.north.example',
          )
        } else if (args[0].endsWith('pack-runtime-theme.mjs'))
          assert.equal(args[1], join(temp, 'theme-release'))
        else if (file === 'npm') {
          if (args[1] === 'build:cloudflare:service')
            assert.equal(args.at(-1), join(temp, 'theme-release'))
          events.push('build')
        } else {
          const k = env.WRANGLER_OUTPUT_FILE_PATH.split('/').pop().split('.')[0]
          const profile = JSON.parse(
            fs.readFileSync(
              join(cwd, k === 'admin' ? 'apps/admin/wrangler.jsonc' : 'wrangler.local.jsonc'),
            ),
          )
          versions.set(workers[k], String(events.length))
          markers.set(workers[k], (profile.env?.cloudflare ?? profile).vars?.STUDIO_DEPLOYMENT_ID)
          events.push(k)
          fs.writeFileSync(
            env.WRANGLER_OUTPUT_FILE_PATH,
            JSON.stringify({
              type: 'deploy',
              worker_name: workers[k],
              version_id: 'v',
            }),
          )
        }
      }
      async function deploy(role = 'all') {
        const { approval } = await call(undefined, run, role, openApi)
        return call(approval, run, role, openApi)
      }
      config.site = { id: 'north', url: 'https://north.example' }
      assert.equal((await call(undefined, run, 'all', openApi)).transfer, false)
      assert.equal((await call(undefined, run, 'migrate', openApi)).transfer, true)
      delete config.site
      const reviewed = await call(undefined, run, 'all', openApi)
      assert.equal(reviewed.transfer, true)
      const first = await call(reviewed.approval, run, 'all', openApi)
      assert.equal(first.error, 'install')
      assert.deepEqual(events, [
        'database',
        'build',
        'build',
        render === 'ssr' ? 'web' : 'service',
        'admin',
      ])
      assert(!fs.existsSync(staged))
      const count = writes.length
      otherSite = true
      assert.equal(
        (await call(reviewed.approval, run, 'all', openApi, 'resume')).error,
        'infrastructure',
      )
      otherSite = false
      const setup = {
        siteName: 'North',
        account: 'editor',
        name: 'Editor',
        password: 'Fictional09',
        defaultLocale: 'en',
        defaultCurrency: 'usd',
        siteHost: 'wrong.example',
      }
      const install = (request) =>
        deployCloud(
          {
            project: 'Demo.sitenera',
            revision: 'one',
            operation: 'install',
            role: 'all',
            approval: reviewed.approval,
            setup,
          },
          ctx,
          run,
          openApi,
          request,
        )
      let posts = 0
      assert.equal(
        (await install(async () => Response.json({ data: { installed: true, ops: false } }))).error,
        'setup',
      )
      const resumed = await install(async (url, options) => {
        assert.equal(options.redirect, 'error')
        if (!options.body) return Response.json({ data: { installed: false, ops: false } })
        assert.equal(url, 'https://north.example/_/public/install/setup')
        const body = JSON.parse(options.body)
        assert.equal(body.siteHost, 'north.example')
        assert.equal(body.defaultCurrency, 'USD')
        assert.equal(body.password, setup.password)
        installed = true
        posts++
        return Response.json({ data: { installed: true } })
      })
      assert.equal(posts, 1)
      assert.deepEqual(resumed, { completed: ['migrate'], siteId: 'online' })
      assert.equal(events.filter((x) => x === 'database').length, 1)
      assert.equal(events.at(-1), 'import')
      assert.equal(events.length, 6)
      const retryAccess = () => call(reviewed.approval, run, 'all', openApi, 'reconnect')
      assert.deepEqual(await retryAccess(), {
        completed: [],
        siteId: 'online',
      })
      assert.equal(events.length, 6)
      assert.equal((await deploy('connect')).siteId, 'online')
      assert.equal((await deploy()).siteId, 'online')
      assert.equal(events.filter((x) => x === 'import').length, 2)
      const baseline = {}
      let current = reviewed
      const advance = async (unit, reuse = true) => {
        const result = await deployCloud(
          {
            project: 'Demo.sitenera',
            revision: 'one',
            operation: unit === 'cms' ? 'resume' : 'advance',
            role: 'all',
            runId: crypto.randomUUID(),
            unit: unit === 'cms' ? undefined : unit,
            approval: current.approval,
            previous: reuse && baseline[unit] ? JSON.stringify(baseline[unit]) : undefined,
          },
          ctx,
          run,
          openApi,
        )
        if (result.baseline) baseline[unit] = result.baseline
        return result
      }
      const review = async () => {
        current = await call(undefined, run, 'all', openApi)
      }
      await assert.rejects(advance('unknown'), /invalid/)
      assert.deepEqual((await advance('admin')).completed, ['admin'])
      assert.deepEqual(events.slice(-2), ['build', 'admin'])
      const service = render === 'ssr' ? 'web' : 'service'
      assert.deepEqual((await advance(service)).completed, [service])
      assert.deepEqual((await advance('cms')).completed, ['migrate'])
      const previous = [...events]
      for (const unit of [service, 'admin']) {
        assert.deepEqual((await advance(unit, false)).completed, [unit])
        assert.equal((await advance(unit)).unchanged, true)
      }
      assert.equal((await advance('cms')).unchanged, true)
      assert.deepEqual(events, previous)
      put('apps/admin/src/changed.ts', '// admin')
      await review()
      assert.equal((await advance(service)).unchanged, true)
      assert.equal((await advance('cms')).unchanged, true)
      assert.deepEqual((await advance('admin')).completed, ['admin'])
      assert.deepEqual(events.slice(previous.length), ['build', 'admin'])
      put('apps/service/src/changed.ts', '// service')
      await review()
      assert.equal((await advance('admin')).unchanged, true)
      assert.equal((await advance('cms')).unchanged, true)
      assert.deepEqual((await advance(service)).completed, [service])
      assert.deepEqual(events.slice(previous.length + 2), ['build', service])
      versions.set(workers.admin, 'outside')
      assert.equal((await advance('admin')).unchanged, true)
      put('apps/admin/src/changed.ts', '// both changed')
      await review()
      assert.equal((await advance('admin')).error, 'drift')
      assert.equal(events.length, previous.length + 4)
      const localDb = new DatabaseSync(join(ctx.root, 'Demo.sitenera/source', localPath))
      localDb.exec('CREATE TABLE private_settings(value); INSERT INTO private_settings VALUES(1)')
      localDb.close()
      await review()
      assert.equal((await advance('cms')).unchanged, true)
      assert.equal(events.length, previous.length + 4)
      put('database/migrations/003.sql', 'SELECT 3;')
      await review()
      assert.equal((await advance(service)).unchanged, false)
      assert.equal((await advance(service)).unchanged, true)
      assert.deepEqual(events.slice(previous.length + 4), ['database'])
      const withEntries = new DatabaseSync(join(ctx.root, 'Demo.sitenera/source', localPath))
      withEntries.exec(
        "CREATE TABLE cms_modules(id,key,type,visibility,site_id);INSERT INTO cms_modules VALUES('m','news','model','public','local')",
      )
      withEntries.close()
      await review()
      let onlineEpoch = 1
      const issue = { model: 'news', entry: 'story', field: 'title' }
      issueRows = [{ ...issue, epoch: 4, total: 1 }]
      const shared = await call(undefined, run, 'entries', openApi)
      const choose = (operation, choice, runner) =>
        deployCloud(
          {
            project: 'Demo.sitenera',
            revision: 'one',
            role: 'entries',
            approval: shared.approval,
            operation,
            choice: JSON.stringify(choice),
          },
          ctx,
          runner,
          openApi,
        )
      const comparison = { local: 'Draft', online: 'Published', version: 'c'.repeat(64) }
      const preview = await choose('compare', issue, async (...args) => {
        assert.equal(args[5].STUDIO_SHARED_ENTRIES, '1')
        assert.equal(args[5].STUDIO_ENTRY_ACTION, 'compare')
        assert.deepEqual(JSON.parse(args[6]), issue)
        return JSON.stringify(comparison)
      })
      assert.deepEqual(preview, { comparison })
      const structure = { ...issue, entry: '@entry' }
      const typed = {
        version: comparison.version,
        local: { type: 'text' },
        online: { type: 'number' },
        migration: { online: { items: [{ id: 'story', before: '1', after: 1 }] } },
      }
      assert.deepEqual(await choose('compare', structure, async () => JSON.stringify(typed)), {
        comparison: typed,
      })
      const listing = { history: 'list', side: 'online' }
      const history = [{ id: 'b', field: 'cost' }]
      assert.deepEqual(
        await choose('compare', listing, async (...args) => {
          assert.deepEqual(JSON.parse(args[6]), listing)
          return JSON.stringify(history)
        }),
        { comparison: { history } },
      )
      await assert.rejects(choose('resolve', { ...listing, history: 'restore' }, run), /invalid/)
      await assert.rejects(choose('resolve', { ...issue, mode: 'invalid' }, run), /invalid/)
      const protect = ctx.resources.checkWrites
      ctx.resources.checkWrites = (paths) => {
        if (paths.some((p) => p.path.endsWith('default.sqlite'))) throw Error('denied')
      }
      await assert.rejects(
        choose('resolve', { ...issue, mode: 'local', version: comparison.version }, run),
        /denied/,
      )
      ctx.resources.checkWrites = protect
      const merged = await advance('cms')
      assert.deepEqual(merged.conflicts, { total: 1, fields: [issue] })
      const imports = events.filter((e) => e === 'import').length
      const repeated = await advance('cms')
      assert.deepEqual(repeated.conflicts, merged.conflicts)
      assert.equal(repeated.unchanged, true)
      assert.equal(events.filter((e) => e === 'import').length, imports)
      issueRows[0].epoch++
      await advance('cms')
      assert.equal(events.filter((e) => e === 'import').length, imports + 1)
      issueRows = []
      assert.equal((await advance('cms')).conflicts.total, 0)
      assert.equal((await advance('cms')).unchanged, true)
      onlineEpoch++
      assert.deepEqual((await advance('cms')).completed, ['migrate'])
      put(localPath + '-wal', 'changed')
      await assert.rejects(advance('admin'), /stale/)
      await assert.rejects(retryAccess(), /stale/)
      await assert.rejects(call(reviewed.approval, run, 'all', openApi, 'resume'), /stale/)
      fs.unlinkSync(join(ctx.root, 'Demo.sitenera/source', localPath + '-wal'))
      assert.equal(writes.length, count)
      assert.equal(
        fs.readFileSync(join(ctx.root, 'Demo.sitenera/source/wrangler.local.jsonc'), 'utf8'),
        'CUSTOMER',
      )
      {
        conflict = true
        assert.equal((await deploy()).error, 'infrastructure')
        assert.equal(writes.length, count)
      }
    },
  )

test('local CMS import requires unfiltered snapshots, binds the WAL and rejects role substitution', async (t) => {
  const { call, config, put, ctx } = fixture(t)
  config.cloudflare = { accountId: 'a'.repeat(32), domain: 'north.example' }
  const path = 'apps/service/runtime/sqlite/default.sqlite'
  put(path, '')
  const db = new DatabaseSync(join(ctx.root, 'Demo.sitenera/source', path))
  db.exec(
    "CREATE TABLE cms_sites(id);INSERT INTO cms_sites VALUES('local'); CREATE TABLE storage_entries(id,storage_key,entry_kind,object_key,mount_key,logical_path,delivery_path,visibility,asset_type,asset_state,created_at,updated_at,physical_delete_status,deleted_at)",
  )
  const key = 'default/11111111-2222-4333-8444-555555555555'
  db.prepare(
    "INSERT INTO storage_entries VALUES ('asset','default','file',?,'asset-local','image.png','image.png','public','image','ready','now','now','active',NULL)",
  ).run(key)
  const media =
    'apps/service/runtime/files/objects/' + createHash('sha256').update(key).digest('hex')
  put(media, 'one')
  db.close()
  ctx.resources.savedBytes = () => [null]
  await assert.rejects(call(undefined, undefined, 'migrate'), /unsafe/)
  ctx.resources.savedBytes = ([path]) => (path.endsWith(media) ? [null] : [{ revision: 'db' }])
  await assert.rejects(call(undefined, undefined, 'migrate'), /unsafe/)
  ctx.resources.savedBytes = ([path]) => [
    {
      revision: createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
    },
  ]
  const { approval } = await call(undefined, undefined, 'migrate')
  await assert.rejects(call(approval, undefined, 'connect'), /stale/)
  put(media, 'two')
  await assert.rejects(call(approval, undefined, 'migrate'), /stale/)
  put(media, 'one')
  put(path + '-wal', 'pending')
  await assert.rejects(call(approval, undefined, 'migrate'), /stale/)
})

test('setup stops before submitting to installed, unavailable or operations sites and suppresses response details', async () => {
  const setup = {
    siteName: 'North',
    name: 'Editor',
    account: 'editor',
    password: 'Fictional09',
    defaultLocale: 'en',
    defaultCurrency: 'USD',
  }
  const install = (request) =>
    installWebsite(
      'https://north.example',
      'north.example',
      setup,
      new AbortController().signal,
      request,
    )
  for (const data of [{ installed: true, ops: false }, { installed: false, ops: true }, {}]) {
    let sent = false
    await assert.rejects(
      install(async (_, options) => {
        if (options.body) sent = true
        return Response.json({ data })
      }),
      /^Error: setup$/,
    )
    assert.equal(sent, false)
  }
  await assert.rejects(
    install(async () => {
      throw Error(setup.password)
    }),
    /^Error: setup$/,
  )
  await assert.rejects(
    install(async (_, options) =>
      options.body
        ? Response.json({ error: setup.password }, { status: 409 })
        : Response.json({ data: { installed: false, ops: false } }),
    ),
    /^Error: setup$/,
  )
})

test('Pages recovery matches the exact production run and blocks ambiguous results', async () => {
  const runId = 'a'.repeat(36)
  const row = {
    project_name: 'north',
    environment: 'production',
    url: 'https://north.pages.dev',
    deployment_trigger: {
      metadata: { commit_message: 'Studio ' + runId, branch: 'main' },
    },
    latest_stage: { name: 'deploy', status: 'success' },
  }
  const api = async (path) => ({
    result: path.includes('&page=2&') ? [row] : [],
    result_info: { total_pages: 2 },
  })
  assert.equal(await findPublication(api, 'north', runId), row.url)
  assert.equal(await findPublication(api, 'north', 'b'.repeat(36)), undefined)
  row.latest_stage.status = 'active'
  await assert.rejects(findPublication(api, 'north', runId), /unknown/)
  row.latest_stage.status = 'failure'
  assert.equal(await findPublication(api, 'north', runId), undefined)
})

test('a later production release outside Studio blocks a Pages upload', async () => {
  const runId = 'a'.repeat(36)
  const metadata = { branch: 'main', commit_message: 'Studio ' + runId }
  const api = async () => ({
    result: {
      canonical_deployment: {
        environment: 'production',
        deployment_trigger: { metadata },
      },
    },
  })
  await verifyProduction(api, 'north', runId)
  metadata.commit_message = 'customer upload'
  await assert.rejects(verifyProduction(api, 'north', runId), /drift/)
})
