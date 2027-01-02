import { packaged } from './package-source.mjs'
import {hostRecord,withHosts} from './host-profile.mjs'
import {packageMeta} from '../contracts/package.mjs'
import { githubSpec, downloadRelease } from './github-release.mjs'
import { randomUUID } from 'node:crypto'
import { authorizeInstall } from './install-trust.mjs'
import { formatTerminalPlan } from './terminal-plan.mjs'
import { verifyResources } from './extension-resources.mjs'
import { acquireRecovery, acquireWriter, retireWriter } from './update-lock.mjs'
import { diagnosePlugin, matchesGrants, securityReport, validGrantRecord } from './plugin-security.mjs'
import { pluginSource } from './plugin-storage.mjs'
import { independentUpdates, references, reconcileOwnership, assertCompatible, memberKey } from './toolkit-members.mjs'
import fs from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const runPackageTool = promisify(execFile)
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { check, idPattern, valid } from '../contracts/index.mjs'
import { managedProjectEnvironment, json, mkdir, atomic, exists, hash, inside, userStudioHome } from './files.mjs'
import { installedFormat, viewAssets } from '../contracts/project.mjs'
function checkInstalledView(meta, path) {
  check(meta.runtime!=='host','Select global packages with stu host use')
  check(meta.runtime!=='server','Use stu install for server workers')
  verifyResources(path,meta)
  installedFormat(meta)
  for (const name of viewAssets(meta))
    check(fs.lstatSync(join(path, name)).isFile(), "Missing view asset")
}
export const base = fileURLToPath(new URL('../../', import.meta.url))
export const version = json(join(base, 'package.json')).version
export const defaults = json(join(base, 'presets/default.json'), [])
const readMeta = dir => packageMeta(json(join(dir,'package.json')))
const key = (t, id) => t + ':' + id
import { digest, storePath, verifyStored, publishStored, withStoreRegistration } from './extension-store.mjs'
export { digest, storePath, verifyStored }
export function environment(options) {
  const { home, readonly } = options
  // A project lock alone cannot authorize installed code on a different machine or in a copied folder.
  function approval(row) {
    const trustDir = options.trustDir
    if (!trustDir || !packaged(row)) return
    const fingerprint = hash(
      JSON.stringify([
        home,
        row.id,
        row.hash,
        pluginSource(row),
        row.permissions, row.runtime,
      ]),
    )
    return join(trustDir, fingerprint)
  }
  function approve(row) {
    const path = approval(row)
    if (path) atomic(path, 'approved')
  }
  const lock = join(home, 'extensions.lock.json')
  const productCatalog = () => withHosts(json(join(base, 'dist/catalog.json'), {}))
  const protectedPlugin = (type, id) => type === 'plugin' && Object.hasOwn(productCatalog(), id)
  function requireMutable(type, id) {
    check(!protectedPlugin(type, id), "Extension ID reserved by the distribution")
  }
  const builtin = id => join(base, 'dist/plugins', id)
  function load() {
    const state = json(lock, { format: 1, entries: {} })
    check(state.format === 1 && state.entries && typeof state.entries === 'object', "Invalid environment manifest")
    for (const [k, r] of Object.entries(state.entries)) {
      check(
        typeof r?.id === 'string' && idPattern.test(r.id) &&
          (r.type === 'plugin' || r.type === 'skill') &&
          (r.source === 'builtin' || packaged(r)) &&
          k === key(r.type, r.id),
        "Invalid extension record in " + lock,
      )
      if (r.source === 'builtin' || r.type !== 'plugin') delete state.entries[k]
    }
    return state
  }
  function readInstalled(path, row, catalog) {
    const meta = valid(readMeta(path), row.type)
    check(meta.id === row.id)
    for (const field of ['host', 'view', 'viewScript', 'viewBundle']) {
      if (meta[field])
        check(fs.lstatSync(join(path, meta[field])).isFile(), 'Invalid entry point')
    }
    if (packaged(row)) {
      const pkg = json(join(path, 'package.json'))
      check(
        !Object.hasOwn(catalog, row.id) && pkg.name === row.packageName &&
          pkg.version === row.version && meta.version === row.version &&
          pkg.studio?.type === 'plugin' && pkg.studio.id === row.id,
        'SOURCE_CONFLICT',
      )
      check(Array.isArray(row.permissions) && matchesGrants(row, meta), 'GRANT_MISMATCH')
      check((meta.runtime??'isolated')===(row.runtime??'isolated'),'GRANT_MISMATCH')
      checkInstalledView(meta, path)
    }
    return meta
  }
  const inspect = (accept = () => true) => {
    const catalog = productCatalog()
    const state = load()
    const bundled = defaults.flatMap(id => {
      const meta = catalog[id]
      if (!meta) return []
      const value = Object.hasOwn(state.productState ?? {},id) ? state.productState[id] : null
      const path = builtin(id)
      const row = { type: 'plugin', id, path, source: 'builtin', version: meta.version,
        enabled: !value, removed: value === 'removed', hash: hash(JSON.stringify(meta)) }
      if (!accept(row)) return []
      try {
        const manifest = readInstalled(path, row, catalog)
        if (manifest.runtime === 'server' || meta.runtime === 'server') {
          check(meta.runtime === manifest.runtime && meta.server.entry === manifest.server.entry &&
            JSON.stringify(meta.permissions) === JSON.stringify(manifest.permissions) &&
            meta.workerDigest === digest(path), 'GRANT_MISMATCH')
          row.hash = meta.workerDigest
        }
        return [{ ...row, meta: manifest, active: row.enabled, changed: false }]
      } catch {
        return [{ ...row, active: false, changed: true, meta: null }]
      }
    })
    const installed = Object.values(state.entries)
      .filter(accept)
      .map((row) => {
        let path
        let changed = true,
          validationIssue,
          meta = null
        try {
          path = verifyStored(row.hash)
          changed = false
          meta = readInstalled(path, row, catalog)
        } catch (error) {
          if (['SOURCE_CONFLICT', 'GRANT_MISMATCH'].includes(error.message))
            validationIssue = error.message
        }
        const receipt = options.inherited && approval(row)
        const pending =
          !!receipt &&
          (!exists(receipt) ||
            fs.realpathSync(receipt) !== receipt ||
            !fs.lstatSync(receipt).isFile() ||
            fs.lstatSync(receipt).nlink !== 1 ||
            fs.lstatSync(receipt).size !== 8 ||
            fs.readFileSync(receipt, 'utf8') !== 'approved')
        return {
          ...row,
          installationHome: home,
          pending,
          validationIssue,
          path,
          changed,
          meta,
          active:
            !!meta &&
            !changed &&
            !pending &&
            !row.removed &&
            !!row.enabled,
        }
      })
    const hosts=Object.values(catalog).filter(hostRecord).map(meta=>({
      ...hostRecord(meta),type:'plugin',source:'npm',enabled:true,active:true,runtime:'host',permissions:meta.permissions,meta
    }))
    return [...bundled,...hosts.filter(accept), ...installed.filter(row=>!hosts.some(h=>h.id===row.id))]
  }
  function verifyBackup(row, catalog) {
    check(packaged(row), 'Snapshot mismatch')
    const path = verifyStored(row.hash)
    readInstalled(path, row, catalog)
    return path
  }
  function diagnose(row, catalog, locale) {
    let previous
    if (row.grantSnapshot && packaged(row) && row.meta) {
      try {
        check(typeof row.grantSnapshot === 'string' && /^[a-z0-9-]+$/.test(row.grantSnapshot))
        const snapshot = join(home, 'backups', row.grantSnapshot)
        const log = json(join(snapshot, 'snapshot.json'))
        const records = log.records.filter(r => r.k === key('plugin', row.id))
        check(records.length === 1)
        const { row: installed, old } = records[0]
        check(
          installed.id === row.id && installed.type === 'plugin' &&
            installed.version === row.version && installed.packageName === row.packageName &&
            installed.source === row.source && installed.repository === row.repository && installed.registry === row.registry && installed.integrity === row.integrity &&
            matchesGrants(installed, row.meta) && old?.type === 'plugin' && old.id === row.id &&
            packaged(old) && !old.removed && old.packageName === row.packageName,
        )
        verifyBackup(old, catalog)
        previous = old
      } catch {
        // Missing or inconsistent backups cannot establish a permission delta.
      }
    }
    return diagnosePlugin(
      { ...row, historyUnavailable: !!row.grantSnapshot && !previous }, catalog, previous, false, locale,
    )
  }
  function checkPrevious(row, locale) {
    if (!row || row.removed || row.type !== 'plugin') return
    const installed = inspect(r => r.type === 'plugin' && r.id === row.id)[0]
    check(installed, 'Invalid extension record')
    const report = diagnosePlugin(installed, productCatalog(), undefined, false, locale)
    check(report.level !== 'blocked', formatTerminalPlan('Extension security', report).trimEnd())
  }
  const mutex = join(home, '.updating')
  const journalFile = join(mutex, 'transaction.json')
  function restoreInterrupted() {
    const journal = json(journalFile, null)
    if (!journal) return
    check(journal.references === true && /^[a-zA-Z0-9-]+$/.test(journal.group),
      'Unrecognized transaction. Preserve the environment and recover with the original version.')
    if (load().lastTransaction === journal.group) return
    // An unpublished snapshot has no live reference. Never touch plugin sources or store contents.
    const snapshot = join(home, 'backups', journal.group)
    if (exists(snapshot)) {
      check(fs.realpathSync(snapshot) === snapshot && fs.lstatSync(snapshot).isDirectory())
      const file = join(snapshot, 'snapshot.json')
      if (exists(file)) fs.unlinkSync(file)
      fs.rmdirSync(snapshot)
    }
  }
  function write(fn, recoverRelease) {
    check(!readonly, "Read-only mode")
    mkdir(home)
    check(fs.realpathSync(home) === resolve(home), "Unverified link in environment path")
    for (const sub of [
      'backups',
      'storage',
      'cache',
      'logs',
    ]) {
      const path = join(home, sub)
      if (exists(path)) check(fs.realpathSync(path) === path, "Environment directory cannot be a link")
    }
    if (exists(mutex)) {
      check(fs.realpathSync(mutex) === mutex, "Update lock cannot be a link")
      const releaseFile = join(mutex, 'release.json')
      check(!exists(releaseFile) || recoverRelease, 'Interrupted update. Run studio update to recover.')
      acquireRecovery(mutex)
      if (exists(releaseFile)) {
        check(recoverRelease, 'Interrupted update. Run studio update to recover.')
        recoverRelease(mutex)
        retireWriter(mutex)
        return
      }
      restoreInterrupted()
      retireWriter(mutex)
    }
    acquireWriter(mutex)
    try {
      return fn(load())
    } finally {
      // Preserve unfinished journals if filesystem restoration itself failed.
      if (!exists(join(mutex, 'recovery-required')) && !exists(join(mutex, 'release.json')))
        retireWriter(mutex)
    }
  }
  function apply(changes, group, mutate = () => {}) {
    for (const { row, remove } of changes)
      if (!remove) requireMutable(row.type, row.id)
    return write((state) => withStoreRegistration(options, changes, () => {
      check(/^[a-zA-Z0-9-]+$/.test(group), 'Invalid transaction ID')
      const snapshot = join(home, 'backups', group)
      check(!exists(snapshot), 'Snapshot folder conflict. Try again.')
      const records = []
      for (const { row, from, remove, reviewedHash, previousHash } of changes) {
        const k = key(row.type, row.id)
        const old = state.entries[k]
        if (reviewedHash) check(old?.hash === previousHash, 'Package changed after preview. Review again.')
        if (old && !old.removed) {
          const previous = storePath(old.hash)
          if (exists(previous)) verifyStored(old.hash)
        }
        if (remove) {
          state.entries[k] = { ...row, enabled: false, removed: true }
        } else {
          check(reviewedHash && (!group.startsWith('undo-') || reviewedHash === row.hash), 'Snapshot mismatch')
          const path = publishStored(from, reviewedHash)
          const installed = { ...row, removed: false, hash: reviewedHash }
          readInstalled(path, installed, productCatalog())
          if (old && !old.removed) installed.grantSnapshot = group
          if (!group.startsWith('undo-')) approve(installed)
          state.entries[k] = installed
        }
        records.push({ k, old, row: state.entries[k] })
      }
      const log = { records, version: state.version, toolkits: state.toolkits || {} }
      mutate(state)
      reconcileOwnership(state)
      state.lastTransaction = group
      atomic(journalFile, { group, references: true })
      try {
        atomic(join(snapshot, 'snapshot.json'), log)
        atomic(lock, state)
      } catch (error) {
        try {
          restoreInterrupted()
        } catch (recoveryError) {
          atomic(join(mutex, 'recovery-required'), String(recoveryError))
          throw new AggregateError([error, recoveryError], 'Update failed. Recovery record kept.')
        }
        throw error
      }
    }))
  }
  function setProductState(id, value) {
    check(idPattern.test(id))
    write(state => {
      state.productState = { ...state.productState, [id]: value }
      atomic(lock, state)
    })
  }
  async function authorize(action, changes) {
    check(!readonly, 'Read-only mode')
    const members = changes.filter(c=>!c.remove && packaged(c.row)).map(c=>{
      const actual = digest(c.from)
      const previous = load().entries[key(c.row.type,c.row.id)]?.hash
      check(!c.reviewedHash || (c.reviewedHash===actual && c.previousHash===previous),'Package changed after preview. Review again.')
      c.reviewedHash = actual
      c.previousHash = previous
      return {...c.row,hash:c.reviewedHash}
    })
    if(!members.length)return
    const verifier=Object.values(productCatalog()).find(p=>p.server?.verifier)
    check(!verifier || inspect(r=>r.type==='plugin' && r.id===verifier.id).some(r=>r.active && (r.source==='builtin'||hostRecord(r.meta))),'Verifier unavailable')
    const consume=await authorizeInstall(productCatalog(), {action,scope:home===userStudioHome()?'global':'project',home,root:options.root||process.cwd(),members}, options.installReview)
    if (options.installReview && verifier) {
      check(inspect(r=>r.type==='plugin' && r.id===verifier.id).some(r=>r.active && (r.source==='builtin'||hostRecord(r.meta))),'Verifier unavailable')
    }
    consume()
  }
  async function rollback(prefix, dry) {
    const backup = join(home, 'backups')
    check(exists(backup), 'No snapshot available')
    const folder = fs
      .readdirSync(backup)
      .filter((n) => n.startsWith(prefix + '-') && /^\d+$/.test(n.slice(prefix.length + 1)))
      .sort()
      .at(-1)
    check(folder, "No snapshot available")
    const snapshot = join(backup, folder),
      log = json(join(snapshot, 'snapshot.json'))
    const changes = log.records.map(({ k, old, row }) => {
      check(
        row.type === 'plugin' && idPattern.test(row.id) &&
          k === key(row.type, row.id) && (!old || key(old.type, old.id) === k) &&
          (prefix.startsWith('toolkit-') || prefix === row.type + '-' + row.id),
        'Snapshot mismatch',
      )
      const from = old && !old.removed ? verifyBackup(old, productCatalog()) : undefined
      return { row: old || row, from, remove: !old || old.removed }
    })
    if (!dry) {
      await authorize('rollback',changes)
      apply(changes, 'undo-' + Date.now(), (state) => {
        if (prefix.startsWith('toolkit-')) state.toolkits = log.toolkits || {}
      })
      fs.renameSync(snapshot, snapshot + '.restored')
    }
    return folder
  }
  function toggle(type, id, enabled, dry = false) {
    check(type === 'plugin', 'Invalid extension type')
    if (!enabled) check(!references(load(), { type, id }).length, "Extension still referenced by a toolkit")
    if (!enabled)
      check(
        !inspect().some((r) => r.active && r.meta.requires?.includes(id)),
        "Other plugins depend on this extension",
      )
    check(idPattern.test(id))
    if (protectedPlugin(type, id)) {
      const row = inspect(r => r.id === id)[0]
      check(row && (enabled || !row.removed), 'Extension not found')
      if (enabled) check(row.meta && !row.changed, 'Repair the trusted distribution first')
      if (!dry) setProductState(id, enabled ? null : 'disabled')
      return { id, enabled }
    }
    const row = load().entries[key(type, id)]
    check(row && !row.removed, 'Extension not found')
    if (!dry)
      write((state) => {
        if (enabled) {
          const candidate = inspect().find((r) => r.type === type && r.id === id)
          check(candidate?.meta && !candidate.changed, "Extension modified or unreadable. Check the installation.")
          check(!candidate.pending, 'Approve this installation from a local terminal')
        }
        state.entries[key(type, id)].enabled = enabled
        atomic(lock, state)
      })
    return { id, enabled }
  }
  async function toolkit(action, id, flags = {}) {
    const state = load()
    const dry = flags['dry-run']
    if (action === 'list') return Object.values(state.toolkits || {})
    if (action === 'info') return state.toolkits?.[id]
    check(id, "Specify a toolkit")
    if (action === 'rollback') {
      check(idPattern.test(id), "Invalid toolkit ID")
      return rollback('toolkit-' + id, dry)
    }
    if (action === 'uninstall') {
      check(idPattern.test(id), "Invalid toolkit ID")
      const record = state.toolkits?.[id]
      check(record, "Toolkit not installed")
      const changes = []
      for (const member of record.members) {
        const row = state.entries[key(member.type, member.id)]
        if (
          row?.toolkit &&
          !row.removed &&
          !Object.values(state.toolkits).some(
            (t) =>
              t.id !== id && t.members.some((m) => m.type === member.type && m.id === member.id),
          )
        ) {
          check(
            !inspect().some(
              (r) =>
                r.active &&
                !record.members.some((m) => m.id === r.id) &&
                r.meta.requires?.includes(member.id),
            ),
            "External dependencies found",
          )
          changes.push({ row, remove: true })
        }
      }
      if (!dry)
        apply(changes, 'toolkit-' + id + '-' + Date.now(), (next) => delete next.toolkits[id])
      return changes.map((c) => ({ remove: c.row.id, type: c.row.type }))
    }
    check(action === 'install' || action === 'update', "Unknown toolkit action")
    const filename = action === 'update' ? state.toolkits?.[id]?.manifest : resolve(id)
    check(filename && exists(filename), "Toolkit JSON manifest required")
    const meta = json(filename)
    check(
      idPattern.test(meta.id) && Array.isArray(meta.members) && typeof meta.version === 'string',
      "Invalid toolkit manifest",
    )
    check(action !== 'update' || meta.id === id, "Toolkit ID changed")
    check(!Object.hasOwn(state.entries, key('plugin',meta.id)) && !protectedPlugin('plugin', meta.id), 'Collection ID already in use')
    const prepared = [],
      members = []
    const seen = new Set()
    try {
      for (const member of meta.members) {
        check(member.type === 'plugin' && member.id !== meta.id && idPattern.test(member.id), "Invalid member")
        check(
          typeof member.package === 'string' &&
            typeof member.version === 'string' &&
            /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(member.version),
          "Exact member version required",
        )
        check(!seen.has(memberKey(member)), "Duplicate toolkit member")
        seen.add(memberKey(member))
        assertCompatible(state, member, meta.id)
        const prior = load().entries[key(member.type, member.id)]
        if (prior && !prior.removed)
          check(prior.source === 'npm' && prior.packageName === member.package, "Member source mismatch")

        if (prior && !prior.removed && prior.version === member.version) {
          checkPrevious(prior, flags.locale)
          check(
            inspect().some((r) => r.id === member.id && r.type === member.type && !r.changed),
            "Member modified",
          )
        } else {
          check(!prior || prior.removed || prior.toolkit === meta.id, "Member managed by another source")
          const item = await manage(member.type, 'install', member.package + '@' + member.version, {
            ...flags,
            prepare: true,
            toolkit: meta.id,
          })
          prepared.push(item)
          if (prior?.registry && !prior.removed)
            check(prior.registry === item.row.registry, "Registry source changed")
          check(item.row.id === member.id, "Toolkit member ID mismatch")
          check(item.row.version === member.version && item.row.packageName === member.package, 'Version mismatch')
        }
        members.push({
          type: member.type,
          id: member.id,
          version: member.version,
          package: member.package,
        })
      }
      for (const item of prepared) {
        const manifest = readMeta(item.from)
        for (const dependency of manifest.requires || [])
          check(
            members.some((m) => m.id === dependency) ||
              inspect().some((r) => r.active && r.id === dependency),
            "Missing toolkit dependency " + dependency,
          )
      }
      const obsolete = []
      for (const member of state.toolkits?.[meta.id]?.members || []) {
        if (
          members.some((m) => memberKey(m) === memberKey(member)) ||
          references(state, member, meta.id).length
        )
          continue
        const row = state.entries[memberKey(member)]
        if (row?.toolkit && !row.removed) {
          checkPrevious(row, flags.locale)
          check(
            !inspect().some((r) => r.active && r.meta.requires?.includes(member.id)),
            "External dependencies found",
          )
          obsolete.push({ row, remove: true })
        }
      }
      const currentKit = state.toolkits?.[meta.id]
      const unchanged = action === 'update' && !prepared.length && !obsolete.length &&
        currentKit.version === meta.version && JSON.stringify(currentKit.members) === JSON.stringify(members)
      if (!dry && !unchanged) {
        if (!flags.yes) {
          const reports = prepared.map(item => item.security).filter(Boolean)
          if (reports.length) process.stderr.write(formatTerminalPlan('Collection security review', securityReport(reports)))
          check(false, "Review the toolkit installation and confirm with --yes")
        }
        await authorize(action,prepared)
        apply([...prepared, ...obsolete], 'toolkit-' + meta.id + '-' + Date.now(), (next) => {
          next.toolkits ||= {}
          next.toolkits[meta.id] = {
            id: meta.id,
            version: meta.version,
            manifest: filename,
            members,
          }
        })
      }
      return {
        id: meta.id,
        members,
        unchanged,
        removals: obsolete.map(({row}) => ({type: row.type, id: row.id})),
        changes: prepared.map(p => p.security ? { ...p.row, security: p.security } : p.row),
      }
    } finally {
      for (const item of prepared) fs.rmSync(item.temp, { recursive: true, force: true })
    }
  }
  async function manage(type, action, id, flags = {}) {
    if (type === 'toolkit') return toolkit(action, id, flags)
    check(type === 'plugin', 'Invalid extension type')
    const dry = flags['dry-run']
    if (action === 'list') return inspect().filter((r) => r.type === type && !r.removed)
    if (action === 'info') return inspect().find((r) => r.type === type && r.id === id)
    if (flags.all && action === 'update') {
      const result = []
      for (const r of independentUpdates(load()).filter(r => r.type === type)) {
        try {
          result.push(await manage(type, action, r.id, { ...flags, all: false }))
        } catch (e) {
          result.push({ id: r.id, error: e.message })
        }
      }
      return result
    }
    check(id, "Specify an extension")
    if (['enable', 'disable'].includes(action)) {
      if (action === 'disable')
        check(!references(load(), { type, id }).length, "Extension still referenced by a toolkit")
      if (action==='enable' && !dry) {
        const candidate=inspect(r=>r.type===type && r.id===id)[0]
        if(candidate?.meta && packaged(candidate) && (candidate.pending || (approval(candidate) && !exists(approval(candidate))))) {
          const row=load().entries[key(type,id)]
          await authorize('enable',[{row,from:candidate.path}])
          check(JSON.stringify(load().entries[key(type,id)])===JSON.stringify(row) && digest(candidate.path)===row.hash,'Installation changed')
          approve(row)
        }
      }
      return toggle(type, id, action === 'enable', dry)
    }
    if (action === 'rollback') {
      requireMutable(type, id)
      check(idPattern.test(id))
      check(!references(load(), {type,id}).length, 'Managed by toolkit')
      return rollback(type + '-' + id, dry)
    }
    const bundled = protectedPlugin(type, id)
    const old = bundled ? inspect(r => r.id === id)[0] : load().entries[key(type, id)]
    if (action === 'uninstall' || action === 'disable')
      check(!references(load(), { type, id }).length, "Extension still referenced by a toolkit")

    if (action === 'uninstall') {
      check(old && !old.removed, "Not installed")
      check(!inspect().some((r) => r.active && r.meta.requires?.includes(id)), "Dependencies found")
      if (!flags['allow-headless'] && !dry) {
        const roots = inspect().filter(
          (r) =>
            r.type === 'plugin' &&
            r.active &&
            (r.source === 'builtin'
              ? productCatalog()[r.id]?.contributions
              : r.meta.contributes?.slots
            )?.some((row) => row.slot === 'shell.root' && row.render),
        )
        check(roots.length !== 1 || roots[0].id !== id, "Confirm headless mode with --allow-headless")
      }
      if (bundled) {
        if (!dry) setProductState(id, 'removed')
        return { uninstall: id, path: old.path }
      }
      if (!dry) apply([{ row: old, remove: true }], type + '-' + id + '-' + Date.now())
      return { uninstall: id, path: storePath(old.hash) }
    }
    check(action !== 'update' || !old?.localBuild, 'Use studio extension deploy for a local build')
    check(
      action === 'install' || (action === 'update' && ['npm','github'].includes(old?.source) && !old.removed),
      "Select an independent npm or GitHub extension. Reinstall local archives from disk.",
    )
    if (action === 'update') {
      check(!old.toolkit && !references(load(), old).length, 'Managed by toolkit')
      checkPrevious(old, flags.locale)
    }
    const spec = action === 'install' ? id : old.source === 'github'
      ? 'github:' + old.repository + (flags.to && flags.to !== 'latest' ? '#' + flags.to : '')
      : old.packageName + '@' + (flags.to || 'latest')
    let retained = false
    const tmp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-pack-'))
    try {
      const github = githubSpec(spec)
      const local = !github && spec.endsWith('.tgz') && exists(resolve(spec))
      const source = options.installReview?.source ?? (github ? 'github' : local ? 'local' : 'npm')
      check(
        local || github || /^(?:@[\w.-]+\/)?[a-z0-9][\w.-]*(?:@[\w.-]+)?$/.test(spec),
        "Expected an npm package, github:OWNER/REPO or local .tgz",
      )
      const registry = source === 'npm' ? process.env.npm_config_registry || 'https://registry.npmjs.org/' : undefined
      if (registry) {
        const url = new URL(registry)
        check(!url.username && !url.password && !url.search && !url.hash, "Registry URL cannot include credentials")
      }
      if (old?.registry && action === 'update') check(old.registry === registry, "Registry source changed")
      if (options.installReview) check(local && action === 'install', 'INVALID_PACKAGE')
      let data, release
      if (github || local) {
        const { stageReviewArchive, stageLocalArchive } = await import('./review-archive.mjs')
        if (options.installReview) {
          release = options.installReview.release
          data = await stageReviewArchive(resolve(spec), tmp, options.installReview)
        } else if (github) {
          const download = await downloadRelease(spec, tmp)
          release = download.release
          data = await stageLocalArchive(download.path, tmp, { release })
        } else {
          data = await stageLocalArchive(resolve(spec), tmp)
        }
      } else {
        const result = await runPackageTool(
          'npm', ['pack', spec, '--ignore-scripts', '--json', '--registry', registry],
          { cwd: tmp, encoding: 'utf8', timeout: 60000 },
        )
        data = JSON.parse(result.stdout)[0]
      }
      check(typeof data.filename === 'string' && !/[\\/]/.test(data.filename) && data.filename.endsWith('.tgz'), 'Invalid package file')
      const tar = await import('tar')
      const maxSize = 64 * 1024 * 1024
      check(local || github || data.unpackedSize <= maxSize, "Package too large")
      let expanded = 0, count = 0
      let unsafeEntry = false
      await tar.x({
        file: join(tmp, data.filename),
        cwd: tmp,
        strict: true,
        filter: (name, e) => {
          expanded += e.size
          const allowed = expanded <= maxSize && ++count <= 65536 && /^package\//.test(name) && !name.split(/[\\/]/).includes('..') &&
            ['File', 'Directory'].includes(e.type)
          if (!allowed && !(name === 'package' && e.type === 'Directory')) unsafeEntry = true
          return allowed
        },
      })
      check(!unsafeEntry, 'Extension contains links')
      const src = join(tmp, 'package'),
        pkg = json(join(src, 'package.json'))
      check(pkg.studio?.type === type && idPattern.test(pkg.studio.id), "Missing Studio declaration")
      const m = valid(readMeta(src), type)
      if((local || github) && !options.installReview){
        check(typeof pkg.name==='string' && /^(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]*$/i.test(pkg.name),'Invalid package name')
        data.name=pkg.name
      }
      check(m.version === pkg.version && pkg.name === data.name, "Version mismatch")
      if (release) {
        check(pkg.version === release.tag.replace(/^v/,''), 'GitHub tag does not match package version')
        if (action === 'update' && (!flags.to || flags.to === 'latest')) {
          const numeric = value => value.split('-')[0].split('.').map(Number)
          const prior = numeric(old.version)
          const next = numeric(pkg.version)
          const index = next.findIndex((part,i) => part !== prior[i])
          check(index < 0 || next[index] > prior[index], 'GitHub latest release is older than installed version')
        }
      }
      check(validGrantRecord(m), 'Invalid grants')
      checkInstalledView(m, src)
      for (const field of ['host', 'view', 'viewScript', 'viewBundle'])
        if (m[field])
          check(/^[\w.-]+$/.test(m[field]) && fs.statSync(join(src, m[field])).isFile(), "Invalid entry point")
      requireMutable(type, m.id)
      check(!Object.hasOwn(load().toolkits ?? {}, m.id), 'Collection ID already in use')
      const prev = load().entries[key(type, m.id)]
      if (action === 'update')
        check(JSON.stringify(prev) === JSON.stringify(old), 'Package changed after preview. Review again.')
      check(
        !prev || prev.removed || (
          prev.packageName === pkg.name &&
          (prev.source === source || (prev.localBuild && flags.localBuild)) &&
          (source !== 'github' || prev.repository === release.repository)
        ),
        "ID in use by another source",
      )
      check(action === 'install' || m.id === id, "Extension ID mismatch")
      if (action === 'install') {
        if (!flags.prepare && prev && !prev.removed)
          check(!prev.toolkit && !references(load(), prev).length, 'Managed by toolkit')
        checkPrevious(prev, flags.locale)
      }
      if (prev && !prev.removed && prev.registry && source === 'npm')
        check(prev.registry === registry, 'Registry source changed')
      const row = {
        type,
        id: m.id,
        version: m.version,
        packageName: pkg.name,
        registry,
        integrity: data.integrity,
        ...(flags.localBuild && local ? { localBuild: true } : {}),
        permissions: m.permissions || [],
        ...(m.consumes?.length ? { consumes: m.consumes } : {}),
        ...(m.consumesSettings?.length ? { consumesSettings: m.consumesSettings } : {}),
        source,
        ...release,
        enabled: prev?.removed ? true : (prev?.enabled ?? true),
      }
      check(
        flags.prepare ||
          (m.requires || []).every((d) => inspect().some((r) => r.active && r.id === d)),
        "Missing required dependency",
      )
      assertCompatible(
        load(),
        { type, id: m.id, version: m.version, package: pkg.name },
        flags.toolkit,
      )
      const security = diagnosePlugin({ ...row, meta: m }, productCatalog(), prev, true, flags.locale)
      check(security?.level !== 'blocked', formatTerminalPlan('Extension security', security).trimEnd())
      const review = security ? { reviewedHash: digest(src), previousHash: prev?.hash } : {}
      // Reinstalling identical files would replace the last useful rollback snapshot.
      if (!dry && flags.integrity)
        check(row.integrity === flags.integrity, 'Package changed after preview. Review again.')
      if (action === 'update' && prev.version === row.version &&
          (review.reviewedHash ?? digest(src)) === prev.hash) {
        return { ...row, security, unchanged: true }
      }
      if (flags.prepare) {
        retained = true
        return {
          row: { ...row, toolkit: flags.toolkit },
          from: src,
          temp: tmp,
          security,
          ...review,
        }
      }
      if (!dry) {
        if (!flags.yes && security?.level === 'review') process.stderr.write(formatTerminalPlan('Extension security review', security))
        check(
          flags.yes ||
            (security?.level !== 'review' && !row.permissions.length &&
              !row.consumes?.length &&
              !row.consumesSettings?.length &&
              (!prev || prev.version.split('.')[0] === m.version.split('.')[0])),
          "Permissions or major version changed. Review with --dry-run and confirm with --yes.",
        )
        const change={ row: { ...row, toolkit: undefined }, from: src, ...review }
        if (options.submitPackage && action==='install') {
          if(data.filename!=='review.tgz') fs.renameSync(join(tmp,data.filename),join(tmp,'review.tgz'))
          return await options.submitPackage({
            id: m.id, packageName: pkg.name, stage: tmp.slice(-6), integrity: data.integrity,
            source, release, registry: registry && hash(registry),
          })
        }
        const delegated = action==='install' && row.localBuild && options.inherited &&
          (options.installReview?.localBuild ? options.installReview.allowLocal?.(m) : options.localApproval?.(m))
        if (delegated) {
          change.reviewedHash = digest(src)
          change.previousHash = prev?.hash
        } else await authorize(action,[change])
        apply(
          [change],
          type + '-' + m.id + '-' + Date.now(),
        )
      }
      return security ? { ...row, security } : row
    } finally {
      if (!retained) fs.rmSync(tmp, { force: true, recursive: true })
    }
  }
  return {
    lock,
    setProductState,
    inspect,
    diagnose,
    manage,
    toggle,
    rollback,
    productCatalog,
    isProduct:row=>!!hostRecord(row.meta),
    load,
    // Only a global release may recover its cross-component journal. The callback
    // stays synchronous so the normal writer lock covers the whole transaction.
    release: (run, recover) => {
      check(home === userStudioHome())
      return write(state => run(mutex, state), recover)
    },
    recover: () => {
      if (exists(mutex)) write(() => {})
    },
  }
}

