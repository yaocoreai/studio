import { packaged } from './package-source.mjs'
import {validConsumption} from '../contracts/resources.mjs'
import { allowsViewReplacement } from '../contracts/slot-policy.mjs'
import { contributions } from '../contracts/contributions.mjs'
import { grantedHostServices } from '../contracts/descriptors.mjs'
import { cliText } from './language.mjs'

const descriptions = {
  INTEGRITY_FAILED: 'Plugin files changed, are missing or cannot be verified.',
  SOURCE_CONFLICT: 'Package identity conflicts with the installation record.',
  GRANT_MISMATCH: 'Recorded grants differ from the plugin manifest.',
  INVALID_MANIFEST_OR_ENTRY: 'Invalid plugin manifest or entry point.',
  HISTORY_UNAVAILABLE: 'Previous grants could not be verified.',
  PENDING_TRUST: 'Local approval is pending.',
  ADDED_GRANTS: 'New permissions or dependencies since the previous installation.',
  FILE_OR_MANAGEMENT_ACCESS: 'Requests file or extension management access.',
  SCOPED_WRITE_OR_ACTION: 'Requests write or action permissions.',
  CROSS_PLUGIN_SETTINGS_WRITE: 'Requests changes to another plugin’s settings.',
  VIEW_OVERRIDE: 'May replace a built-in view or the root layout.',
}

const actions = {
  blocked: 'Verify the plugin files, package and grants before reinstalling from a trusted source.',
  review: 'Review these capabilities and the publisher before granting access.',
  notice: 'Check the plugin source and the affected views.',
}

// These are the install-time declarations recorded in the environment, not live tokens.
const grantFields = ['permissions', 'consumes', 'consumesSettings']
export function validGrantRecord(row) {
  return grantFields.every(
    (field) =>
      row[field] === undefined ||
      (Array.isArray(row[field]) && row[field].every((v) => field === 'consumes' ? validConsumption(v) : typeof v === 'string')),
  )
}

function sameGrant(a,b){
  return a===b || (a && b && typeof a==='object' && typeof b==='object' && validConsumption(a) && validConsumption(b) && a.contract===b.contract && a.version===b.version)
}
export function matchesGrants(row, meta) {
  return grantFields.every((field) => {
    const grants = row[field] ?? []
    const declared = meta[field] ?? []
    return (
      Array.isArray(grants) &&
      Array.isArray(declared) &&
      grants.every((item) => declared.some(v => sameGrant(v,item))) &&
      declared.every((item) => grants.some(v => sameGrant(v,item)))
    )
  })
}

export function diagnosePlugin(row, catalog, previous, candidate = false, locale) {
  const { meta, id, version, active, pending, source } = row
  const findings = []
  const add = (level, code, evidence) =>
    findings.push({ level, code, message: cliText(descriptions[code], locale), evidence })
  const origin = source === 'builtin' && Object.hasOwn(catalog,id) ? 'official' : row.localBuild ? 'local' : source
  let services = []
  if (row.changed) add('blocked', 'INTEGRITY_FAILED')
  else if (!meta) add('blocked', row.validationIssue || 'INVALID_MANIFEST_OR_ENTRY')
  else {
    if (Object.hasOwn(catalog,id) ? source !== 'builtin' : !packaged(row)) add('blocked','SOURCE_CONFLICT')
    const grants = source === 'builtin' ? catalog[id] ?? {} : row
    if (!matchesGrants(grants, meta)) add('blocked', 'GRANT_MISMATCH')
    services = grantedHostServices(meta, grants.permissions)
    if (row.historyUnavailable) add('notice', 'HISTORY_UNAVAILABLE')
    if (pending) add('notice', 'PENDING_TRUST')
    if (previous && !previous.removed) {
      for (const field of grantFields) {
        const added = (meta[field] || []).filter((value) => !previous[field]?.some(grant=>sameGrant(grant,value)))
        if (added.length) add('review', 'ADDED_GRANTS', { field, added, from: previous.version })
      }
    }
    const sensitive = (meta.permissions || []).filter((p) =>
      ['read', 'write', 'manage'].includes(p),
    )
    if (sensitive.length) add('review', 'FILE_OR_MANAGEMENT_ACCESS', sensitive)
    const external = (meta.permissions || []).filter(
      (p) => p.endsWith('.write') || p.endsWith('.run'),
    )
    if (external.length) add('review', 'SCOPED_WRITE_OR_ACTION', external)
    const settings = (meta.consumesSettings || []).filter((p) => p.endsWith(':write'))
    if (settings.length) add('review', 'CROSS_PLUGIN_SETTINGS_WRITE', settings)
    const providers = Object.values(catalog)
    for (const { slot, id: view, render } of contributions(meta, providers)) {
      if (!render || !allowsViewReplacement(slot)) continue
      const owner = providers.find((p) => p.id !== id &&
        p.contributions?.some((c) => c.render && c.slot === slot && c.id === view),
      )
      if (slot === 'shell.root' || owner)
        add('review', 'VIEW_OVERRIDE', { slot, view, owner: owner?.id })
    }
  }
  const level =
    ['blocked', 'review', 'notice'].find((l) => findings.some((f) => f.level === l)) || 'clear'
  return {
    id,
    version,
    origin,
    packageName: row.packageName,
    active: candidate ? undefined : !!active,
    level,
    findings,
    services,
    action: actions[level] && cliText(actions[level], locale),
  }
}

export function securityReport(plugins) {
  const summary = { blocked: 0, review: 0, notice: 0, clear: 0 }
  for (const plugin of plugins) summary[plugin.level]++
  return { summary, plugins }
}
