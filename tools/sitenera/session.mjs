import { accountApi } from './provision.mjs'
export { deployCloud } from './cloud.mjs'
export { processSessions } from './processes.mjs'
// Runs only in the approved native worker. Inputs come through the Studio view and file service.
import { projectModel, cloudTarget } from './project.mjs'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { isAbsolute, join, dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, realpathSync, rmSync, readFileSync, cpSync, lstatSync } from 'node:fs'
import {
  build,
  freePort,
  preview,
  prepareRuntime,
  sourceBytes,
  validateSnapshot,
  treeDigest,
  walk,
  edge,
} from './runtime.mjs'

const digest = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex')
const temp = () => realpathSync(mkdtempSync(join(tmpdir(), 'studio-site-job-')))
const clean = (dir) => {
  if (dir) rmSync(dir, { recursive: true, force: true })
}
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
function check(ok, code = 'invalid') {
  if (!ok) throw Error(code)
}

function message(id) {
  check(typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id), 'invalid')
  return 'Studio ' + id
}
export async function verifyProduction(api, project, runId) {
  const { result } = await api('pages/projects/' + project)
  const live = result?.canonical_deployment
  check(
    live?.environment === 'production' &&
      live.deployment_trigger?.metadata?.branch === 'main' &&
      live.deployment_trigger.metadata.commit_message === message(runId),
    'drift',
  )
}
export async function findPublication(api, project, id) {
  const expected = message(id)
  for (let page = 1; page <= 50; page++) {
    const { result, result_info: info } = await api(
      'pages/projects/' + project + '/deployments?env=production&page=' + page + '&per_page=25',
    )
    check(Array.isArray(result), 'unknown')
    const row = result.find((r) => r.deployment_trigger?.metadata?.commit_message === expected)
    if (row) {
      check(
        row.project_name === project &&
          row.environment === 'production' &&
          row.deployment_trigger.metadata.branch === 'main',
        'unknown',
      )
      if (row.latest_stage?.status === 'failure') return
      check(
        row.latest_stage?.name === 'deploy' &&
          row.latest_stage.status === 'success' &&
          /^https:\/\/[a-z0-9.-]+\.pages\.dev\/?$/.test(row.url),
        'unknown',
      )
      return row.url
    }
    if (info?.total_pages !== undefined ? page >= info.total_pages : result.length < 25) return
  }
  throw Error('unknown')
}
export async function upload(
  webunit,
  artifact,
  target,
  signal,
  run = promisify(execFile),
  publication,
) {
  const { account, project, branch } = target
  check(
    typeof account === 'string' &&
      /^[a-f0-9]{32}$/.test(account) &&
      typeof project === 'string' &&
      slug.test(project) &&
      typeof branch === 'string' &&
      slug.test(branch),
    'target',
  )
  const stage = temp()
  try {
    const output = join(stage, 'result.jsonl')
    const upload = join(stage, 'upload')
    cpSync(artifact.dist, upload, {
      recursive: true,
      filter: (file) => {
        const stat = lstatSync(file)
        check(stat.isDirectory() || stat.isFile(), 'stale')
        return true
      },
    })
    check(treeDigest(upload) === artifact.hash, 'stale')
    signal.throwIfAborted()
    const env = {
      HOME: process.env.HOME,
      PATH: dirname(process.execPath) + ':/usr/bin:/bin',
      TMPDIR: stage,
      CI: 'true',
      WRANGLER_SEND_METRICS: 'false',
      CLOUDFLARE_ACCOUNT_ID: account,
      WRANGLER_OUTPUT_FILE_PATH: output,
    }
    await run(
      process.execPath,
      [
        join(webunit, 'node_modules/wrangler/bin/wrangler.js'),
        'pages',
        'deploy',
        upload,
        '--project-name',
        project,
        '--branch',
        branch,
        ...(publication ? ['--commit-message', message(publication)] : []),
      ],
      { cwd: stage, env, signal, timeout: 240000, maxBuffer: 4194304 },
    )
    const result = readFileSync(output, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .find((row) => row.type === 'pages-deploy' && row.pages_project === project)
    check(
      result?.deployment_id && /^https:\/\/[a-z0-9.-]+\.pages\.dev\/?$/.test(result.url),
      'unknown',
    )
    return result.url
  } finally {
    clean(stage)
  }
}
export function deliverySessions(zip, runtimeScript) {
  const sessions = new Map()
  async function stopPreview(item) {
    const live = item.live
    item.live = undefined
    try {
      await live?.handle.stop()
    } finally {
      clean(live?.dir)
    }
  }
  async function close(item) {
    if (!item || sessions.get(item.session) !== item) return
    sessions.delete(item.session)
    clearTimeout(item.timer)
    item.controller.abort()
    try {
      await stopPreview(item)
    } finally {
      clean(item.artifact?.dir)
    }
  }
  function touch(item) {
    clearTimeout(item.timer)
    item.timer = setTimeout(() => void close(item), 60000)
    item.timer.unref()
  }
  async function execute({ session, project, revision, operation, data }, ctx) {
    check(/^[a-f0-9-]{36}$/.test(session) && project.endsWith('.sitenera') && revision)
    let item = sessions.get(session)
    if (item) check(item.project === project && item.revision === revision, 'stale')
    if (operation === 'close') {
      await close(item)
      return {}
    }
    if (!item) {
      check(['review', 'part'].includes(operation) && sessions.size < 8, 'expired')
      item = {
        project,
        revision,
        session,
        controller: new AbortController(),
      }
      sessions.set(session, item)
    }
    touch(item)
    if (operation === 'logs') return { logs: item.live?.handle.logs ?? item.logs ?? [] }
    if (operation === 'pulse')
      return {
        live:
          !!item.live &&
          item.live.handle.child.exitCode === null &&
          !item.live.handle.child.signalCode,
      }
    if (operation === 'select') {
      if (item.live) {
        item.live.pick = undefined
        if (data) {
          const pick = JSON.parse(data)
          if (
            pick &&
            pick.url === item.live.url &&
            item.live.handle.selection(pick, item.live.root)
          )
            item.live.pick = pick
        }
      }
      return {}
    }
    check(!item.busy, 'busy')
    item.busy = true
    let dir
    const signal = AbortSignal.any([ctx.signal, item.controller.signal])
    async function verify() {
      signal.throwIfAborted()
      const doc = await ctx.resources.read(project + '/project.json')
      const raw = JSON.parse(doc.text)
      const config = projectModel(raw)
      if (raw.cloudflare?.domain && !raw.cloudflare.workers && raw.render !== 'ssr') {
        const managed = cloudTarget(raw)
        if (managed.origin === config.url) config.pagesProject = managed.prefix + '-pages'
      }
      check(
        doc.revision === revision &&
          (config.mode === 'service' ||
            (config.mode === 'static' &&
              JSON.parse(doc.text).service?.mode !== 'local' &&
              ['part', 'review', 'preview', 'restart', 'refresh'].includes(operation))),
        'stale',
      )
      signal.throwIfAborted()
      return config
    }
    try {
      if (operation === 'stop') {
        await stopPreview(item)
        return {}
      }
      const config = await verify()
      if (operation === 'part') {
        const { transfer, offset, chunk } = JSON.parse(data)
        check(
          /^[a-f0-9-]{36}$/.test(transfer) &&
            typeof chunk === 'string' &&
            chunk.length > 0 &&
            chunk.length <= 256 * 1024 &&
            offset + chunk.length <= 40 * 1024 * 1024,
        )
        if (offset === 0) item.input = { transfer, parts: [], length: 0 }
        check(
          item.input && item.input.transfer === transfer && item.input.length === offset,
          'stale',
        )
        item.input.parts.push(chunk)
        item.input.length += chunk.length
        return {}
      }
      if (operation === 'archive') {
        const { artifact, index } = JSON.parse(data)
        const saved = item.artifact
        check(saved && saved.hash === artifact && item.review === saved.id, 'stale')
        check(Number.isSafeInteger(index) && index >= 0 && typeof zip === 'function')
        if (index === 0) {
          const parts = Object.create(null)
          let bytes = 0
          walk(saved.dist, (key) => {
            const file = join(saved.dist, key)
            bytes += lstatSync(file).size
            check(bytes <= 64 * 1024 * 1024, 'large')
            parts[key] = readFileSync(file)
          })
          check(treeDigest(saved.dist) === saved.hash, 'stale')
          saved.archive = Buffer.from(zip(parts, { level: 1 }))
        }
        const size = 256 * 1024
        check(saved.archive && index * size < saved.archive.length)
        const chunk = saved.archive.subarray(index * size, (index + 1) * size).toString('base64')
        const last = (index + 1) * size >= saved.archive.length
        if (last) saved.archive = undefined
        return { chunk, last }
      }
      const pending = item.input
      item.input = undefined
      let input = JSON.parse(data)
      if (input.transfer) {
        check(
          pending && pending.transfer === input.transfer && pending.length === input.length,
          'stale',
        )
        input = JSON.parse(pending.parts.join(''))
      }
      const { sources, snapshot, theme, source, service, approval, artifact, target } = input
      const localRuntime = input.webunit === 'source/'
      if (localRuntime)
        check(
          (ctx.root || isAbsolute(project)) &&
            !project.split('/').some((p) => p === '.' || p === '..'),
        )
      const webunit = localRuntime ? resolve(ctx.root || '', project, 'source') : input.webunit
      if (localRuntime) check(lstatSync(webunit).isDirectory())
      check(
        isAbsolute(webunit) &&
          typeof theme === 'string' &&
          slug.test(theme) &&
          ['themes', 'remote-themes'].includes(source) &&
          (config.mode === 'static'
            ? snapshot.siteId === 'local' &&
              source === 'themes' &&
              theme === config.theme &&
              !service &&
              localRuntime
            : snapshot.siteId === config.siteId) &&
          (snapshot.origin !== service || (config.pagesProject && service === config.url)),
      )
      if (config.mode === 'service') edge(service)
      check(
        sources &&
          !Array.isArray(sources) &&
          sources['manifest.ts'] &&
          Object.keys(sources).length <= 2048,
      )
      let total = 0
      for (const [name, text] of Object.entries(sources)) {
        check(
          name.length < 512 &&
            name
              .split('/')
              .every(
                (p) =>
                  /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,127}$/.test(p) &&
                  !['node_modules', 'prototype', 'constructor', '__proto__'].includes(
                    p.toLowerCase(),
                  ),
              ),
        )
        const data = sourceBytes(name, text)
        if (Buffer.isBuffer(data)) total += data.length
        check(total <= 24 * 1024 * 1024, 'assetLimit')
      }
      const cms = validateSnapshot(snapshot)
      dir = temp()
      const runtime = realpathSync(webunit)
      const tool = prepareRuntime(runtime, dir)
      const id = digest([
        project,
        revision,
        tool.identity,
        source,
        theme,
        service,
        sources,
        config.mode === 'service' ? [cms.siteId, cms.themeId, cms.origin] : snapshot.version,
      ])
      const previewId = digest(['preview', id]),
        buildId = digest(['build', id])
      if (operation === 'review') {
        let url
        if (input.lookup) {
          check(
            localRuntime &&
              config.pagesProject &&
              config.url === service &&
              snapshot.origin === service,
            'target',
          )
          const api = await accountApi(runtime, dir, config.cloudflare, signal)
          url = await findPublication(api, config.pagesProject, input.lookup)
        }
        item.review = id
        return {
          ...(url && { url }),
          fingerprint: digest([
            tool.identity,
            theme,
            service,
            Object.entries(sources).sort(([a], [b]) => a.localeCompare(b)),
            snapshot.version,
          ]),
          previewId,
          buildId,
          version: snapshot.version,
          pages: cms.pages.length,
          files: Object.keys(sources).length,
          origin: cms.origin,
        }
      }
      const refreshing =
        operation === 'refresh' || (operation === 'restart' && config.mode === 'service')
      if (!refreshing) check(item.review === id, 'stale')
      if (operation === 'preview' || operation === 'restart' || refreshing) {
        const binding = digest([
          runtime,
          tool.identity,
          theme,
          source,
          service,
          cms.themeId,
          cms.origin,
          cms.siteId,
        ])
        if (refreshing) {
          check(
            item.live &&
              item.live.approval === approval &&
              item.live.binding === binding &&
              item.live.handle.child.exitCode === null &&
              !item.live.handle.child.signalCode,
            'stale',
          )
          await verify()
          if (item.review !== id) item.review = undefined
        } else check(approval === previewId, 'stale')
        if (
          operation !== 'restart' &&
          item.live?.binding === binding &&
          item.live.handle.child.exitCode === null &&
          !item.live.handle.child.signalCode
        ) {
          item.live.approval = approval
          item.live.pick = undefined
          item.live.handle.update(sources, cms)
          return { url: item.live.url }
        }
        await stopPreview(item)
        const port = await freePort()
        signal.throwIfAborted()
        const handle = preview(dir, tool, theme, sources, cms, port, config.url, runtimeScript?.())
        item.logs = handle.logs
        const url = 'http://127.0.0.1:' + port + '/'
        try {
          await handle.waitForStartup(signal)
          signal.throwIfAborted()
          check(handle.child.exitCode === null && !handle.child.signalCode, 'preview')
          const response = await fetch(url, {
            signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
            redirect: 'manual',
          })
          await response.body?.cancel()
          check(response.ok, 'preview')
          await verify()
          const root =
            'studio://sitenera' +
            resolve(ctx.root || '', project)
              .split('/')
              .map(encodeURIComponent)
              .join('/')
          item.live = { url, dir, binding, handle, approval, root, siteId: cms.siteId }
          dir = undefined
          return { url }
        } catch (e) {
          await handle.stop()
          throw e
        }
      }
      check(!cms.domains.length && !cms.aliases.length, 'domains')
      if (operation === 'build') {
        check(approval === buildId, 'stale')
        const dist = await build(dir, tool, theme, sources, cms, service, signal)
        await verify()
        const hash = treeDigest(dist)
        clean(item.artifact?.dir)
        item.artifact = { id, version: snapshot.version, hash, dist, dir }
        dir = undefined
        return { artifact: hash, version: snapshot.version }
      }
      check(
        operation === 'deploy' &&
          item.artifact?.id === id &&
          item.artifact.version === snapshot.version &&
          item.artifact.hash === artifact &&
          approval === buildId,
        'stale',
      )
      await verify()
      if (config.pagesProject && snapshot.origin === service)
        check(
          target.account === config.cloudflare.accountId &&
            target.project === config.pagesProject &&
            target.branch === 'main',
          'target',
        )
      const targetKey = digest([artifact, target.account, target.project, target.branch])
      if (item.sent?.key === targetKey) return { url: item.sent.url }
      if (input.publication)
        check(localRuntime && config.pagesProject && snapshot.origin === service, 'target')
      if (input.previous) {
        check(input.publication && config.pagesProject && localRuntime, 'target')
        await verifyProduction(
          await accountApi(runtime, dir, config.cloudflare, signal),
          config.pagesProject,
          input.previous,
        )
      }
      const url = await upload(runtime, item.artifact, target, signal, undefined, input.publication)
      item.sent = { key: targetKey, url }
      return { url }
    } finally {
      clean(dir)
      item.busy = false
      if (sessions.has(session)) touch(item)
    }
  }
  return {
    selection(root, lease) {
      const item = sessions.get(lease.delivery)
      const live = item?.live
      if (
        !live?.pick ||
        live.root !== root ||
        item.revision !== lease.revision ||
        live.siteId !== lease.siteId ||
        live.handle.child.exitCode !== null ||
        live.handle.child.signalCode
      )
        return
      const value = live.handle.selection(live.pick, root)
      if (value) return { value, current: live.pick }
    },
    async call(payload, ctx) {
      try {
        return JSON.stringify(await execute(payload, ctx))
      } catch (error) {
        return JSON.stringify({
          error: [
            'invalid',
            'stale',
            'expired',
            'unknown',
            'drift',
            'busy',
            'target',
            'domains',
            'large',
            'assetLimit',
            'preview',
          ].includes(error.message)
            ? error.message
            : payload.operation === 'deploy'
              ? 'unknown'
              : payload.operation === 'build'
                ? 'buildFailed'
                : 'failed',
        })
      }
    },
    async dispose() {
      await Promise.all([...sessions.values()].map(close))
    },
  }
}

export { prepareSource } from './source.mjs'
