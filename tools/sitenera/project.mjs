// Translate the on-disk descriptor at the SDK boundary. Opening never migrates a project.
function check(value) {
  if (!value) throw Error('INVALID_CONFIGURATION')
}
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const object = (v) => v && typeof v === 'object' && !Array.isArray(v)
const fields = (v, allowed) => check(object(v) && Object.keys(v).every((k) => allowed.includes(k)))
function origin(url) {
  check(
    typeof url === 'string' &&
      url.startsWith('https://') &&
      new URL(url).origin === url &&
      !new URL(url).port,
  )
  return url
}
export function projectModel(raw) {
  check(object(raw))
  if (raw.version === 2) {
    check(['setup', 'static', 'service'].includes(raw.mode))
    if (raw.mode === 'service') {
      fields(raw, ['version', 'mode', 'siteId', 'url', 'ssgTheme', 'git', 'cloudflare'])
      origin(raw.url)
      check(typeof raw.siteId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(raw.siteId))
      if (raw.ssgTheme !== undefined)
        check(typeof raw.ssgTheme === 'string' && slug.test(raw.ssgTheme))
    }
    return raw
  }
  fields(raw, [
    'version',
    'name',
    'site',
    'theme',
    'service',
    'content',
    'source',
    'render',
    'admin',
    'git',
    'cloudflare',
  ])
  check(raw.version === 3)
  if (raw.name !== undefined)
    check(typeof raw.name === 'string' && raw.name.trim() && raw.name.length <= 160)
  if (raw.theme !== undefined) check(typeof raw.theme === 'string' && slug.test(raw.theme))
  if (raw.render !== undefined) check(['ssg', 'ssr'].includes(raw.render))
  if (raw.content !== undefined) check(['local', 'service'].includes(raw.content))
  if (raw.source !== undefined) validateSource(raw.source)
  if (raw.site !== undefined) {
    fields(raw.site, ['url', 'id'])
    if (raw.site.url !== undefined) origin(raw.site.url)
  }
  for (const endpoint of [raw.service, raw.admin]) {
    if (endpoint === undefined) continue
    fields(endpoint, endpoint === raw.service ? ['url', 'siteId', 'mode'] : ['url', 'mode'])
    if (endpoint.mode === 'local') check(!endpoint.url)
    else {
      check(!endpoint.mode || endpoint.mode === 'remote')
      origin(endpoint.url)
    }
  }
  const id = raw.site?.id ?? raw.service?.siteId
  if (id !== undefined) check(typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id))
  if (raw.site?.id && raw.service?.siteId) check(raw.site.id === raw.service.siteId)
  const url = raw.service?.mode === 'local' ? undefined : (raw.service?.url ?? raw.site?.url)
  const common = { version: 2, git: raw.git, cloudflare: raw.cloudflare }
  if (raw.content !== 'local' && url && id)
    return { ...common, mode: 'service', siteId: id, url, ssgTheme: raw.theme }
  if (raw.service?.mode !== 'local' && (raw.content === 'service' || (!raw.theme && !raw.name)))
    return { version: 2, mode: 'setup' }
  return { ...common, mode: 'static', theme: raw.theme ?? 'linen' }
}
export function connectionDescriptor(raw, url, siteId) {
  const old = projectModel(raw)
  const unchanged = old.mode === 'service' && old.siteId === siteId && old.url === url
  if (unchanged) return raw
  const next = {
    version: 3,
    site: { id: siteId },
    service: { url },
    content: 'service',
    ...(raw.source && { source: raw.source }),
  }
  projectModel(next)
  return next
}

export const officialSource = 'https://github.com/yaocoreai/sitenera.git'
export function validateSource(source) {
  fields(source, ['repository', 'ref'])
  const { repository, ref } = source
  check(
    typeof repository === 'string' &&
      repository.length <= 2048 &&
      /^https:\/\/[^\s\\?#]+$/.test(repository),
  )
  const repo = new URL(repository)
  check(!repo.username && !repo.password && repo.pathname !== '/' && !repo.host.includes('@'))
  if (ref !== undefined)
    check(
      typeof ref === 'string' &&
        /^[\w][\w./-]{0,199}$/.test(ref) &&
        !ref.includes('..') &&
        !ref.includes('//') &&
        !ref.endsWith('/'),
    )
  return { repository, ref }
}

export function cloudTarget(raw) {
  projectModel(raw)
  check(raw.version === 3)
  const {
    workers,
    accountId,
    origin: url,
    siteId = raw.site?.id ?? raw.service?.siteId,
  } = raw.cloudflare ?? {}
  if (!workers && raw.cloudflare?.domain) {
    const domain = raw.cloudflare.domain
    check(typeof accountId === 'string' && /^[a-f0-9]{32}$/.test(accountId))
    check(
      typeof domain === 'string' &&
        domain.length <= 240 &&
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain),
    )
    check(!url || url === 'https://' + domain)
    let hash = 2166136261
    for (const c of domain) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619)
    const prefix =
      'sn-' +
      domain.replace(/[.-]+/g, '-').slice(0, 27).replace(/-+$/, '') +
      '-' +
      (hash >>> 0).toString(16)
    const ssr = raw.render === 'ssr'
    const pages = raw.cloudflare.pages
    if (!ssr && pages)
      check(
        pages.project === prefix + '-pages' && pages.branch === 'main' && pages.mode === 'direct',
      )
    return {
      accountId,
      domain,
      prefix,
      origin: 'https://' + domain,
      siteId: '',
      workers: {
        ...(ssr ? { web: prefix + '-web' } : { service: prefix + '-api' }),
        ...(raw.admin?.mode !== 'remote' && !raw.admin?.url && { admin: prefix + '-admin' }),
      },
    }
  }
  fields(workers, ['web', 'service', 'admin'])
  const names = Object.values(workers)
  check(
    names.length &&
      new Set(names).size === names.length &&
      names.every((name) => typeof name === 'string' && name.length <= 63 && slug.test(name)),
  )
  check(typeof accountId === 'string' && /^[a-f0-9]{32}$/.test(accountId))
  check(!(workers.web && (workers.service || raw.render !== 'ssr')))
  check(!(workers.service && raw.render === 'ssr'))
  check(typeof siteId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(siteId))
  return { workers, accountId, origin: origin(url), siteId }
}
