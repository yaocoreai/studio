import { createResourceId, formValues, matchesResourceViewer } from '@studio/sdk/server'
const check = (v) => {
  if (!v) throw Error('INVALID_INPUT')
}
export function resources(id, input, { entries, files, identify, delegate, config }) {
  const rank = (a, b) =>
    (a.order || 0) - (b.order || 0)
  const converters = entries('resource.converters')
    .filter((r) => r.converter)
    .sort(rank)
  const creators = entries('resource.types')
    .filter((r) => r.create && r.match)
    .sort(rank)
  const key = (r) => r.owner + ':' + r.id
  const summary = (r) => ({
    type: key(r),
    title: r.title || r.id,
    dir: r.match.dir,
    extensions: r.match.extensions,
  })
  const all = new Map(
    creators.map((r) => [
      key(r),
      { ...summary(r), createExtensions: r.match.extensions, operations: ['create'] },
    ]),
  )
  const types = entries('project.types')
  const viewers = new Map()
  for (const r of entries('resource.views')) {
    const project = r.projectType && types.find((t) => key(t) === r.projectType)
    const extensions =
      r.match?.extensions ||
      r.openWith ||
      project?.match?.extensions ||
      [r.condition?.['item.ext']].flat().filter((v) => typeof v === 'string')
    if (!extensions.length) {
      if (r.match || r.openWith || r.projectType || typeof r.condition?.['item.dir'] !== 'boolean')
        continue
      extensions.push('*')
    }
    const type = key(r)
    const dir = r.match?.dir ?? (!!r.projectType || r.condition?.['item.dir'] === true)
    const resource = all.get(type) ?? {
      type,
      title: r.title || r.id,
      dir,
      extensions,
      operations: [],
    }
    if (resource.dir !== dir) continue
    viewers.set(type, r)
    resource.extensions = [...new Set([...resource.extensions, ...extensions])]
    resource.operations.push(
      ...Object.keys(r.viewerCapabilities || { preview: true }).filter(
        (k) => r.viewerCapabilities?.[k] !== false,
      ),
    )
    all.set(type, resource)
  }
  if (id === 'list-resource-types') return Array.from(all.values())
  if (id === 'list-creators') return creators.map(summary)
  if (id === 'list-converters')
    return converters.map((r) => ({
      ...summary(r),
      targets: r.converter.targets,
      operation: r.converter.operation,
      service: r.owner + '.' + r.converter.service,
    }))
  if (['resolve-resource', 'import-resource', 'export-resource', 'convert-resource'].includes(id)) {
    const item = files
      .list(input.path.split('/').slice(0, -1).join('/'))
      .find((r) => r.path === input.path)
    if (!item || item.guarded || item.blocked) throw Error('NOT_FOUND')
    const identified = identify(item)
    const project = identified.projectType
    if (id !== 'resolve-resource') {
      const target = input.target.match(/\.[^./]+$/)?.[0].toLowerCase()
      const saved =
        config.slotAssociations?.[JSON.stringify(['resource.converters', item.dir, item.ext])]
      const available = converters.filter(
        (r) =>
          r.match.dir === item.dir &&
          r.match.extensions.includes(item.ext) &&
          (!r.projectType || project === r.projectType) &&
          r.converter.targets.includes(target) &&
          (id === 'convert-resource' || id === r.converter.operation + '-resource'),
      )
      const row = input.converter
        ? available.find((r) => key(r) === input.converter)
        : (available.find((r) => r.owner === saved?.owner && r.id === saved.id) ?? available[0])
      if (!row) throw Error('NOT_FOUND')
      return delegate(row.owner, row.converter.service, { path: input.path, target: input.target })
    }
    return Array.from(all.values()).flatMap((resource) => {
      if (resource.dir !== item.dir) return []
      const viewer = viewers.get(resource.type)
      const canView = viewer && matchesResourceViewer(viewer, { item: identified }, types)
      const canCreate =
        resource.createExtensions?.includes(item.ext) && (!item.dir || resource.type === project)
      if (!canView && !canCreate) return []
      const operations = resource.operations.filter((op) => (op === 'create' ? canCreate : canView))
      return [{ ...resource, operations }]
    })
  }
  if (id === 'get-resource-type') {
    const info = all.get(input.type)
    if (!info) throw Error('NOT_FOUND')
    return info
  }
  const suffix = input.path?.match(/\.[^./]+$/)?.[0].toLowerCase()
  const candidates = creators.filter(
    (r) => r.match.dir === input.dir && r.match.extensions.includes(suffix),
  )
  const choice = config.slotAssociations?.[JSON.stringify(['resource.types', input.dir, suffix])]
  const row =
    input.type !== undefined
      ? creators.find((r) => key(r) === input.type)
      : (candidates.find((r) => r.owner === choice?.owner && r.id === choice.id) ?? candidates[0])
  if (!row) throw Error('NOT_FOUND')
  check(input.dir === undefined || input.dir === row.match.dir)
  const { schema, uiSchema = {}, template, variants } = row.create
  if (id === 'get-create-schema') return JSON.stringify({ schema, uiSchema })
  const { path } = input
  const fileName = path.split('/').pop()
  if (input.useFileName) check(input.type && input.dir === false && !row.match.dir)
  const ext = input.useFileName
    ? ''
    : row.match.extensions.find((ext) => fileName.toLowerCase().endsWith(ext))
  check(
    (input.useFileName || ext) &&
      path.length <= 1024 &&
      path.split('/').every((s) => s && s !== '.' && s !== '..' && !/[\\\0]/.test(s)),
  )
  const name = input.useFileName
    ? fileName.lastIndexOf('.') > 0
      ? fileName.slice(0, fileName.lastIndexOf('.'))
      : fileName
    : fileName.slice(0, -ext.length)
  check(name.trim() && (!input.values || input.values.length <= 262144))
  let data
  try {
    data = JSON.parse(input.values ?? '{}')
  } catch {
    throw Error('INVALID_INPUT')
  }
  const values = formValues(schema, uiSchema, data, name)
  let remaining = 4 * 1024 * 1024
  function limited(value) {
    remaining -= Buffer.byteLength(JSON.stringify(value))
    check(remaining >= 0)
    return value
  }
  const field = (k) => {
    check(Object.hasOwn(schema.properties, k))
    return limited(values[k] ?? '')
  }
  function expand(x) {
    if (Array.isArray(x)) return x.map(expand)
    if (!x || typeof x !== 'object') return x
    if (Object.keys(x).some((k) => k.startsWith('$'))) check(Object.keys(x).length === 1)
    if (Object.hasOwn(x, '$localized')) {
      const label = x.$localized?.[config.language] ?? x.$localized?.en
      check(typeof label === 'string')
      return label
    }
    if (Object.hasOwn(x, '$field')) return field(x.$field)
    if (Object.hasOwn(x, '$context')) {
      check(x.$context === 'name')
      return limited(name)
    }
    if (Object.hasOwn(x, '$generate')) {
      check(x.$generate === 'uuid')
      return createResourceId()
    }
    if (Object.hasOwn(x, '$text'))
      return x.$text.replace(/\{([\w-]+)\}/g, (_, k) => String(field(k)))
    check(!Object.keys(x).some((k) => k.startsWith('$')))
    return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, expand(v)]))
  }
  // Use the same project templates for preview, creation and the folder menu.
  const localized = row.match.dir && types.find(type => key(type) === key(row))?.templatesByLanguage
  const language = config.language || 'en'
  const defaultTemplate = localized
    ? localized[language] ?? localized[language.split(/[-_]/)[0]] ?? template
    : template
  const source =
    variants && Object.hasOwn(variants, values.template) ? variants[values.template] : defaultTemplate
  const text = (x) => (typeof x === 'string' ? x : JSON.stringify(x, null, 2))
  const plan = row.match.dir
    ? {
        directory: true,
        text: '',
        template: Object.fromEntries(Object.entries(source).map(([k, v]) => [k, text(expand(v))])),
      }
    : { text: text(expand(source)) }
  const names = plan.directory ? Object.keys(plan.template) : []
  check(
    !plan.directory ||
      (names.length > 0 &&
        names.length <= 32 &&
        names.every((k) => /^[\w.-]+$/.test(k) && !['.', '..'].includes(k))),
  )
  if (plan.directory)
    check(Object.values(plan.template).every((s) => Buffer.byteLength(s) <= 1024 * 1024))
  else check(Buffer.byteLength(plan.text) <= 4 * 1024 * 1024)
  files.checkNew(path)
  if (id === 'create-resource') files.save({ path, ...plan })
  return { path, files: plan.directory ? names.map((k) => path + '/' + k) : [path] }
}
