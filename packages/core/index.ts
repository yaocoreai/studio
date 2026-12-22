import { allowsViewReplacement, isProtectedSlot, isOwnerScoped } from '../contracts/slot-policy.mjs'
import {
  matchContext,
  matchesResourceViewer,
  genericMapping,
  mappingKeys,
  mappingToken,
  mappingValues,
} from '../contracts/mappings.mjs'
import { currentText } from '../sdk/i18n'
export const officialOwner = Symbol('officialOwner')
export type Context = Record<string, any>
export type Contribution = {
  [officialOwner]?: string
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
    const mapped = keys.length > 0
    const values = mappingValues(keys, ctx)
    const type = values.at(-1)
    const token = mappingToken(slot, keys, values)
    const saved = token ? preferences?.[token] : undefined
    const rows = this.get(slot, ctx).filter((r) => r.view || r.create || r.converter)
    const original = (r: Contribution): Contribution => (r as any)[position] ?? r
    const rank = (row: Contribution) => {
      const r = original(row)
      if (r.role === 'alternative') return 5
      if (r.role === 'fallback') return 4
      if (r.role === 'editor') return 3
      return r[officialOwner] ? 0 : 1
    }
    const generic = (r: Contribution) => genericMapping(original(r), keys)
    if (mapped) rows.sort((a, b) => Number(generic(a)) - Number(generic(b)) || rank(a) - rank(b))
    const choices = rows.filter((r) => !mapped || !r.openWith || r.openWith.includes(type))
    const labels = new Map<string, number>()
    for (const r of choices) labels.set(r.title || r.id, (labels.get(r.title || r.id) ?? 0) + 1)
    const label = (r: Contribution) =>
      (labels.get(r.title || r.id) ?? 0) > 1
        ? (r.title || r.id) + ' · ' + r.owner + ' / ' + r.id
        : r.title || r.id
    const automatic = rows.find((r) => !mapped || rank(r) < 5)
    const exact = choices.find((r) => saved?.owner === r.owner && saved?.id === r.id)
    const general =
      !automatic || generic(automatic)
        ? preferences?.[mappingToken(slot, keys, [values[0], '*'])]
        : undefined
    const preferred =
      exact ??
      (general
        ? choices.find((r) => generic(r) && r.owner === general.owner && r.id === general.id)
        : undefined)
    const primary = rows.filter(
      (r) =>
        (!original(r).role || original(r).role === 'primary') &&
        automatic &&
        generic(r) === generic(automatic),
    )
    const explicit = choices.find(
      (r) => request?.id === r.id && (!request.owner || request.owner === r.owner),
    )
    return {
      token,
      label,
      saved,
      preferred,
      choices,
      automatic,
      reason: explicit
        ? 'explicit'
        : preferred
          ? 'preference'
          : !automatic
            ? 'unavailable'
            : original(automatic).role || 'primary',
      diagnostics: [
        ...(saved && !exact ? ['missingPreference'] : []),
        ...(primary.length > 1 ? ['multiplePrimary'] : []),
        ...(!choices.length ? ['noMatch'] : []),
      ],
      current: explicit ?? preferred ?? automatic,
    }
  }
  changed = () => {}
  items: Contribution[] = []
  private replacements = new Map<Contribution, Contribution[]>()
  commands = new Map<string, (args: any) => any>()
  events = new Map<string, Set<(args: any) => any>>()
  add(row: Contribution) {
    if (isProtectedSlot(row.slot) && !row[officialOwner]) return () => {}
    // Independent providers can use the same local ID. Official replacements still
    // occupy the original position and are constrained by its match.
    const scoped = isOwnerScoped(row.slot)
    const qualified = this.policies.get(row.slot)?.selectable && row.owner && !row[officialOwner]
    const original = this.items.find(
      (x) =>
        x.id === row.id &&
        x.slot === row.slot &&
        (scoped ? x.owner === row.owner : !qualified || x[officialOwner] || x.owner === row.owner),
    )
    if (original) {
      // Multiple packs can contribute dictionaries for one locale.
      if (row.slot === 'ui.languages') {
        this.items.push(row)
        return () => {
          this.items = this.items.filter((entry) => entry !== row)
        }
      }
      if (!original[officialOwner] || row[officialOwner])
        throw Error('Duplicate contribution ' + row.id)
      if (
        !original.view ||
        !row.view ||
        !allowsViewReplacement(row.slot)
      )
        return () => {}
      const candidates = this.replacements.get(original) ?? []
      candidates.push(row)
      candidates.sort((a, b) => (a.order || 0) - (b.order || 0))
      this.replacements.set(original, candidates)
      return () => {
        const index = candidates.indexOf(row)
        if (index >= 0) candidates.splice(index, 1)
      }
    }
    this.items.push(row)
    return () => {
      this.replacements.delete(row)
      this.items = this.items.filter((x) => x !== row)
    }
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
        (isProtectedSlot(slot) && !x[officialOwner]) ||
        (x.when && !x.when(ctx))
      )
        return false
      if (slot === 'resource.views') return matchesResourceViewer(x, ctx, types)
      if (
        !matchesCondition(x.condition, ctx) ||
        (x.match && (item?.dir !== x.match.dir || !x.match.extensions.includes(item.ext)))
      )
        return false
      if (!item) return true
      if (!item.dir) return !x.projectType && slot !== 'project.types' && slot !== 'project.icon'
      if (!item.projectState) return true
      const resolved = item.projectState === 'resolved' && !!item.projectType
      if (x.projectType && (!resolved || x.projectType !== item.projectType)) return false
      if (slot === 'project.types' || slot === 'project.icon')
        return resolved && item.projectType === x.owner + ':' + x.id
      return true
    }
    // Resolve inside the official match and position, without inheriting its identity.
    return this.items
      .filter(matches)
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map((row) => {
        const replacement = !ctx.item?.sourceBlob && this.replacements.get(row)?.find(matches)
        return replacement ? { ...replacement, [position]: row } : row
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
