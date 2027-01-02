import { allowsViewReplacement, isProtectedSlot, isOwnerScoped } from '../contracts/slot-policy.mjs'
import {
  matchContext,
  matchesResourceViewer,
  selectMapping,
  mappingKeys,
} from '../contracts/mappings.mjs'
import { currentText } from '../sdk/i18n'
export const protectedOwner = Symbol('protectedOwner')
export type Context = Record<string, any>
export type Contribution = {
  [protectedOwner]?: string
  slot: string
  id: string
  order?: number
  when?: (ctx: Context) => boolean
  view?: any
  [key: string]: any
}
export function matchesCondition(condition: Context | undefined, ctx: Context): boolean {
  return matchContext(condition, ctx)
}
export type SlotPolicy = {
  id: string
  mode?: string
  selectable?: boolean
  mapping?: { key: string; keys?: never } | { keys: string[]; key?: never }
}
/**
 * Identify a choice by both plugin ID and contribution ID.
 * @example
 * const choice: SlotChoice = { owner: 'outline', id: 'outline.markdown' }
 */
export type SlotChoice = { owner: string; id: string }
/**
 * Mapping rows are keyed by token. Manage defaults with useSlotMappings.
 * @example
 * const mappings: Associations = useStudio().config.slotAssociations ?? {}
 */
export type Associations = Record<string, SlotChoice>
const position = Symbol('position')
export class Registry {
  policies = new Map<string, SlotPolicy>()
  define(policy: SlotPolicy) {
    if (!isProtectedSlot(policy.id) && !this.policies.has(policy.id))
      this.policies.set(policy.id, policy)
  }
  resolve(
    slot: string,
    ctx: Context,
    preferences: Associations = {},
    request?: Partial<SlotChoice>,
  ) {
    const policy = this.policies.get(slot)
    const keys = mappingKeys(policy?.selectable ? policy.mapping : undefined)
    const rows = this.get(slot, ctx).filter((r) => r.view || r.create || r.converter)
    const choice = selectMapping(slot, keys, ctx, rows, preferences, request, r => (r as any)[position] ?? r)
    const { choices } = choice
    const labels = new Map<string, number>()
    for (const r of choices) labels.set(r.title || r.id, (labels.get(r.title || r.id) ?? 0) + 1)
    const label = (r: Contribution) =>
      (labels.get(r.title || r.id) ?? 0) > 1
        ? (r.title || r.id) + ' · ' + r.owner + ' / ' + r.id
        : r.title || r.id
    return { ...choice, label }
  }
  changed = () => {}
  items: Contribution[] = []
  commands = new Map<string, (args: any) => any>()
  events = new Map<string, Set<(args: any) => any>>()
  add(row: Contribution) {
    if (isProtectedSlot(row.slot) && (!row[protectedOwner] || row[protectedOwner] !== row.owner)) return () => {}
    if (row.replaces && (!row.view || !allowsViewReplacement(row.slot))) return () => {}
    const existing = this.items.find(x=>x.id===row.id && x.slot===row.slot && x.owner===row.owner)
    if (existing && (row.owner || !row.view))
      throw Error('Duplicate contribution ' + row.id)
    this.items.push(row)
    return () => { this.items = this.items.filter(x=>x!==row) }
  }
  get(slot: string, ctx: Context = {}) {
    const item = ctx.item
    const types =
      slot === 'resource.views' && item?.dir
        ? this.items.filter((t) => t.slot === 'project.types')
        : []
    const matches = (x: Contribution) => {
      if (
        x.slot !== slot ||
        (isProtectedSlot(slot) && !x[protectedOwner]) ||
        (item?.sourceBlob && (!x[protectedOwner] || x[protectedOwner] !== x.owner)) ||
        (x.when && !x.when(ctx))
      )
        return false
      if (slot === 'resource.views') return matchesResourceViewer(x, ctx, types)
      if (
        !matchesCondition(x.condition, ctx) ||
        (x.match && (item?.dir !== x.match.dir || !x.match.extensions.includes(item.ext)))
      )
        return false
      if (x.excludesResourceContract &&
          item?.resourceCapabilities?.[x.excludesResourceContract.contract]?.version === x.excludesResourceContract.version) return false
      if (x.requiresResourceContract &&
          item?.resourceCapabilities?.[x.requiresResourceContract.contract]?.version !== x.requiresResourceContract.version) return false
      if (!item) return true
      if (!item.dir) return !x.projectType && slot !== 'project.types' && slot !== 'project.icon'
      if (!item.projectState) return true
      const resolved = item.projectState === 'resolved' && !!item.projectType
      if (x.projectType && (!resolved || x.projectType !== item.projectType)) return false
      if (slot === 'project.types' || slot === 'project.icon')
        return resolved && item.projectType === x.owner + ':' + x.id
      return true
    }
    // Bind replacements at lookup time so registration order and unloading
    // cannot strand a replacement or relax the target's condition.
    const qualified = this.policies.get(slot)?.selectable || isOwnerScoped(slot)
    const bases = new Map<string,Contribution>()
    const overrides:Contribution[]=[]
    for(const row of this.items){
      if(row.slot!==slot)continue
      if(row.replaces){overrides.push(row);continue}
      const key=qualified || !allowsViewReplacement(slot) || !row.view ? JSON.stringify([row.owner,row.id,bases.size]) : row.id
      if(bases.has(key))overrides.push(row)
      else bases.set(key,row)
    }
    return [...bases.values()]
      .filter(matches)
      .sort((a,b)=>(a.order||0)-(b.order||0))
      .map(row=>{
        if(ctx.item?.sourceBlob || !row.view)return row
        const replacement=overrides.filter(x=>x.id===row.id && (!x.replaces || x.replaces===row.owner) && matches(x))
          .sort((a,b)=>(a.order||0)-(b.order||0) || String(a.owner).localeCompare(String(b.owner)))[0]
        return replacement ? {...replacement,[position]:row} : row
      })
      .map((row) =>
        typeof row.title === 'string' ? { ...row, title: currentText(row.title) } : row,
      )
  }
  command(id: string, handler: (a: any) => any) {
    if (this.commands.has(id)) throw Error('Duplicate command ' + id)
    this.commands.set(id, handler)
    this.changed()
    return () => {
      this.commands.delete(id)
      this.changed()
    }
  }
  run(id: string, a?: any) {
    const fn = this.commands.get(id)
    if (!fn) throw Error('Command unavailable ' + id)
    return fn(a)
  }
  on(id: string, fn: (a: any) => any) {
    if (!this.events.has(id)) this.events.set(id, new Set())
    const list = this.events.get(id)!
    list.add(fn)
    return () => {
      list.delete(fn)
    }
  }
  emit(id: string, a: any) {
    for (const fn of this.events.get(id) || [])
      try {
        fn(a)
      } catch (e) {
        console.error(e)
      }
  }
  filter(id: string, a: any) {
    return this.get(id).reduce((v, row) => {
      try {
        return row.filter(v)
      } catch {
        return v
      }
    }, a)
  }
}