// Keep the window's settings and storage fixed while the project lock appears or disappears.
export function folderExtensions(root, globalEnv, readonly) {
  const home = join(userStudioHome(),'projects',hash(root))
  if (home === dirname(globalEnv.lock)) return globalEnv
  const local = environment({
    root, home, readonly, inherited: true,
    trustDir: join(dirname(userStudioHome()), '.studio-trust'),
  })
  const layered = directoryExtensions(local, globalEnv)
  const selected = () => managedProjectEnvironment(home) ? layered : globalEnv
  return {
    ...layered,
    load() {
      const current = selected()
      return { ...current.load(), projectOverlay: current === layered }
    },
    inspect: (accept) => selected().inspect(accept),
    toggle: (...args) => selected().toggle(...args),
    manage: (...args) => selected().manage(...args),
  }
}

// Only extension discovery is layered. Settings, state and trust stay in their own environment.
export function directoryExtensions(local, globalEnv) {
  return {
    ...local,
    globalEnv,
    toggle(type, id, enabled, dry) {
      const state = local.load()
      const owner = Object.hasOwn(state.entries, key(type, id)) || Object.hasOwn(state.productState ?? {}, id)
      return (owner ? local : globalEnv).toggle(type, id, enabled, dry)
    },
    globalLock: globalEnv.lock,
    load() {
      const primary = local.load()
      const fallback = globalEnv.load()
      const toolkits = { ...primary.toolkits }
      for (const kit of Object.values(fallback.toolkits || {})) {
        const members = kit.members.filter(
          (m) => !Object.hasOwn(primary.entries, key(m.type, m.id)),
        )
        if (members.length) toolkits['global:' + kit.id] = { ...kit, members }
      }
      return { ...primary, toolkits, globalEntries: fallback.entries, globalProductState: fallback.productState }
    },
    inspect(accept) {
      const overrides = local.load().productState ?? {}
      const localRows = local.inspect(accept).filter(row =>
        row.source !== 'builtin' || Object.hasOwn(overrides, row.id))
      // Disabled and untrusted local copies must not fall through to a global copy.
      const claimed = new Set(localRows.map((r) => key(r.type, r.id)))
      const extra = globalEnv
        .inspect(accept)
        .filter((r) => !claimed.has(key(r.type, r.id)))
        .map((r) => ({ ...r, global: true }))
      return [...localRows, ...extra]
    },
  }
}


