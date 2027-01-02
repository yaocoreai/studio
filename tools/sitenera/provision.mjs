import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { cp, lstat, readFile, symlink, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative } from 'node:path'
import { randomBytes } from 'node:crypto'

function check(ok) {
  if (!ok) throw Error('infrastructure')
}

// Called only inside the reviewed native task. Never return authentication data to the view.
export async function accountApi(root, stage, target, signal) {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [join(root, 'node_modules/wrangler/bin/wrangler.js'), 'auth', 'token', '--json'],
    {
      cwd: stage,
      signal,
      timeout: 30000,
      env: {
        HOME: process.env.HOME,
        TMPDIR: stage,
        PATH: dirname(process.execPath) + ':/usr/bin:/bin',
        WRANGLER_SEND_METRICS: 'false',
        CI: 'true',
      },
    },
  )
  const { token } = JSON.parse(stdout)
  check(typeof token === 'string' && token)
  return async (path, method = 'GET', body) => {
    const url =
      'https://api.cloudflare.com/client/v4/' +
      (/^zones[?\/]/.test(path) ? '' : 'accounts/' + target.accountId + '/') +
      path
    const response = await fetch(url, {
      method,
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
      headers: {
        authorization: 'Bearer ' + token,
        'content-type': 'application/json',
      },
      body: body && JSON.stringify(body),
    })
    if (
      response.status === 404 &&
      method === 'GET' &&
      /^workers\/scripts\/[a-z0-9-]+\/settings$/.test(path)
    ) {
      const missing = await response.json()
      if (missing.errors?.some((e) => e.code === 10007)) return { result: { bindings: [] } }
    }
    check(response.ok)
    const data = await response.json()
    check(data.success === true)
    return data
  }
}

async function list(api, path) {
  const rows = []
  for (let page = 1; page <= 200; page++) {
    const { result, result_info: info } = await api(
      path + (path.includes('?') ? '&' : '?') + 'page=' + page + '&per_page=50',
    )
    check(Array.isArray(result))
    rows.push(...result)
    if (info?.total_pages !== undefined ? page >= info.total_pages : result.length < 50) return rows
  }
  throw Error('infrastructure')
}
async function ensure(api, path, field, name, create) {
  const candidates = (await list(api, path)).filter((row) => row[field] === name)
  check(candidates.length <= 1)
  if (candidates.length) return candidates[0]
  const { result } = await api(path, 'POST', create)
  check(result?.[field] === name)
  return result
}
async function zone(api, { accountId, domain }) {
  const parts = domain.split('.')
  while (parts.length > 1) {
    const name = parts.join('.')
    const rows = (await api('zones?account.id=' + accountId + '&name=' + name)).result
    if (rows.length) {
      check(
        rows.length === 1 &&
          rows[0].name === name &&
          rows[0].status === 'active' &&
          rows[0].account.id === accountId,
      )
      return rows[0]
    }
    parts.shift()
  }
  throw Error('infrastructure')
}
async function database(api, prefix) {
  const rows = (await list(api, 'd1/database')).filter((r) => r.name === prefix + '-db')
  check(rows.length === 1 && /^[a-f0-9-]{36}$/.test(rows[0].uuid))
  return rows[0]
}
export async function prepareImport(api, root, { prefix, accountId }, media = false) {
  const db = await database(api, prefix)
  const namespaces = (await list(api, 'storage/kv/namespaces')).filter(
    (row) => row.title === prefix + '-cache',
  )
  check(namespaces.length === 1 && /^[a-f0-9]{32}$/.test(namespaces[0].id))
  await writeFile(
    join(root, 'wrangler.local.jsonc'),
    JSON.stringify({
      compatibility_date: '2025-01-01',
      env: {
        cloudflare: {
          account_id: accountId,
          name: prefix,
          kv_namespaces: [{ binding: 'SERVICE_CACHE', id: namespaces[0].id }],
          ...(media && {
            r2_buckets: [{ binding: 'STORAGE', bucket_name: prefix + '-storage' }],
          }),
          d1_databases: [{ binding: 'DB', database_name: db.name, database_id: db.uuid }],
        },
      },
    }),
    { flag: 'wx' },
  )
}
export const entryConflictQuery = `WITH scope(site,source) AS (VALUES(?,?)), conflicts AS (
  SELECT coalesce(m.logical_key,m.key) AS model,s.entry_id AS entry,f.value AS field,
  m.entry_epoch AS epoch
  FROM studio_cms_entry_sync s JOIN cms_modules m ON m.id=s.module_id AND m.site_id=s.site_id
  LEFT JOIN cms_site_entries e ON e.entry_id=s.entry_id AND e.site_id=s.site_id
  JOIN json_each(s.conflicts_json) f
  WHERE s.site_id=(SELECT site FROM scope) AND s.source_hash=(SELECT source FROM scope) AND m.visibility='public' AND s.conflicts_json<>'[]'
  AND (e.entry_id IS NOT NULL OR f.value='@delete')
  UNION ALL SELECT s.logical,substr(f.value,1,instr(f.value,':')-1),substr(f.value,instr(f.value,':')+1),0
  FROM studio_cms_schema_sync s JOIN json_each(s.issues_json) f
  WHERE s.site_id=(SELECT site FROM scope) AND s.source_hash=(SELECT source FROM scope)
  ) SELECT *,count(*) OVER() AS total FROM conflicts ORDER BY model,entry,field LIMIT 50`
