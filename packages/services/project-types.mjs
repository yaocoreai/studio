import { resourceExtensions } from '../contracts/registry.mjs'
import { join } from 'node:path'
import { allowsProjectEntry, projectMetadata } from '../contracts/project.mjs'
import { matchContext } from '../contracts/contributions.mjs'

// Resource discovery can probe a handful of declared children without listing all assets.
function childrenAt(files, path) {
  if (!files.entry) return new Map(files.list(path).map(f => [f.name, f]))
  const cache = new Map()
  function get(name) {
    if (!cache.has(name)) cache.set(name, files.entry(join(path, name)))
    return cache.get(name)
  }
  return { get, has: name => !!get(name) }
}

// Only follow explicit manifest paths. Structural matching stays in the root directory.
export function identifyProject(plugins, files, item, saved) {
  const declarations=new Map()
  for(const plugin of plugins)if(plugin.active)for(const row of plugin.contributions??[]){
    if(row.slot!=='resource.types'||!row.resourceCapabilities||!row.match||
      !!item.dir!==row.match.dir||!row.match.extensions.includes(item.ext)||!matchContext(row.condition,{item}))continue
    for(const [name,value] of Object.entries(resourceExtensions(plugins,row.resourceCapabilities)))
      declarations.set(name,declarations.has(name)?null:value)
  }
  if(declarations.size)item={...item,resourceCapabilities:Object.fromEntries([...declarations].filter(([,v])=>v))}
  if (!item.dir) return item
  const result = (projectState, fields = {}) => ({
    ...item,
    projectState,
    project: projectState === 'resolved',
    ...fields,
  })
  if (item.blocked || item.guarded) return result('denied')
  const complete = [],
    simple = [],
    explicit = []
  let savedActive = false
  const addressed = new Set()
  const hosted = new Set()
  const policies = new Map()
  const searches = new Map()
  const presentations = new Map()
  const manifests = new Map()
  const unsupported = new Set()
  const validated = new Set()
  let children,
    incomplete = false,
    unavailable = false,
    missingEntry = false
  for (const p of plugins) {
    for (const row of p.contributions || []) {
      if (
        row.slot !== 'project.types' ||
        !(row.match || row.condition) ||
        !matchContext(row.condition, { item }) ||
        (row.match && (!row.match.dir || !row.match.extensions.includes(item.ext)))
      )
        continue
      if (row.disallowNested && item.path.split('/').slice(0,-1).some(part =>
        row.match.extensions.some(ext => part.toLowerCase().endsWith(ext)))) continue
      if (!p.active) {
        unavailable = true
        continue
      }
      const id = p.id + ':' + row.id
      if ((p.contributions ?? p.contributes?.slots)?.some(c=>c.acceptsUri)) addressed.add(id)
      if (saved === id) savedActive = true
      if(row.tree===true && p.provides?.some(s=>s.resourceOperation==='list' && (s.protocol??p.id)===p.id))hosted.add(id)
      if (row.resourceCapabilities) policies.set(id, row.resourceCapabilities)
      searches.set(id,row.search)
      presentations.set(id, row.presentation ?? 'package')
      const rule = row.identify
      if (!rule) {
        simple.push(id)
        continue
      }
      try {
        children ??= childrenAt(files, item.path)
        const has = (name, dir = false) => {
          const f = children.get(name)
          if (f?.blocked || f?.guarded) throw Error()
          return f?.dir === dir
        }
        const all = rule.allFiles || [],
          any = rule.anyFiles || [],
          dirs = rule.allDirectories || []
        const present = [...all, ...any, ...dirs].map((n) => children.has(n)).some(Boolean)
        const schema =
          p.permissions?.includes('read') &&
          p.portable?.extension === item.ext &&
          p.portable.metadata
        let declared = false
        if (schema && children.has(schema.file)) {
          if (!has(schema.file)) return result('unsupported')
          if (!manifests.has(schema.file)) {
            const content = files.read(children.get(schema.file).path)
            if (typeof content.text !== 'string') return result('denied')
            try {
              manifests.set(schema.file, JSON.parse(content.text))
            } catch {
              return result('unsupported')
            }
          }
          const meta = manifests.get(schema.file)
          if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return result('unsupported')
          // A different provider may support this same manifest version.
          const fields = projectMetadata(meta, schema)
          if (!fields) return result('unsupported')
          const entry = schema.entryField === undefined ? undefined : fields[schema.entryField]
          const name = typeof entry === 'string' && entry.replace(/^\.\//, '')
          if (
            Object.entries(schema.required || {}).some(([k, v]) => meta[k] !== v) ||
            (entry !== undefined && !allowsProjectEntry(p.portable, name))
          ) {
            unsupported.add(schema.file)
            continue
          }
          validated.add(schema.file)
          if (entry !== undefined) {
            let entries = children
            const parts = name.split('/')
            for (const part of parts.slice(0, -1)) {
              const folder = entries.get(part)
              if (folder?.blocked || folder?.guarded) return result('denied')
              if (!folder?.dir) {
                entries = new Map()
                break
              }
              entries = childrenAt(files, folder.path)
            }
            const target = entries.get(parts.at(-1))
            if (target?.blocked || target?.guarded) return result('denied')
            if (!target || target.dir) {
              missingEntry = true
              continue
            }
            declared = true
          }
          incomplete = true
        }
        if (
          all.every((n) => has(n)) &&
          (!any.length ||
            (declared && p.portable.entryExtensions?.length && any.includes(p.portable.entry)) ||
            any.some((n) => has(n))) &&
          dirs.every((n) => has(n, true))
        ) {
          ;(declared ? explicit : complete).push(id)
        } else if (present) incomplete = true
      } catch {
        return result('denied')
      }
    }
  }
  if ([...unsupported].some((file) => !validated.has(file))) return result('unsupported')
  if (missingEntry && !explicit.length) return result('incomplete')
  const candidates = (
    explicit.length ? explicit : complete.length ? complete : incomplete ? [] : simple
  ).sort()
  const fields = { projectCandidates: candidates }
  if (saved && !candidates.includes(saved) && (!savedActive || explicit.length !== 1))
    return result('unavailable', { ...fields, projectPreference: saved })
  if (!candidates.length)
    return result(incomplete ? 'incomplete' : unavailable ? 'unavailable' : 'directory')
  const choice = candidates.includes(saved) ? saved : undefined
  if (!choice && candidates.length > 1) return result('conflict', fields)
  return result('resolved', {
    ...fields,
    ...(addressed.has(choice||candidates[0])?{projectUri:true}:{}),
    ...(hosted.has(choice||candidates[0])?{hostedTree:true}:{}),
    ...(policies.has(choice || candidates[0]) ? {
      resourceCapabilities: {...item.resourceCapabilities,...resourceExtensions(plugins, policies.get(choice || candidates[0]))},
    } : {}),
    searchMode: searches.get(choice || candidates[0]),
    presentation: presentations.get(choice || candidates[0]),
    projectType: choice || candidates[0],
    projectPreference: choice,
    projectReason: choice
      ? 'preference'
      : explicit.length
        ? 'manifest'
        : complete.length
          ? 'structure'
          : 'suffix',
  })
}
