import { createHash } from 'node:crypto'
// Resolve only against the renderer's current inputs, never DOM text or form values.
export function previewSelection(pick, theme, sources, cms, root, info) {
  const { path, start, end, route, instance, remote } = pick
  if (
    typeof path !== 'string' ||
    !path.endsWith('.astro') ||
    !Object.hasOwn(sources, path) ||
    !Number.isSafeInteger(instance) ||
    instance < 0 ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    start >= end ||
    typeof route !== 'string' ||
    !route.startsWith('/') ||
    /[?#]/.test(route)
  )
    return
  const page = cms.pages.find((row) => row.path === route)
  if (!page || typeof sources[path] !== 'string') return
  const code = sources[path].replace(/\r\n?/g, '\n')
  if (end > code.length) return
  const tag = /^<([a-z][\w:.-]*)(?=[\s/>])/.exec(code.slice(start, end))?.[1]
  if (!tag || tag !== pick.tag) return
  const { entry, module, locale, page: document } = page.payload
  const position = (offset) => {
    const prefix = code.slice(0, offset)
    return { line: prefix.split('\n').length, column: offset - prefix.lastIndexOf('\n') }
  }
  const sourcePath = (remote ? 'remote-themes/' : 'themes/') + theme + '/' + path
  const uri = root + '/' + sourcePath
  const content =
    cms.siteId !== 'local' &&
    [module?.id, entry?.id].every(
      (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id),
    )
      ? root + '/content/' + module.id + '/' + entry.id
      : undefined
  let binding = { kind: 'ambiguous' }
  const validField = (field) =>
    typeof field === 'string' &&
    /^[a-zA-Z_][a-zA-Z0-9_-]{0,127}$/.test(field) &&
    !['__proto__', 'prototype', 'constructor'].includes(field) &&
    Object.hasOwn(entry?.fields ?? {}, field)
  if (info?.kind === 'cms' && validField(info.field) && typeof info.target === 'string') {
    const field = info.field
    Object.assign(binding, { kind: 'cms', field, target: info.target })
    if (content) binding.uri = content + '/fields/' + field + '.json'
    else if (
      cms.siteId === 'local' &&
      [module?.key, entry?.id, locale?.code].every(
        (v) => typeof v === 'string' && /^[a-z0-9_-]+$/.test(v),
      )
    ) {
      const file = page.localFields?.[field]
      if (file === 'entry' || file === 'locale')
        binding.uri =
          root +
          '/pages/' +
          module.key +
          '/' +
          entry.id +
          '/' +
          (file === 'entry' ? 'entry' : 'locales/' + locale.code) +
          '.json'
    }
  } else if (info?.kind === 'theme') {
    Object.assign(binding, { kind: 'theme', uri })
    if (
      Number.isInteger(info.start) &&
      Number.isInteger(info.end) &&
      info.start > start &&
      info.end < end &&
      info.end > info.start &&
      !/[<>{}]/.test(code.slice(info.start, info.end))
    ) {
      binding.literal = { start: info.start, end: info.end }
    }
  } else if (Array.isArray(info?.fields)) {
    binding.fields = info.fields.filter((v) => validField(v?.field)).map((v) => v.field)
  }
  if (info?.image) {
    const field = entry?.fields?.[binding.field]
    const typed =
      binding.kind === 'cms' &&
      info.reference &&
      field?.reference === 'asset.image' &&
      typeof field.id === 'string'
    const ref =
      binding.kind === 'theme' && binding.literal
        ? code.slice(info.start, info.end)
        : typed
          ? field.id
          : field
    if (
      typeof ref !== 'string' ||
      Boolean(info.reference) !== Boolean(typed) ||
      !['src', 'background-image'].includes(info.target)
    ) {
      binding = { kind: 'ambiguous', image: true }
    } else {
      binding.target = info.target
      binding.image = true
      if (typed) binding.reference = 'asset.image'
      binding.storage =
        binding.kind === 'cms' && content
          ? 'cms'
          : typed
            ? 'local-media'
            : remote
              ? 'remote-theme'
              : 'theme'
      if (binding.storage === 'local-media') {
        binding.assetRoot = root + '/resources/local/'
        if (/^[a-z0-9-]+\.[a-z0-9]+$/.test(ref)) binding.assetUri = binding.assetRoot + ref
      } else if (binding.storage !== 'cms') {
        binding.assetRoot = root + '/themes/' + theme + '/assets/'
        const path = ref.split(/[?#]/)[0].slice(1)
        if (ref.startsWith('/assets/') && Object.hasOwn(sources, path))
          binding.assetUri =
            root + '/' + (remote ? 'remote-themes/' : 'themes/') + theme + '/' + path
      }
    }
  }
  return {
    binding,
    element: { tag, instance },
    source: {
      hash: createHash('sha256').update(code).digest('hex'),
      theme,
      path: sourcePath,
      uri,
      ...position(start),
      end: position(end),
    },
    cms: {
      scope: 'page',
      siteId: cms.siteId,
      route,
      locale: locale?.code,
      moduleId: module?.id,
      entryId: entry?.id,
      pageId: document?.id,
      template: document?.templateKey,
      fields: entry?.fields,
      ...(content && {
        fieldsUri: content + '/fields.json',
        ...(document?.id && { pageUri: content + '/page.json' }),
      }),
    },
  }
}
