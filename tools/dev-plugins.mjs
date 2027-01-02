import fs from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { dirname, join } from 'node:path'
import { fingerprint, localPlugin } from '../packages/cli/plugin-development.mjs'
import { approveWorkers } from '../packages/cli/worker-approval.mjs'
import { digest as artifactDigest } from '../packages/services/extension-store.mjs'
import { json, exists } from '../packages/services/files.mjs'
import { check, idPattern } from '../packages/contracts/index.mjs'

function sourceIdentity(source) {
  const stat = fs.lstatSync(source)
  check(stat.isDirectory() && fs.realpathSync(source) === source, 'Invalid development source')
  return JSON.stringify([source, stat.dev, stat.ino, stat.birthtimeMs])
}

// Source builds may load executable dependencies. Only inspect manifests before consent.
function candidates(opts, env, previousSources) {
  const selected = new Map()
  let installed
  if (!opts.dev || opts.detached || opts.readonly || opts.dryRun) return []
  for (const home of [opts.home, ...(env.globalLock ? [dirname(env.globalLock)] : [])]) {
    const parent = join(home, 'plugins')
    if (!exists(parent)) continue
    if (!fs.lstatSync(parent).isDirectory() || fs.realpathSync(parent) !== parent) {
      console.warn('Studio · Skipping linked development directory', JSON.stringify(parent))
      continue
    }
    for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
      const id = entry.name
      if (!entry.isDirectory() || !idPattern.test(id) || selected.has(id)) continue
      installed ??= new Map(
        env
          .inspect()
          .filter((row) => row.type === 'plugin')
          .map((row) => [row.id, row]),
      )
      const previous = installed.get(id)
      if (
        previous &&
        (!previous.active ||
          previous.source === 'builtin' ||
          (home !== opts.home && previous.installationHome === opts.home))
      )
        continue
      const source = join(parent, id)
      let identity
      try {
        identity = sourceIdentity(source)
        const pkg = json(join(source, 'package.json'), null)
        if (
          pkg?.studio?.type !== 'plugin' ||
          pkg.studio.compiled ||
          !pkg.studio.id
        )
          continue
        const meta = pkg.studio
        check(meta?.id === id, 'Plugin ID mismatch')
        selected.set(id, {
          id,
          source,
          identity,
          permissions: meta.permissions ?? [],
          requires: meta.requires ?? [],
        })
      } catch (error) {
        // A partially written manifest must not discard a working preview.
        const prior = previousSources.get(id)
        if (identity && prior?.candidate.identity === identity) selected.set(id, prior.candidate)
        else console.warn('Studio · Development plugin skipped', id, error.message)
      }
    }
  }
  // Preview providers before their dependents. Missing dependencies fail validation.
  const ordered = [],
    seen = new Set()
  function visit(row) {
    if (!row || seen.has(row.id)) return
    seen.add(row.id)
    if (Array.isArray(row.requires)) for (const id of row.requires) visit(selected.get(id))
    ordered.push(row)
  }
  for (const row of selected.values()) visit(row)
  return ordered
}

async function confirmSource(row) {
  if (!process.stdin.isTTY || !process.stderr.isTTY) return false
  const terminal = createInterface({
    input: process.stdin,
    output: process.stderr,
    historySize: 0,
  })
  try {
    process.stderr.write(
      'Studio · Build and watch this plugin for this session? Build dependencies run with your OS privileges.\n' +
        JSON.stringify(row) +
        '\n',
    )
    return (
      (await terminal.question('Trust this development source? [y/N] ')).trim().toLowerCase() ===
      'y'
    )
  } finally {
    terminal.close()
  }
}