export async function entryConflicts(api, { prefix }, site, scope) {
  const db = await database(api, prefix)
  const { result } = await api('d1/database/' + db.uuid + '/query', 'POST', {
    sql: entryConflictQuery,
    params: [site, scope],
  })
  const rows = result[0]?.results
  check(Array.isArray(rows) && rows.length <= 50)
  const total = rows[0]?.total ?? 0
  check(Number.isSafeInteger(total) && total >= rows.length)
  const fields = rows.map(({ model, entry, field, epoch }) => {
    check(
      [
        model,
        ['@model', '@entry', '@module'].includes(entry) ? 'structure' : entry,
        field === '@delete' ? 'delete' : field,
      ].every((s) => typeof s === 'string' && /^[a-zA-Z0-9_.-]{1,128}$/.test(s)) &&
        Number.isSafeInteger(epoch),
    )
    return { model, entry, field, epoch }
  })
  const epochs = await api('d1/database/' + db.uuid + '/query', 'POST', {
    sql: "SELECT id,entry_epoch,revision FROM cms_modules WHERE site_id=? AND type='model' AND visibility='public' ORDER BY id",
    params: [site],
  })
  const versions = epochs.result[0]?.results
  check(
    Array.isArray(versions) &&
      versions.every((v) => typeof v.id === 'string' && Number.isSafeInteger(v.entry_epoch)),
  )
  return { total, fields, versions }
}

export async function discover(api, { prefix, domain }) {
  const db = await database(api, prefix)
  const { result } = await api('d1/database/' + db.uuid + '/query', 'POST', {
    sql: 'SELECT site_id FROM cms_domains WHERE host = ? LIMIT 2',
    params: [domain],
  })
  const sites = result[0]?.results
  if (sites?.length === 0) {
    const state = await api('d1/database/' + db.uuid + '/query', 'POST', {
      sql: 'SELECT 1 FROM cms_sites LIMIT 1',
      params: [],
    })
    check(state.result[0]?.results?.length === 0)
    throw Error('install')
  }
  check(sites?.length === 1 && /^[a-zA-Z0-9_-]{1,128}$/.test(sites[0].site_id))
  return sites[0].site_id
}

