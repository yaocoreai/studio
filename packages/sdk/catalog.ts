import { subscribe as observe } from './subscriptions'
import { useMemo, useEffect } from 'react'
import { useStudio } from './index'

type Label = {
  title?: string
  titleEn?: string
  description?: string
  descriptionEn?: string
  since?: string
  deprecated?: string
  example?: string
}
export type Schema = {
  type: string
  enum?: unknown[]
  properties?: Record<string, Schema>
  required?: string[]
  items?: Schema
  description?: string
}
export type ServiceDescriptor = Label & {
  implements?: string
  protocol?: string
  resourceOperation?: 'stat' | 'list' | 'read' | 'write' | 'open'
  expose?: ('cli' | 'mcp')[]
  exampleConsumes?: string[]
  runtime?: 'host' | 'view' | 'server'
  version?: number
  effect?: string
  permissions?: string[]
  id: string
  input?: Schema
  output?: Schema
}
/**
 * Providers use mode to allow one or many views. A selectable single slot groups choices by the ordered context paths in mapping.keys.
 * @example
 * const panel: SlotDescriptor = { id: 'demo.panel', mode: 'single', selectable: true, mapping: { keys: ['data.kind','data.format'] } }
 */
export type SlotDescriptor = Label & {
  id: string
  mode?: 'single' | 'multiple'
  selectable?: boolean
  mapping?: { key: string; keys?: never } | { keys: string[]; key?: never }
  context?: Record<string, string>
  multiple?: boolean
  replaceable?: boolean
}
export type SettingDescriptor = Label & {
  key: string
  type: string
  access: 'read' | 'readwrite'
  default: unknown
  enum?: unknown[]
}
export type PluginDescriptor = {
  id: string
  title: string
  version: string
  apiVersion: number
  active: boolean
  contracts?: Array<{
    id: string; version: number; kind: 'service' | 'action' | 'project'
    selection?: 'single' | 'multiple' | 'pipeline'
    schema?: Schema; input?: Schema; output?: Schema
    permissions?: string[]; effect?: string; group?: string; defaultProvider?: string
  }>
  exposedSlots: SlotDescriptor[]
  contributions: {
    id: string
    slot: string
    title?: string
    role?: string
    acceptsUri?: boolean
    tree?: boolean
    presentation?: 'package' | 'folder'
    identify?: { allFiles?: string[]; anyFiles?: string[]; allDirectories?: string[] }
    projectType?: string
    search?: 'deny'|'self'|'traverse'|'delegate'|{files?:string[];directories?:string[];projects?:true}
    inlineToolbar?: boolean
    viewerCapabilities?: Partial<Record<'preview' | 'edit' | 'convert' | 'export' | 'embed' | 'text', boolean>>
    openWith?: string[]
    match?: { extensions: string[]; dir: boolean }
    condition?: Record<string, unknown>
    order?: number
    converter?: { targets: string[]; operation: 'import' | 'export'; service: string }
    create?: {
      schema: Record<string, unknown>
      uiSchema?: Record<string, unknown>
      template: unknown
      variants?: Record<string, unknown>
    }
    render?: boolean
    command?: string
  }[]
  actions: ServiceDescriptor[]
  contexts: ServiceDescriptor[]
  events: ServiceDescriptor[]
  services: ServiceDescriptor[]
  keybindings: { id: string; title: string; titleEn?: string; keys?: string; primary?: string; secondary?: string; scope: string }[]
  commands: { id: string; title: string; slot?: string }[]
  settings: SettingDescriptor[]
  dependencies: string[]
  consumes: (string | { contract: string; version: number; optional?: true })[]
  consumesSettings: string[]
  permissions: string[]
  hostServices: string[]
}
/**
 * Public declarations, including inactive owners. Discovery grants no access.
 * @example
 * const catalog = useExtensionCatalog()
 * const slots = catalog.slots().filter(s => s.active)
 */
export function useExtensionCatalog() {
  const { catalog } = useStudio()
  return useMemo(() => {
    const list = structuredClone(catalog ?? [])
    const all = <T>(rows: (p: PluginDescriptor) => T[]) =>
      list.flatMap((p) => rows(p).map((r) => ({ ...r, owner: p.id, active: p.active })))
    return {
      plugins: () => list,
      plugin: (id: string) => list.find((p) => p.id === id),
      slots: () => [
        { id: 'shell.root', owner: 'Studio', multiple: false, active: true },
        ...all((p) => p.exposedSlots),
      ],
      actions: () => all((p) => (p.actions || []).map((s) => ({ ...s, id: p.id + '.' + s.id }))),
      events: () => all((p) => (p.events || []).map((s) => ({ ...s, id: p.id + '.' + s.id }))),
      contexts: () => all((p) => (p.contexts || []).map((s) => ({ ...s, id: p.id + '.' + s.id }))),
      services: () => all((p) => p.services.map((s) => ({ ...s, id: p.id + '.' + s.id }))),
      keybindings: () => all((p) => p.keybindings || []),
      commands: () => all((p) => p.commands.map((s) => ({ ...s, id: p.id + '.' + s.id }))),
      settings: () => all((p) => p.settings),
    }
  }, [catalog])
}
/**
 * Environment-scoped public settings. Cross-plugin access requires consumesSettings.
 * Pin a draft with snapshot(key) and pass its revision to set, even after subscription updates.
 * @example
 * const prefs = usePluginSettings('outline')
 * useEffect(() => prefs.subscribe('showTitle', console.log), [prefs])
 */
