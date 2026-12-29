import { contributions } from '../contracts/contributions.mjs'
import { dirname, extname, resolve } from 'node:path'
import { check } from '../contracts/index.mjs'
import { filePath, parseResource, resolveResource } from '../contracts/resources.mjs'
import { matchesResourceViewer, selectMapping, mappingKeys } from '../contracts/mappings.mjs'
import { identifyProject } from './project-types.mjs'
import { json } from './files.mjs'

// Cache declarations only. Activation, integrity, permissions and file state are request-local.
const declarations = new WeakMap()
function index(meta) {
  if (declarations.has(meta)) return declarations.get(meta)
  const projects = new Set(),
    viewers = []
  for (const slot of meta.contributes?.slots ?? []) {
    if (slot.slot === 'project.types')
      for (const suffix of slot.match?.extensions ?? ['*']) projects.add(suffix)
    if (slot.slot === 'resource.views') viewers.push(slot)
  }
  const result = { projects, viewers }
  declarations.set(meta, result)
  return result
}

export function discoverResource(target, rows, files, opts) {
  const active = rows.filter((r) => r.active && !r.changed && !r.pending && !r.removed && r.meta)
  const hint = (id) => (active.some((r) => r.id === id && r.meta.skill) ? { skill: id } : {})
  const uri = target.startsWith('studio://') ? target : undefined
  if (uri && parseResource(uri).protocol !== 'file') {
    const { owner } = resolveResource(
      active.map((r) => ({ ...r.meta, active: true })),
      uri,
      undefined,
      opts.protocols,
    )
    const id = owner?.id ?? null
    return { id, uri, ...hint(id) }
  }
  check(opts.root || uri || target.startsWith('/'), 'DIRECTORY_REQUIRED')
  const path = resolve(opts.root || '/', uri ? filePath(uri) : target)
  check(path !== '/', 'NOT_FOUND')
  const item = files.entry(path)
  check(item && !item.blocked && !item.guarded, 'NOT_FOUND')
  const address = uri ? { uri, path } : { path }
  const bySuffix = new Map()
  for (const { meta } of active) {
    for (const suffix of index(meta).projects) {
      if (!bySuffix.has(suffix)) bySuffix.set(suffix, [])
      bySuffix.get(suffix).push(meta)
    }
  }
  // Only inspect ancestors that can be projects. Never enumerate the workspace.
  let choices
  let dir = item.dir ? path : dirname(path)
  for (let depth = 0; depth < 32 && dirname(dir) !== dir; depth++, dir = dirname(dir)) {
    const candidates = [
      ...new Set([
        ...(bySuffix.get(extname(dir).toLowerCase()) ?? []),
        ...(bySuffix.get('*') ?? []),
      ]),
    ]
    if (!candidates.length) continue
    const folder = dir === path ? item : files.entry(dir)
    check(folder?.dir && !folder.guarded && !folder.blocked, 'NOT_FOUND')
    choices ??= json(resolve(opts.home, 'storage/projects.json'), {})
    const project = identifyProject(
      candidates.map((meta) => ({
        ...meta,
        active: true,
        contributions: meta.contributes.slots,
      })),
      files,
      folder,
      Object.hasOwn(choices, dir) ? choices[dir] : undefined,
    )
    if (project.projectState === 'directory') continue
    check(project.projectType, 'NOT_FOUND')
    const id = project.projectType.split(':')[0]
    return {
      id,
      ...address,
      projectType: project.projectType,
      projectPath: dir,
      ...hint(id),
    }
  }
  check(!item.dir, 'NOT_FOUND')
  const slot = 'resource.views'
  const policy = active.flatMap((r) => r.meta.exposes?.slots ?? []).find((r) => r.id === slot)
  const keys = mappingKeys(policy?.selectable ? policy.mapping : undefined)
  const providers = active
    .map((r) => r.meta)
    .filter((m) => m.viewDefaults)
    .sort((a, b) => a.id.localeCompare(b.id))
  const matches = active.flatMap(({ meta }) =>
    (meta.view
      ? contributions(meta, providers).filter((row) => row.slot === slot)
      : index(meta).viewers
    )
      .filter((row) => row.render && matchesResourceViewer(row, { item }, []))
      .map((row) => ({ ...row, owner: meta.id })),
  )
  const overrides = matches.filter((r) => r.replaces)
  const original = new Map()
  const candidates = matches
    .filter((r) => !r.replaces)
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((row) => {
      const replacement = overrides
        .filter((r) => r.id === row.id && r.replaces === row.owner)
        .sort((a, b) => (a.order || 0) - (b.order || 0) || a.owner.localeCompare(b.owner))[0]
      if (replacement) original.set(replacement, row)
      return replacement ?? row
    })
  const preferences = json(resolve(opts.home, 'config.json'), {})?.slotAssociations ?? {}
  const choice = selectMapping(
    slot,
    keys,
    { item },
    candidates,
    preferences,
    undefined,
    (row) => original.get(row) ?? row,
  )
  const viewers = [...new Set(choice.choices.map((r) => r.owner))].sort()
  const id = choice.current?.owner ?? null
  return { id, ...address, viewers, ...hint(id) }
}