// Product code is bound by object identity. A project lock cannot claim a signed role.
export function productRegistry(profile, installed, product) {
  const owns = (type,id) => type === 'plugin' && product().rows.some(row=>row.id===id)
  function inspect(accept=()=>true) {
    const state=profile.load().productState ?? {}
    const productRows=product().rows.map(row=>{
      const value=state[row.id]
      return {...row,active:!value,enabled:!value,removed:value==='removed'}
    }).filter(accept)
    const extra=installed?.inspect(row=>row.type==='plugin' && !owns(row.type,row.id) && accept(row)) ?? []
    return [...productRows,...extra]
  }
  function change(id,value,dry) {
    if(value)check(!inspect().some(r=>r.active && r.meta?.requires?.includes(id)), 'Other plugins depend on this extension')
    if(!dry)profile.setProductState(id,value)
    return {id,enabled:!value}
  }
  return {
    ...(installed??profile),
    productCatalog:()=>({}),
    load:()=>({...installed?.load(),productState:profile.load().productState,composition:product().generation}),
    inspect,
    isProduct:row=>product().rows.some(p=>p.id===row.id && p.meta===row.meta && !p.preview),
    toggle:(type,id,on,dry)=>owns(type,id)?change(id,on?null:'disabled',dry):installed.toggle(type,id,on,dry),
    manage(type,action,id,flags={}){
      if(!owns(type,id))return installed.manage(type,action,id,flags)
      check(['enable','disable','uninstall'].includes(action),'Rebuild the product to replace a signed module')
      if(action==='uninstall' && flags['dry-run'])return {uninstall:id,path:product().rows.find(r=>r.id===id).path}
      return change(id,action==='uninstall'?'removed':action==='disable'?'disabled':null,flags['dry-run'])
    }
  }
}