export function usePluginSettings(owner: string) {
  const { api, revision } = useStudio()
  const model = useMemo(() => {
    const disposers = new Set<() => void>()
    const versions = new Map<string, string>()
    async function snapshot(key: string): Promise<{ value: unknown; revision: string }> {
      const result = await api('pluginSetting', { owner, key, action: 'read' })
      versions.set(key, result.revision)
      return { value: result.value, revision: result.revision }
    }
    async function get(key: string) {
      return (await snapshot(key)).value
    }
    async function set(key: string, value: unknown, expectedRevision = versions.get(key)) {
      const result = await api('pluginSetting', {
        owner,
        key,
        action: 'write',
        value,
        revision: expectedRevision,
      })
      versions.set(key, result.revision)
      return result.value as unknown
    }
    function subscribe(
      key: string,
      listener: (value: unknown) => void,
      onError?: (error: unknown) => void,
    ) {
      const stop = () => {
        dispose()
        disposers.delete(stop)
      }
      disposers.add(stop)
      const dispose = observe({ kind: 'setting', owner, key }, async (_, signal) => {
        const result = await api('pluginSetting', { owner, key, action: 'read' }, signal)
        if (signal.aborted) return
        versions.set(key, result.revision)
        listener(result.value)
      }, e => {
        stop()
        onError?.(e)
      })
      return stop
    }
    return {
      public: { get, snapshot, set, subscribe },
      dispose: () => disposers.forEach((stop) => stop()),
    }
  }, [owner, api, revision])
  useEffect(() => model.dispose, [model])
  return model.public
}

import { mappingKeys, mappingContext, mappingToken, mappingTuples } from '../contracts/mappings.mjs'
import { type Associations, type Context, type SlotChoice } from '../core'
export type { SlotChoice, Associations }
/**
 * Read type mappings. A view granted state.write can save one row with set(token, choice) or reset it by omitting choice.
 * @example
 * const { rows, set } = useSlotMappings()
 * const row = rows.find(r => r.slot === 'resource.views' && r.ctx.item?.dir === false && r.type === '.md')
 * const reset = () => row && set(row.token)
 */
export function useSlotMappings() {
  const s = useStudio()
  const preferences: Associations = s.config.slotAssociations ?? {}
  const rows = useMemo(() => {
    const types = new Map<
      string,
      { slot: string; type: string; ctx: Context; owners: Set<string> }
    >()
    function add(slot: string, values: (string | boolean | number)[], owner: string) {
      const policy = s.registry.policies.get(slot)
      const keys = mappingKeys(policy?.selectable ? policy.mapping : undefined)
      const token = mappingToken(slot, keys, values)
      if (!token) return
      const row = types.get(token) ?? {
        slot,
        type: keys.includes('item.ext')
          ? String(values[keys.indexOf('item.ext')])
          : values.map(String).join(' · '),
        ctx: mappingContext(keys, values),
        owners: new Set<string>(),
      }
      row.owners.add(owner)
      types.set(token, row)
    }
    for (const plugin of s.catalog ?? [])
      for (const r of plugin.contributions) {
        const policy = s.registry.policies.get(r.slot)
        if ((!r.render && !r.create && !r.converter) || !policy?.selectable || !policy.mapping)
          continue
        for (const values of mappingTuples(r, mappingKeys(policy.mapping)))
          add(r.slot, values, plugin.id)
      }
    for (const [token, choice] of Object.entries(preferences)) {
      try {
        const [slot, ...values] = JSON.parse(token)
        if (typeof slot === 'string' && typeof choice?.owner === 'string')
          add(slot, values, choice.owner)
      } catch {}
    }
    return Array.from(types, ([token, row]) => {
      const result = s.registry.resolve(row.slot, row.ctx, preferences)
      const available = result.token === token
      return {
        ...row,
        token,
        saved: preferences[token],
        reason: available ? result.reason : 'unavailable',
        diagnostics: result.diagnostics,
        preferred: available ? result.preferred : undefined,
        automatic: available ? result.automatic : undefined,
        choices: available ? result.choices : [],
      }
    }).sort((a, b) => a.type.localeCompare(b.type) || a.token.localeCompare(b.token))
  }, [s.registry, s.catalog, s.config.slotAssociations, s.config.language])
  function set(token: string, choice?: SlotChoice) {
    const row = rows.find((r) => r.token === token)
    if (
      !row ||
      (choice && !row.choices.some((c) => c.id === choice.id && c.owner === choice.owner))
    )
      return
    s.configure('slotAssociations', {
      token,
      choice: choice ? { owner: choice.owner, id: choice.id } : null,
    })
  }
  return { rows, set }
}
