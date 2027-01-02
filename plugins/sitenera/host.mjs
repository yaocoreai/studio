import { imageName } from '@sitenera/studio-runtime/images'
import { uploadSelectedMedia } from './image-upload.mjs'
import { parseSync, syncScope } from '@sitenera/studio-runtime/sync'
import { assetName, themeAsset } from './assets.mjs'
const sections = {
  overview: 'Overview',
  general: 'General',
  resources: 'Resources',
  data: 'Data',
  pages: 'Pages',
  themes: 'Themes',
}
const safe = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
async function localList({ uri, cursor }, ctx) {
  if (!uri.startsWith('studio://sitenera/') || /[?#]/.test(uri)) throw Error('INVALID_URI')
  const parts = uri.slice('studio://sitenera/'.length).split('/')
  const i = parts.findLastIndex((p) => p.endsWith('.sitenera'))
  if (i < 0) throw Error('INVALID_URI')
  const base = 'studio://sitenera/' + parts.slice(0, i + 1).join('/')
  const tail = parts.slice(i + 1)
  if (tail.length > 2 || tail.some((k) => !safe.test(k))) throw Error('INVALID_URI')
  const [section, group] = tail
  const rows = []
  const add = (id, label, expandable = false) =>
    rows.push({ id, label, uri: uri + '/' + id, expandable, openable: true })
  if (!section) {
    for (const [id, label] of Object.entries(sections)) add(id, label, id !== 'overview')
  } else if (!group && section === 'general') {
    add('site', 'Site')
    add('manifest', 'Manifest')
    add('seo', 'SEO')
  } else if (!group && section === 'resources') {
    return { items: [] }
  } else if (section === 'themes' && group) {
    for (const key of ['canvas', 'sections', 'templates', 'source'])
      add(key, key[0].toUpperCase() + key.slice(1))
  } else if (['pages', 'data', 'themes'].includes(section) && (!group || section === 'pages')) {
    const files = await ctx.project.list(base, tail.join('/'))
    for (const f of files) {
      if (section === 'data') {
        const name = f.name.replace(/\.json$/, '')
        if (!f.dir && name !== f.name && safe.test(name)) add(name, name)
      } else if (f.dir && safe.test(f.name)) add(f.name, f.name, !group)
    }
  } else throw Error('INVALID_URI')
  const start = Number(cursor ?? 0)
  if (!Number.isSafeInteger(start) || start < 0 || start > rows.length)
    throw Error('INVALID_CURSOR')
  return {
    items: rows.slice(start, start + 200),
    ...(start + 200 < rows.length ? { nextCursor: String(start + 200) } : {}),
  }
}

// A view opens one short lease per project. No credential or CMS body is retained.
const leases = new Map()
let sequence = 0
const identifier = /^[a-zA-Z0-9_-]{1,128}$/
function check(ok) {
  if (!ok) throw Error('RESOURCE_UNAVAILABLE')
}
function release(lease) {
  leases.delete(lease.uri)
  lease.reads.clear()
}
export function deactivate() {
  for (const lease of leases.values()) release(lease)
}
function share(input) {
  const { uri, mode, session, base, siteId, locale, revision } = input
  const current = leases.get(uri)
  if (mode === 'pulse') {
    check(current && current.session === session)
    current.seen = Date.now()
    return true
  }
  if (mode === 'off') {
    if (current?.session === session) release(current)
    return true
  }
  check(
    (input.delivery === undefined || /^[a-f0-9-]{36}$/.test(input.delivery)) &&
      (['preview', 'preview-write'].includes(mode)
        ? input.delivery && siteId === 'local'
        : ['read', 'write'].includes(mode) && /^https:\/\/[a-z0-9.-]+\/_\/admin\/$/.test(base)) &&
      identifier.test(session) &&
      uri.endsWith('.sitenera') &&
      siteId &&
      identifier.test(siteId) &&
      locale &&
      identifier.test(locale) &&
      revision &&
      (!current || current.session === session),
  )
  if (current) release(current)
  leases.set(uri, { ...input, reads: new Map(), until: Date.now() + 600000, seen: Date.now() })
  return true
}
function node(uri, id, expandable, label = id) {
  check(typeof id === 'string' && identifier.test(id))
  return { id, label, uri: uri + '/' + id, expandable, openable: true }
}
function object(value) {
  check(value && typeof value === 'object' && !Array.isArray(value))
  return value
}
function parse(text) {
  return object(
    JSON.parse(text, (key, value) => {
      check(!['__proto__', 'constructor', 'prototype'].includes(key))
      return value
    }),
  )
}

export async function execute({ command, payload, resourceChannel }, ctx, delivery) {
  for (const lease of leases.values())
    if (lease.until <= Date.now() || Date.now() - lease.seen >= 5000) release(lease)
  if (command === 'share') return share(payload)
  const { uri, cursor } = payload
  const match = /^(studio:\/\/sitenera\/[^?#]+\.sitenera)(?:\/(.*))?$/.exec(uri)
  check(match && !/[?#]/.test(uri) && match[2] !== '')
  const root = match[1]
  const path = match[2]?.split('/') ?? []
  const [section, moduleId, entryId, leaf] = path
  const grant = leases.get(root)
  const preview = ['preview', 'preview-write'].includes(grant?.mode)
  const lease = preview && resourceChannel === 'view' ? undefined : grant
  const { base, siteId, locale } = lease ?? {}
  const top = command === 'list' ? await ctx.project.list(root) : []
  if (command === 'list' && !section) {
    if (!lease) return localList(payload, ctx)
    const selection = {
      id: 'selection',
      uri: root + '/selection.json',
      label: 'selection.json',
      openable: false,
    }
    if (preview) return { items: [selection] }
    return {
      items: [
        ...(lease.delivery ? [selection] : []),
        node(root, 'content', true, 'CMS'),
        node(root, 'resources', true, 'Resources'),
        node(root, 'themes', true, 'Themes'),
        node(root, 'remote-themes', true, 'Service themes'),
        { id: 'snapshot', uri: root + '/snapshot.json', label: 'snapshot.json', openable: false },
      ],
    }
  }
  function selectedTarget() {
    const pick = lease?.delivery && delivery?.selection(root, lease)
    check(pick)
    const { binding, cms } = pick.value
    const raw = cms?.fields?.[binding?.field]
    const scalar = binding?.reference === 'asset.image' ? raw?.id : raw
    const writable = Boolean(
      ['write', 'preview-write'].includes(lease.mode) &&
      binding?.uri &&
      (binding.kind === 'theme'
        ? binding.literal
        : binding.kind === 'cms' &&
          (preview || locale === cms.locale) &&
          ['string', 'number', 'boolean'].includes(typeof scalar)),
    )
    return { ...pick, writable, scalar, binding }
  }
  if (section === 'selection.json') {
    check(
      path.length === 1 &&
        command === 'read' &&
        lease?.delivery &&
        ['cli', 'mcp'].includes(resourceChannel),
    )
    active()
    const selected = selectedTarget()
    if (lease.pick !== selected.current) {
      lease.pick = selected.current
      lease.pickId = Date.now().toString(36) + '-' + (++sequence).toString(36)
    }
    const text = JSON.stringify({
      ...selected.value,
      ...(selected.binding && { selectionId: lease.pickId }),
      ...(selected.binding && { binding: { ...selected.binding, writable: selected.writable } }),
    })
    const revision = await ctx.project.verify(root, 'project.json', lease.revision, text)
    active()
    check(revision && delivery.selection(root, lease)?.current === selected.current)
    return { text, revision }
  }
  if (
    preview &&
    lease?.mode === 'preview-write' &&
    command === 'write' &&
    payload.encoding === 'base64'
  ) {
    const { binding, current, writable } = selectedTarget()
    check(
      ['cli', 'mcp'].includes(resourceChannel) &&
        writable &&
        binding.image &&
        ['theme', 'local-media'].includes(binding.storage) &&
        !payload.sync &&
        payload.revision === 'new',
    )
    const data = Buffer.from(payload.text, 'base64')
    check(data.toString('base64') === payload.text && uri === binding.assetRoot + imageName(data))
    check(await ctx.project.verify(root, 'project.json', lease.revision))
    const old = await ctx.project.binary(root)
    active()
    check(selectedTarget().current === current)
    if (old) {
      check(old.base64 === payload.text)
      return { revision: old.revision }
    }
    return ctx.project.binary(root, { expected: null })
  }
  if (preview && lease) {
    check(
      lease.mode === 'preview-write' &&
        ['cli', 'mcp'].includes(resourceChannel) &&
        ['read', 'write'].includes(command) &&
        !payload.sync &&
        !payload.encoding,
    )
    const { current, value, binding, scalar, writable } = selectedTarget()
    const source = section === 'themes' && uri === value.source.uri
    check(
      source || (section === 'pages' && writable && binding.kind === 'cms' && binding.uri === uri),
    )
    check(await ctx.project.verify(root, 'project.json', lease.revision))
    const fingerprint = async (text) => {
      if (source) return
      const data = parse(text)
      check(
        Object.hasOwn(data, binding.field) &&
          typeof data[binding.field] === typeof scalar &&
          (typeof scalar !== 'number' || Number.isFinite(data[binding.field])) &&
          (command === 'write' || data[binding.field] === scalar),
      )
      delete data[binding.field]
      return ctx.project.verify(root, 'project.json', lease.revision, JSON.stringify(data))
    }
    active()
    check(selectedTarget().current === current)
    if (command === 'read') {
      const doc = await ctx.project.text(root)
      const rest = await fingerprint(doc.text)
      active()
      check(selectedTarget().current === current)
      lease.reads.clear()
      lease.reads.set(uri, { current, rest, token: doc.revision })
      return doc
    }
    const prior = lease.reads.get(uri)
    check(
      prior?.current === current &&
        prior.token === payload.revision &&
        prior.rest === (await fingerprint(payload.text)),
    )
    active()
    check(selectedTarget().current === current)
    return ctx.project.text(root)
  }
  const segment = (name) =>
    /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,127}$/.test(name) &&
    !['node_modules', 'constructor', 'prototype', '__proto__'].includes(name)
  const source = (name) =>
    segment(name) &&
    /\.(?:astro|ts|tsx|js|jsx|mjs|css|json|svg|md|mdx|html|scss|txt|yaml|yml)$/.test(name)
  const remote = section === 'remote-themes' && path.length <= 24 && path.every(segment)
  const asset =
    section === 'themes' && entryId === 'assets' && path.length >= 4 && assetName(path.at(-1))
  if (section === 'sync.json' && path.length === 1) {
    check(lease && ['cli', 'mcp'].includes(resourceChannel) && !payload.sync && !payload.encoding)
    check(command === 'read' || (command === 'write' && lease.mode === 'write'))
    await ctx.project.verify(root, 'project.json', lease.revision)
    active()
    if (command === 'write') check(JSON.stringify(parseSync(payload.text)) + '\n' === payload.text)
    const result = await ctx.project.text(root, { create: true })
    active()
    if (command === 'read') {
      parseSync(result?.text)
      return result ?? { text: JSON.stringify(parseSync()), revision: 'new' }
    }
    return { revision: result.revision }
  }
  if (command === 'stat') check(asset && lease)
  const media =
    command === 'write' &&
    section === 'content' &&
    path.length === 5 &&
    leaf === 'fields' &&
    payload.encoding === 'base64' &&
    !payload.sync
  if (payload.encoding !== undefined || payload.sync !== undefined)
    check(media || (asset && command === 'write'))
  if (lease && section === 'resources' && !moduleId && command === 'list') {
    const local = top.some((r) => r.name === 'themes' && r.dir)
      ? await ctx.project.list(root, 'themes')
      : []
    const online = (await request('theme/list', {})).items
    const ids = [
      ...new Set([...local.filter((r) => r.dir).map((r) => r.name), ...online.map((r) => r.id)]),
    ]
      .filter(segment)
      .sort()
    const offset = Number(cursor ?? 0)
    check(Number.isSafeInteger(offset) && offset >= 0 && offset <= ids.length)
    return {
      items: ids.slice(offset, offset + 200).map((id) => ({
        id,
        label: id,
        uri: root + '/themes/' + id + '/assets',
        expandable: true,
        openable: false,
      })),
      ...(offset + 200 < ids.length ? { nextCursor: String(offset + 200) } : {}),
    }
  }
  if (section === 'themes' && lease) {
    check(path.length <= 24 && path.every(segment))
    const scoped =
      moduleId &&
      (entryId === 'assets' || (command === 'list' && !entryId && /^[0-9a-f-]{36}$/.test(moduleId)))
    let index
    if (scoped && (command === 'list' || asset)) {
      check(['cli', 'mcp'].includes(resourceChannel) || command === 'list')
      if (
        /^[0-9a-f-]{36}$/.test(moduleId) ||
        (await request('theme/list', {})).items.some((item) => item.id === moduleId)
      ) {
        index = await request('theme/native-source', { themeId: moduleId })
        check(Array.isArray(index.files) && /^[0-9a-f]{64}$/.test(index.revision))
      }
    }
    if (asset && command !== 'list') {
      return themeAsset({
        ctx,
        command,
        root,
        lease,
        active,
        payload,
        themeId: moduleId,
        path: path.slice(2).join('/'),
        index,
      })
    }
    if (command === 'list') {
      let rows = top
      for (let i = 0; i < path.length; i++) {
        if (!rows.some((row) => row.name === path[i] && row.dir)) {
          rows = []
          break
        }
        rows = await ctx.project.list(root, path.slice(0, i + 1).join('/'))
      }
      const merged = new Map(
        rows
          .filter(
            (row) =>
              segment(row.name) &&
              (row.dir ||
                (path.length > 1 &&
                  (source(row.name) || (entryId === 'assets' && assetName(row.name))))),
          )
          .map((row) => [row.name, row]),
      )
      const prefix = path.slice(2).join('/') + (entryId ? '/' : '')
      for (const row of index?.files ?? []) {
        if (
          row.kind !== 'asset' ||
          !row.path.startsWith('assets/') ||
          !row.path.startsWith(prefix) ||
          !assetName(row.path) ||
          !row.path.split('/').every(segment)
        )
          continue
        const [name, child] = row.path.slice(prefix.length).split('/')
        if (!merged.has(name)) merged.set(name, { name, dir: !!child })
      }
      const entries = [...merged.values()].sort(
        (a, b) => Number(b.dir) - Number(a.dir) || (a.name < b.name ? -1 : 1),
      )
      const offset = Number(cursor ?? 0)
      check(Number.isSafeInteger(offset) && offset >= 0 && offset <= entries.length)
      return {
        items: entries.slice(offset, offset + 200).map(({ name, dir }) => ({
          id: name,
          label: name,
          uri: uri + '/' + name,
          expandable: dir,
          openable: false,
        })),
        ...(offset + 200 < entries.length ? { nextCursor: String(offset + 200) } : {}),
      }
    }
    check(
      ['cli', 'mcp'].includes(resourceChannel) &&
        path.length >= 3 &&
        source(path.at(-1)) &&
        (command === 'read' || (command === 'write' && lease.mode === 'write')),
    )
    check(await ctx.project.verify(root, 'project.json', lease.revision))
    active()
    return ctx.project.text(root)
  }
  const snapshot = section === 'snapshot.json' && path.length === 1 && command === 'read'
  if (command === 'list' && section !== 'content' && !remote) return localList(payload, ctx)
  check(
    lease &&
      (remote ||
        snapshot ||
        (section === 'content' && path.slice(0, 3).every((x) => identifier.test(x)))) &&
      (['cli', 'mcp'].includes(resourceChannel) ||
        (command === 'list' && resourceChannel === 'view')),
  )
  function active() {
    check(leases.get(root) === lease && lease.until > Date.now() && Date.now() - lease.seen < 5000)
  }
  async function request(route, args, method = 'GET') {
    active()
    check(await ctx.project.verify(root, 'project.json', lease.revision))
    active()
    const data = { ...args, siteId }
    const url = base + 'cms-' + route
    const query = Object.entries(data)
      .map(([k, v]) => k + '=' + encodeURIComponent(v))
      .join('&')
    const response =
      method === 'GET'
        ? await ctx.services.call({ contract: 'privacy.read-bearer', version: 1 }, { base, address: url + '?' + query })
        : await ctx.services.call({ contract: 'privacy.request-bearer', version: 1 }, {
            base,
            address: url,
            method,
            body: JSON.stringify(data),
          })
    active()
    check(response.status >= 200 && response.status < 300)
    const envelope = JSON.parse(response.text)
    check(
      !envelope.error &&
        (route === 'asset/source-list' ? Array.isArray(envelope.data) : object(envelope.data)),
    )
    check(envelope.data.siteId === undefined || envelope.data.siteId === siteId)
    return envelope.data
  }
  if (remote) {
    if (!moduleId) {
      check(command === 'list')
      const offset = Number(cursor ?? 0)
      const { items } = await request('theme/list', {})
      check(Number.isSafeInteger(offset) && offset >= 0 && offset <= items.length)
      return {
        items: items.slice(offset, offset + 200).map((item) => node(uri, item.id, true)),
        ...(offset + 200 < items.length ? { nextCursor: String(offset + 200) } : {}),
      }
    }
    const themeId = moduleId
    const index = await request('theme/native-source', { themeId })
    check(Array.isArray(index.files) && /^[0-9a-f]{64}$/.test(index.revision))
    if (command === 'read' && !entryId) {
      return {
        text: JSON.stringify({
          revision: index.revision,
          readOnly: index.readOnly === true,
          syncScope: await syncScope(base, siteId, themeId),
          canSaveSync: lease.mode === 'write',
        }),
        revision: index.revision,
      }
    }
    if (command === 'read' && entryId === 'assets' && path.length >= 4 && assetName(path.at(-1))) {
      return themeAsset({
        ctx,
        command,
        root,
        lease,
        active,
        payload,
        themeId,
        path: path.slice(2).join('/'),
        index,
        serviceOnly: true,
      })
    }
    const names = index.files
      .filter(
        (row) =>
          row.path.split('/').every(segment) &&
          (((row.kind === 'text' || row.editable === true) && source(row.path.split('/').at(-1))) ||
            (command === 'list' &&
              row.kind === 'asset' &&
              row.path.startsWith('assets/') &&
              assetName(row.path))),
      )
      .map((row) => row.path)
    const file = path.slice(2).join('/')
    if (command === 'list') {
      const prefix = file ? file + '/' : ''
      const rows = new Map()
      for (const name of names) {
        if (!name.startsWith(prefix)) continue
        const [id, child] = name.slice(prefix.length).split('/')
        const link =
          !child && assetName(name) ? root + '/themes/' + themeId + '/' + name : uri + '/' + id
        rows.set(id, { id, label: id, uri: link, expandable: !!child, openable: false })
      }
      const entries = [...rows.values()].sort(
        (a, b) => Number(b.expandable) - Number(a.expandable) || (a.id < b.id ? -1 : 1),
      )
      const offset = Number(cursor ?? 0)
      check(Number.isSafeInteger(offset) && offset >= 0 && offset <= entries.length)
      return {
        items: entries.slice(offset, offset + 200),
        ...(offset + 200 < entries.length ? { nextCursor: String(offset + 200) } : {}),
      }
    }
    check(
      names.includes(file) &&
        !cursor &&
        (command === 'read' ||
          (command === 'write' && lease.mode === 'write' && index.readOnly === false)),
    )
    const ref = { themeId, path: file }
    const doc = await request('theme/native-source', {
      ...ref,
      revision: index.revision,
      format: 'text',
    })
    check(doc.path === file && doc.revision === index.revision && typeof doc.text === 'string')
    const verify = (text) => ctx.project.verify(root, 'project.json', lease.revision, text)
    const originalHash = await verify(doc.text)
    active()
    check(/^[0-9a-f]{64}$/.test(originalHash))
    const revision = index.revision + '-' + originalHash
    if (command === 'read') return { text: doc.text, revision }
    check(revision === payload.revision && typeof payload.text === 'string')
    const next = await verify(payload.text)
    const saved = await request(
      'theme/native-source-save',
      { ...ref, originalHash, text: payload.text },
      'POST',
    )
    check(/^[0-9a-f]{64}$/.test(saved.revision))
    return { revision: saved.revision + '-' + next }
  }
  if (snapshot) {
    const site = await request('site/read', { snapshot: 'ssg' })
    const data = site.snapshot
    check(
      site.id === siteId &&
        data?.siteId === siteId &&
        /^[a-f0-9]{64}$/.test(data.version) &&
        data.pages?.length &&
        Array.isArray(data.domains) &&
        Array.isArray(data.aliases),
    )
    const text = JSON.stringify(data)
    check(await ctx.project.verify(root, 'project.json', lease.revision, text))
    active()
    return { text, revision: data.version }
  }
  if (command === 'list' && !moduleId) {
    check(!cursor)
    const { items } = await request('module/list', {})
    return { items: items.map((m) => node(uri, m.id, true, identifier.test(m.key) ? m.key : m.id)) }
  }
  if (command === 'list' && !entryId) {
    const page = Number(cursor ?? 1)
    check(Number.isSafeInteger(page) && page > 0 && page <= 100000)
    const { items, total } = await request('entry/list', { moduleId, page, pageSize: 30 })
    check(Array.isArray(items) && items.length <= 30 && Number.isSafeInteger(total))
    return {
      items: items.map((row) => node(uri, row.id, true)),
      ...(items.length && page * 30 < total ? { nextCursor: String(page + 1) } : {}),
    }
  }
  const field =
    path.length === 5 &&
    leaf === 'fields' &&
    /^([a-zA-Z_][a-zA-Z0-9_-]{0,127})\.json$/.exec(path[4])?.[1]
  const selected = field && selectedTarget()
  if (field)
    check(
      selected.binding?.kind === 'cms' &&
        selected.binding.field === field &&
        selected.binding.uri === uri &&
        selected.value.cms.locale === locale &&
        (command === 'read' || selected.writable),
    )
  check(
    entryId &&
      !cursor &&
      (command === 'list'
        ? path.length === 3
        : (field || (path.length === 4 && ['fields.json', 'page.json'].includes(leaf))) &&
          ['read', 'write'].includes(command)),
  )
  if (command === 'write')
    check(
      lease.mode === 'write' &&
        payload.revision &&
        payload.text.length <= (media ? 11184812 : 240000),
    )
  const entry = await request('entry/read', { entryId })
  check(entry.id === entryId && entry.moduleId === moduleId)
  const pageId = entry.page?.id
  if (command === 'list')
    return {
      items: [
        { id: 'fields', uri: uri + '/fields.json', label: 'Fields', openable: true },
        ...(pageId ? [{ id: 'page', uri: uri + '/page.json', label: 'Page', openable: true }] : []),
      ],
    }
  const fields = !!field || leaf === 'fields.json'
  const owner = { ownerType: 'siteModuleEntry', ownerId: entryId }
  if (!fields) check(pageId && identifier.test(pageId))
  const doc = fields
    ? await request('field/read', { ...owner, locale })
    : await request('theme/page-read', { pageId })
  if (!fields)
    check(
      doc.id === pageId &&
        doc.entryId === entryId &&
        doc.templateKey &&
        doc.entryRevision === doc.revision &&
        doc.templateKey === entry.page.templateKey,
    )
  const value = fields ? object(doc.fields) : parse(doc.contentJson)
  const typed = field && selected.binding.reference === 'asset.image'
  const wrapped = typed && value[field]?.reference === 'asset.image'
  const previous = wrapped ? value[field].id : value[field]
  if (field) check(Object.hasOwn(value, field) && previous === selected.scalar)
  const text = JSON.stringify(field ? previous : value, null, 2)
  check(await ctx.project.verify(root, 'project.json', lease.revision, text))
  active()
  function revision(result) {
    check(Number.isSafeInteger(result.revision) && result.revision > 0)
    const key = JSON.stringify([
      fields ? null : pageId,
      fields ? null : doc.templateKey,
      result.revision,
    ])
    const prior = lease.reads.get(uri)
    if (prior?.key === key && (!field || prior.current === selected.current)) return prior.token
    if (lease.reads.size >= 256) lease.reads.delete(lease.reads.keys().next().value)
    const token = Date.now().toString(36) + '-' + (++sequence).toString(36)
    lease.reads.set(uri, { key, token, current: selected?.current })
    return token
  }
  if (command === 'write') check(lease.reads.get(uri)?.token === payload.revision)
  if (field) check(selectedTarget().current === selected.current)
  const token = revision(doc)
  if (command === 'read') return { text, revision: token }
  check(payload.revision === token)
  if (typed) check(media)
  if (media)
    check(
      field &&
        selected.binding.image &&
        selected.binding.storage === 'cms' &&
        typeof selected.scalar === 'string',
    )
  const change = media
    ? await uploadSelectedMedia(
        {
          ctx,
          lease,
          typed,
          request,
          active: () => {
            active()
            check(selectedTarget().current === selected.current)
          },
        },
        payload.text,
      )
    : field
      ? JSON.parse(payload.text)
      : parse(payload.text)
  if (field)
    check(
      typeof change === typeof selected.scalar &&
        (typeof change !== 'number' || Number.isFinite(change)),
    )
  const next = field
    ? { ...value, [field]: wrapped ? { ...value[field], id: change } : change }
    : change
  check(
    await ctx.project.verify(root, 'project.json', lease.revision, JSON.stringify(next, null, 2)),
  )
  if (field) check(selectedTarget().current === selected.current)
  const expectedRevision = doc.revision
  const saved = fields
    ? await request('field/save', { ...owner, expectedRevision, values: next }, 'POST')
    : await request(
        'theme/page-update',
        {
          pageId,
          entryId,
          expectedRevision,
          expectedTemplateKey: doc.templateKey,
          contentJson: JSON.stringify(next),
        },
        'PATCH',
      )
  if (!fields)
    check(saved.id === pageId && saved.entryId === entryId && saved.templateKey === doc.templateKey)
  return { revision: revision(saved) }
}