export async function developmentPlugins(
  opts,
  env,
  approve = approveWorkers,
  trust = confirmSource,
) {
  const previews = new Map()
  const grants = new Map()
  opts.workerGrants = grants
  const edits = new Map()
  const attempted = new Map()
  const failed = new Map()
  let current = env
  let server,
    timer,
    scanning = false,
    closed = false
  const runtime = {
    ...env,
    load: () => current.load(),
    inspect: (accept) => current.inspect(accept),
  }
  const onEdit = (tab, dirty) => (dirty ? edits.set(tab, Date.now()) : edits.delete(tab))
  function dirty() {
    for (const [tab, time] of edits) if (Date.now() - time > 90000) edits.delete(tab)
    return edits.size > 0
  }
  function compose(rows) {
    current = env
    for (const { id } of rows) {
      const entry = previews.get(id)
      if (entry) current = entry.preview.overlay(current)
    }
  }
  function remove(id) {
    previews.get(id)?.preview.close()
    previews.delete(id)
    grants.delete(id)
    attempted.delete(id)
    failed.delete(id)
  }
  function close() {
    closed = true
    clearInterval(timer)
    server?.off('dev-edit', onEdit)
    server?.off('close', close)
    for (const id of previews.keys()) remove(id)
    current = env
    grants.clear()
  }
  async function add(candidate) {
    const { id, source } = candidate
    let stamp
    try {
      check(idPattern.test(id), 'Invalid development plugin ID')
      const existing = env.inspect().find((row) => row.type === 'plugin' && row.id === id)
      if (existing && !existing.active) throw Error('Existing extension is inactive')
      const checkSource = () =>
        check(sourceIdentity(source) === candidate.identity, 'Development directory replaced')
      check(await trust(candidate), 'Development source not approved')
      checkSource()
      stamp = fingerprint(source)
      if (closed || dirty()) {
        attempted.delete(id)
        return
      }
      const preview = await localPlugin('dev', source, {
        opts,
        env: runtime,
        yes: true,
        development: {
          id,
          edits,
          checkSource,
          async prepare({ meta, path }) {
            if (meta.runtime !== 'server') return
            const digest = artifactDigest(path)
            if (grants.get(id) === digest) return
            console.log('Studio · Worker development plugin', id, JSON.stringify(source))
            const approved = await approve([{ meta }], () => path, opts.root, opts.readonly, Object.values(env.productCatalog()).find(m => m.server?.verifier))
            check(approved.get(id) === digest, 'Worker changed during approval')
            // Publish the grant only when the reviewed generation replaces the running view.
            return () => grants.set(id, digest)
          },
        },
      })
      try {
        checkSource()
      } catch (error) {
        preview.close()
        remove(id)
        throw error
      }
      if (closed || dirty()) {
        preview.close()
        remove(id)
        return
      }
      previews.set(id, { candidate, preview })
      if (server) preview.watch(server)
      console.log('Studio · Development plugin ready', id)
    } catch (error) {
      if (stamp && !closed) failed.set(id, stamp)
      console.warn('Studio · Development plugin skipped', id, error.message)
    }
  }
  async function scan() {
    if (closed || scanning || dirty()) return
    scanning = true
    try {
      const rows = candidates(opts, env, previews)
      const sources = new Map(rows.map((row) => [row.id, row.identity]))
      for (const [id, source] of attempted) if (sources.get(id) !== source) remove(id)
      compose(rows)
      for (const row of rows) {
        if (closed || dirty()) break
        if (failed.has(row.id) && fingerprint(row.source) !== failed.get(row.id)) remove(row.id)
        if (attempted.has(row.id)) continue
        attempted.set(row.id, row.identity)
        await add(row)
        if (!closed) compose(rows)
      }
    } finally {
      scanning = false
    }
  }
  await scan()
  return {
    runtime,
    watch(target) {
      server = target
      server.on('dev-edit', onEdit)
      server.once('close', close)
      for (const { preview } of previews.values()) preview.watch(server)
      timer = setInterval(
        () =>
          scan().catch((error) => console.warn('Studio · Development scan failed', error.message)),
        500,
      )
    },
    close,
  }
}