export async function stageSource(root, stage) {
  const dest = join(stage, 'source')
  const links = []
  await cp(root, dest, {
    recursive: true,
    filter: async (path) => {
      if (path === root) return true
      const name = basename(path),
        rel = relative(root, path)
      if (
        ['.git', '.wrangler', '.astro', '.vite', 'dist', 'coverage'].includes(name) ||
        rel === 'deploy' ||
        rel === 'apps/service/runtime' ||
        name.startsWith('.env') ||
        name.startsWith('.dev.vars') ||
        name.endsWith('.local.jsonc')
      )
        return false
      const stat = await lstat(path)
      check(stat.isDirectory() || stat.isFile())
      if (name === 'node_modules') {
        links.push(rel)
        return false
      }
      return true
    },
  })
  for (const rel of links) await symlink(join(root, rel), join(dest, rel), 'dir')
  return dest
}
export async function provision(api, root, target, roles, receipt) {
  const { prefix, domain, origin, accountId, workers } = target
  const zoneRecord = await zone(api, target),
    zoneName = zoneRecord.name
  const service = roles.includes('service'),
    web = roles.includes('web')
  const origins = [origin, ...(workers.admin ? ['https://admin.' + domain] : [])].join(',')
  const env = {
    SERVICE_ORIGINS: origins,
    ADMIN_SKIP_LOGIN: 'false',
    APP_NAME: domain,
    TELEMETRY_ACCOUNT_ID: accountId,
  }
  const read = async (path) =>
    JSON.parse(
      (await readFile(join(root, path), 'utf8')).replace(
        /"(?:[^"\\]|\\.)*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
        (s) => (s.startsWith('"') ? s : ' '),
      ),
    )
  const save = (path, value) => writeFile(join(root, path), JSON.stringify(value), { mode: 0o600 })
  check(/^[a-f0-9]{32}$/.test(zoneRecord.id))
  const dns = 'zones/' + zoneRecord.id + '/dns_records'
  for (const role of roles) {
    const host = role === 'admin' ? 'admin.' + domain : domain
    if (role === 'service') {
      const routes = (await api('zones/' + zoneRecord.id + '/workers/routes')).result
      check(
        !routes.some(
          (row) =>
            [host + '/_/*', 'https://' + host + '/_/*'].includes(row.pattern) &&
            row.script !== workers.service,
        ),
      )
      continue
    }
    const existing = (await api('workers/domains?hostname=' + host)).result.filter(
      (row) => row.hostname === host,
    )
    check(existing.every((row) => row.service === workers[role]))
    if (!existing.length)
      check(
        !(await api(dns + '?name=' + host)).result.some((row) =>
          ['A', 'AAAA', 'CNAME'].includes(row.type),
        ),
      )
  }
  const route = (pattern) => ({ pattern, custom_domain: true })
  if (roles.includes('admin')) {
    const admin = await read('apps/admin/wrangler.jsonc')
    await save('apps/admin/wrangler.jsonc', {
      ...admin,
      name: workers.admin,
      ...(receipt && {
        vars: { ...admin.vars, STUDIO_DEPLOYMENT_ID: receipt },
      }),
      account_id: accountId,
      routes: [route('admin.' + domain)],
    })
  }
  if (!service && !web) return env
  if (service) {
    const name = prefix + '-pages'
    const path = 'pages/projects/' + name + '/domains'
    const records = (await api(dns + '?name=' + domain)).result.filter((row) =>
      ['A', 'AAAA', 'CNAME'].includes(row.type),
    )
    check(
      records.every(
        (row) => row.type === 'CNAME' && row.content === name + '.pages.dev' && row.proxied,
      ),
    )
    const project = await ensure(api, 'pages/projects', 'name', name, {
      name,
      production_branch: 'main',
    })
    check(project.production_branch === 'main' && !project.source)
    if (!(await list(api, path)).some((row) => row.name === domain))
      await api(path, 'POST', { name: domain })
    if (!records.length)
      await api(dns, 'POST', {
        name: domain,
        type: 'CNAME',
        content: name + '.pages.dev',
        proxied: true,
      })
  }
  const raw = await read(service ? 'wrangler.service.jsonc' : 'wrangler.jsonc')
  const config = service ? raw : raw.env.cloudflare
  check(
    config.d1_databases.length === 1 &&
      config.d1_databases[0].binding === 'DB' &&
      config.kv_namespaces.length === 1 &&
      config.kv_namespaces[0].binding === 'SERVICE_CACHE',
  )
  const db = await ensure(api, 'd1/database', 'name', prefix + '-db', {
    name: prefix + '-db',
  })
  const kv = await ensure(api, 'storage/kv/namespaces', 'title', prefix + '-cache', {
    title: prefix + '-cache',
  })
  check(/^[a-f0-9-]{36}$/.test(db.uuid) && /^[a-f0-9]{32}$/.test(kv.id))
  Object.assign(config.d1_databases[0], {
    database_id: db.uuid,
    database_name: db.name,
  })
  config.kv_namespaces[0].id = kv.id
  for (const bucket of config.r2_buckets) {
    check(['STORAGE', 'TELEMETRY_HISTORY'].includes(bucket.binding))
    const name = prefix + (bucket.binding === 'STORAGE' ? '-storage' : '-history')
    const { result } = await api('r2/buckets?name_contains=' + name)
    if (!result.buckets.some((b) => b.name === name))
      check((await api('r2/buckets', 'POST', { name })).result.name === name)
    bucket.bucket_name = name
    if (bucket.binding === 'STORAGE')
      Object.assign(env, {
        S3_ENDPOINT: 'https://' + accountId + '.r2.cloudflarestorage.com',
        S3_BUCKET: name,
        S3_REGION: 'auto',
        S3_FORCE_PATH_STYLE: 'true',
      })
  }
  const queues = new Map()
  for (const row of config.queues.producers) {
    check(['QUEUE', 'QUEUE_DLQ'].includes(row.binding))
    const name = prefix + (row.binding === 'QUEUE' ? '-jobs' : '-dlq')
    await ensure(api, 'queues', 'queue_name', name, { queue_name: name })
    queues.set(row.queue, name)
    row.queue = name
  }
  for (const consumer of config.queues.consumers) {
    check(queues.has(consumer.queue) && queues.has(consumer.dead_letter_queue))
    consumer.queue = queues.get(consumer.queue)
    consumer.dead_letter_queue = queues.get(consumer.dead_letter_queue)
  }
  Object.assign(config, {
    account_id: accountId,
    name: web ? workers.web : workers.service,
    workers_dev: false,
    preview_urls: false,
    vars: {
      ...config.vars,
      ...env,
      NODE_ENV: 'production',
      ...(receipt && { STUDIO_DEPLOYMENT_ID: receipt }),
    },
    routes: web ? [route(domain)] : [{ pattern: domain + '/_/*', zone_name: zoneName }],
  })
  await save(
    'wrangler.local.jsonc',
    service
      ? {
          compatibility_date: config.compatibility_date,
          env: { cloudflare: config },
        }
      : raw,
  )
  if (service) await save('wrangler.service.local.jsonc', config)
  else await writeFile(join(root, '.env.cloudflare'), '', { flag: 'wx' })
  return env
}

export async function bootstrapKeys(api, name) {
  const path = 'workers/scripts/' + name + '/secrets'
  const { result } = await api(path)
  for (const key of ['APP_KEY', 'THEME_KEY']) {
    if (!result.some((s) => s.name === key))
      await api(path, 'PUT', {
        name: key,
        type: 'secret_text',
        text: randomBytes(48).toString('hex'),
      })
  }
}
