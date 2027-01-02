import fs from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { acquireWriter, acquireRecovery, retireWriter } from './update-lock.mjs'
import { tmpdir, homedir } from 'node:os'
import { join, resolve, relative } from 'node:path'
import { randomUUID, createHmac } from 'node:crypto'
import { atomic, hash, inside } from './files.mjs'
import { check } from '../contracts/index.mjs'

// Only the CLI and server share this directory. Never put credentials in a project.
function directory(create) {
  const path = join(fs.realpathSync(tmpdir()), 'studio-control-' + hash(fs.realpathSync(homedir())).slice(0, 20))
  if (create) fs.mkdirSync(path, { recursive: true, mode: 0o700 })
  if (!fs.existsSync(path)) return
  const stat = fs.lstatSync(path)
  check(
    stat.isDirectory() &&
      (!process.getuid || (stat.uid === process.getuid() && !(stat.mode & 0o077))),
    'Unsafe Studio control directory',
  )
  return path
}
// Only serialize discovery through registration. No lock survives a running launch.
export async function withLaunchLock(root, start, stopped) {
  const path = join(directory(true), 'launch-' + hash(root))
  const deadline = Date.now() + 30000
  for (;;) {
    if (stopped?.()) return
    try {
      if (fs.existsSync(path)) acquireRecovery(path)
      else acquireWriter(path)
      break
    } catch (error) {
      // A competing process can retire its generation during recovery.
      if (Date.now() >= deadline || (error.code && error.code !== 'ENOENT')) throw error
      await delay(60)
    }
  }
  try { return await start() }
  finally { retireWriter(path) }
}

const sign = (key, value) => createHmac('sha256', key).update(value).digest('hex')
export function watchDesktopInstances(changed) {
  const dir = directory(false)
  if (dir) return fs.watch(dir, { persistent: false }, (_, name) => {
    if (!name || name.startsWith('app-')) changed()
  })
}

export function registerControl(server, opts, key) {
  const port = server.address().port
  const path = join(
    directory(true),
    (opts.desktop || opts.terminal ? 'app-' : '') +
      hash(opts.detached ? '' : opts.root) +
      '-' +
      port +
      '-' +
      randomUUID(),
  )
  atomic(path, {
    key,
    home: hash(opts.home),
    pid: process.pid,
    clientId: opts.clientId, terminal: !!opts.terminal,
    product: !!opts.composition,
    dev: !!opts.dev,
    base: hash(opts.base || ''),
    fileSystemProvider: opts.fileSystemProvider || '', layout: opts.layout || '',
    scope: opts.scope || 'auto',
    preview: !!opts.preview,
    detached: !!opts.detached || !!opts.initialUri,
  })
  server.once('close', () => fs.rmSync(path, { force: true }))
}

export async function discover(root, home, selected) {
  const matches = await findInstances(root, home, selected)
  const regular=matches.filter(x=>!x.clientId)
  const live=!selected&&regular.length?regular:matches
  check(live.length <= 1, 'Multiple Studio instances. Select one with -p PORT.')
  return live[0]
}

export function desktopInstances() {
  return findInstances()
}

export async function findInstances(root, home, selected, all = false, onBlocked) {
  const dir = directory(false)
  if (!dir) return []
  const prefix = root ? hash(root) + '-' : ''
  const matches = await Promise.all(
    fs
      .readdirSync(dir)
      .filter((name) =>
        root
          ? name.startsWith(prefix) || name.startsWith('app-' + prefix)
          : all || !!selected || name.startsWith('app-'),
      )
      .map(async (name) => {
        if (!/^(?:app-)?[a-f0-9]{64}-\d+-[a-f0-9-]{36}$/.test(name)) return
        const [directoryHash, rawPort] = name.replace(/^app-/, '').split('-')
        const port = Number(rawPort)
        if (!port || (selected && port !== Number(selected))) return
        try {
          const path = join(dir, name)
          if (!fs.lstatSync(path).isFile()) return
          const entry = JSON.parse(fs.readFileSync(path, 'utf8'))
          if (home && entry.home !== hash(home)) return
          if (entry.preview && !selected) return
          try {
            process.kill(entry.pid, 0)
          } catch (error) {
            // Sandboxed clients can authenticate loopback even when signal probes are denied.
            if (error.code === 'ESRCH') fs.rmSync(path, { force: true })
            if (error.code !== 'EPERM') return
          }
          const url = 'http://127.0.0.1:' + port
          const nonce = randomUUID()
          const post = async (body, timeout) => {
            const response = await fetch(url + '/control', {
              method: 'POST',
              redirect: 'error',
              signal: AbortSignal.timeout(timeout),
              headers: { 'X-Studio-Control': sign(entry.key, body),
                ...(body.length >= 5 * 1024 * 1024 ? {'X-Studio-Length':sign(entry.key,'bytes:'+Buffer.byteLength(body))} : {}) },
              body,
            })
            check(response.ok, 'Studio control failed')
            return response.json()
          }
          // A denied loopback probe is not proof that the workbench is offline.
          // Keep unverified addresses out of all authenticated instance results.
          const probe = await post(nonce, 1200).catch(error => {
            const code = error.cause?.code ?? error.code
            if (root && (code === 'EPERM' || code === 'EACCES')) onBlocked?.(url)
          })
          if (!probe) return
          const { proof, status } = probe
          if (proof !== sign(entry.key, 'server:' + nonce)) return
          const grant = (mode, source) =>
            post(
              JSON.stringify({ issue: true, mode, source, nonce: randomUUID(), time: Date.now() }),
              2000,
            )
          const rootPath = entry.detached ? '' :
            root ||
            (
              await post(
                JSON.stringify({ describe: true, nonce: randomUUID(), time: Date.now() }),
                1500,
              )
            ).root
          if (!entry.detached && !root && hash(rootPath) !== directoryHash) return
          return {
            grant,
            projectHost: status.projectHost === true,
            instanceId: hash(name),
            clientId:entry.clientId, terminal: entry.terminal,
            product: entry.product,
            dev: !!entry.dev,
            fileSystemProvider: entry.fileSystemProvider || '', layout: entry.layout || '',
            scope: entry.scope || 'auto',
            base: entry.base,
            detached: !!entry.detached,
            root: rootPath,
            status,
            environment: entry.home,
            url,
            waitForTab: (mode) =>
              post(
                JSON.stringify({ wait: true, mode, nonce: randomUUID(), time: Date.now() }),
                11000,
              ),
            dispatch: async (call) => {
              const response=await post(JSON.stringify({call,nonce:randomUUID(),time:Date.now()}),call.project ? 130000 : 16000)
              if(response.error)throw Error(response.error)
              return response.value
            },
            open: (paths, linksOnly = false, verify = false) =>
              post(
                JSON.stringify({
                  paths, linksOnly, verify,
                  nonce: randomUUID(),
                  time: Date.now(),
                }),
                16000,
              ),
          }
        } catch {
          return
        }
      }),
  )
  return matches.filter(Boolean)
}

export function controlChannel(files, provider, readonly, desktop = false, root, dispatch, singleFile, canReview, inspectResource) {
  const key = randomUUID()
  const tabs = new Map(),
    used = new Set()
  // A signed CLI request may authorize exactly one top-level navigation.
  const grants = new Map()
  const sessions = new Map()
  function claim(ticket, mode) {
    const grant = grants.get(ticket)
    check(grant && grant.mode === mode && grant.expires > Date.now(), 'Forbidden')
    grants.delete(ticket)
    const session = randomUUID()
    sessions.set(session, { mode, seen: Date.now() })
    return session
  }
  function authorized(session, mode) {
    const grant = sessions.get(session)
    if (!grant || grant.mode !== mode || Date.now() - grant.seen > 30 * 60000) return false
    grant.seen = Date.now()
    return true
  }
  function leave(tab) {
    leaving.add(tab)
    setTimeout(() => leaving.delete(tab), 5000).unref()
    listeners.get(tab)?.()
    tabs.delete(tab)
    switchedAt = Date.now()
  }
  let arrival
  function expect(source, expected) {
    check(desktop && Number.isInteger(source) && source > 0 && source <= 65535, 'Forbidden')
    switchedAt = undefined
    lastSeen = Date.now()
    arrival = {
      path: expected === 'window' ? '/?studioApp=window' : '/?studioApp=1',
      referrer: 'http://127.0.0.1:' + source + '/',
      expires: Date.now() + 15000,
    }
  }
  function acceptNavigation(req) {
    if (
      !arrival ||
      Date.now() > arrival.expires ||
      req.method !== 'GET' ||
      req.url !== arrival.path ||
      req.headers['sec-fetch-mode'] !== 'navigate' ||
      req.headers['sec-fetch-dest'] !== 'document' ||
      req.headers['sec-fetch-site'] !== 'same-site' ||
      req.headers.referer !== arrival.referrer
    )
      return false
    arrival = undefined
    return true
  }
  // Hold one authenticated request per desktop tab. Wake it with a change marker only.
  const listeners = new Map()
  const leaving = new Set()
  let switchedAt, ready
  function listen(tab, res) {
    check(desktop && typeof tab === 'string' && tab.length === 36, 'Forbidden')
    check(!leaving.has(tab), 'Forbidden')
    listeners.get(tab)?.()
    const finish = () => {
      clearTimeout(timer)
      if (listeners.get(tab) === finish) listeners.delete(tab)
      if (!res.destroyed) res.end()
    }
    const timer = setTimeout(finish, 25000)
    listeners.set(tab, finish)
    res.once('close', finish)
    res.writeHead(204, { 'Cache-Control': 'no-store' })
    if (pending?.tab === tab) finish()
  }
  let pending,
    lastSeen = Date.now()
  function clients() {
    for (const [id, tab] of tabs)
      if (!listeners.has(id) && Date.now() - tab.seen > 7000) tabs.delete(id)
    return [...tabs.values()].sort(
      (a, b) => Number(b.visible) - Number(a.visible) || b.focus - a.focus,
    )
  }
  function poll({ tab, visible, focused, app, dirty, windowMode, session }) {
    if (typeof tab !== 'string' || tab.length !== 36 || leaving.has(tab)) return
    clients()
    lastSeen = Date.now()
    for (const [key, grant] of sessions)
      if (lastSeen - grant.seen > 30 * 60000) sessions.delete(key)
    switchedAt = undefined
    const mode = windowMode === true ? 'window' : 'browser'
    if (app) app = authorized(session, mode)
    if (desktop && app === true && ready?.mode === mode) ready('ok')
    tabs.set(tab, {
      app: desktop && app === true,
      mode,
      dirty: !!dirty,
      tab,
      seen: Date.now(),
      visible: !!visible,
      focus: focused ? Date.now() : tabs.get(tab)?.focus || 0,
    })
    if (!pending) return
    pending.tab ??= tab
    if (pending.tab === tab) return pending.message
  }
  function ack({ tab, id, results, viewer, ready }) {
    if (!pending || pending.tab !== tab || pending.message.id !== id) return
    if (
      !Array.isArray(results) ||
      results.length !== pending.message.items.length ||
      !results.every((r) => ['opened', 'focused', 'failed', 'conflict'].includes(r))
    )
      return
    pending.finish(results, typeof viewer === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(viewer) ? viewer : undefined, typeof ready==='boolean'?ready:undefined)
    return true
  }
  async function request(req, port, res) {
    check(
      req.method === 'POST' && !req.headers.origin && !req.headers['sec-fetch-site'],
      'Forbidden',
    )
    const large = req.headers['x-studio-length'] === sign(key,'bytes:'+req.headers['content-length'])
    let body = ''
    req.setEncoding('utf8')
    for await (const part of req) {
      body += part
      check(body.length < (large ? 12 : 5) * 1024 * 1024, 'Too large')
    }
    check(req.headers['x-studio-control'] === sign(key, body), 'Forbidden')
    const live = clients()
    if (body.length === 36) {
      const tabs = live
        .filter((t) => t.app)
        .map((t) => ({ mode: t.mode, focus: t.focus, dirty: t.dirty }))
      return {
        proof: sign(key, 'server:' + body),
        status: {
          running: true,
          ...(live.length && canReview?.() && { projectHost:true }),
          ...(desktop && {
            desktop: true,
            appFocus: tabs[0]?.focus ?? null,
            appDirty: tabs[0]?.dirty,
            appMode: tabs[0]?.mode,
            appTabs: tabs,
          }),
          port,
          clients: live.length,
          ready: !!live.length && !!provider(),
          readonly: !!readonly,
        },
      }
    }
    const { call, paths, linksOnly, verify, nonce, time, source, wait, mode, issue, describe } = JSON.parse(body)
    check(
      Number.isFinite(time) && Math.abs(time - Date.now()) < 5000 && !used.has(nonce),
      'Expired',
    )
    used.add(nonce)
    setTimeout(() => used.delete(nonce), 11000).unref()
    if (body.length >= 5 * 1024 * 1024)
      check(call?.operation === 'write' && call.payload?.encoding === 'base64' && call.channel==='cli', 'Too large')
    if(call){
      check(dispatch,'UNAVAILABLE')
      const controller = call.project && new AbortController()
      if (controller) {
        if (!live.length || !canReview?.()) return {error:'PERMISSION_DENIED'}
        res?.once('close', () => controller.abort())
      }
      try{return {value:await dispatch(call, controller?.signal)}}catch(error){
        return {error:/^[A-Z_]{2,50}$/.test(error.message)?error.message:'CALL_FAILED'}
      }
    }
    const expected = mode === 'window' ? 'window' : 'browser'
    if (describe) {
      return { root: singleFile ? '' : root || '' }
    }
    if (issue) {
      check(desktop && (root || source === undefined), 'Forbidden')
      switchedAt = undefined
      lastSeen = Date.now()
      const ticket = randomUUID()
      grants.set(ticket, { mode: expected, expires: Date.now() + 30000 })
      setTimeout(() => grants.delete(ticket), 30000).unref()
      if (source !== undefined) expect(source, expected)
      return { ticket }
    }
    if (wait === true) {
      check(desktop, 'Forbidden')
      if (live.some((t) => t.app && t.mode === expected)) return { status: 'ok' }
      if (ready) return { status: 'busy' }
      return new Promise((resolve) => {
        const timer = setTimeout(() => ready?.('unavailable'), 9000)
        ready = (status) => {
          clearTimeout(timer)
          ready = undefined
          resolve({ status })
        }
        ready.mode = expected
      })
    }
    const target = provider()
    if (!target || (pending && !linksOnly)) return { status: pending ? 'busy' : 'unavailable' }
    check(Array.isArray(paths) && paths.length && paths.length <= 64, 'Invalid paths')
    check(!verify || (paths.length === 1 && !linksOnly), 'Invalid verification')
    let viewer, viewerReady
    const { results, items } = resolvePaths(paths)
    if (items.length) lastSeen = Date.now()
    const links = results.map((result, i) => {
      if (result) return null
      const id = randomUUID()
      if (resources.size >= 1024) resources.delete(resources.keys().next().value)
      resources.set(id, paths[i])
      return id
    })
    if (linksOnly) return {
      status: results.every((r) => !r) ? 'ok' : 'incomplete',
      results: results.map((r) => r || 'ready'),
      links,
    }
    if (items.length)
      await new Promise((resolve) => {
        const timer = setTimeout(() => pending?.finish([]), 12000)
        pending = {
          tab: live[0]?.tab,
          message: { id: randomUUID(), ...target, items, verify, expires: Date.now() + 12000 },
          finish(answers, observed, outcome) {
            if (observed) viewerReady = outcome
            viewer = observed
            clearTimeout(timer)
            let n = 0
            results.forEach((r, i) => {
              if (!r) results[i] = answers[n++] || 'unconfirmed'
            })
            pending = undefined
            resolve()
          },
        }
      })
    let diagnostics
    if (verify && viewer && inspectResource && items[0]) {
      try { diagnostics=await inspectResource(viewer,items[0].path) }
      catch { diagnostics={valid:false,errors:['VERIFICATION_UNAVAILABLE']} }
    }
    return {
      ...(verify && {verification:{visible:!!viewer,viewer,...(viewerReady !== undefined && { ready: viewerReady }),...(diagnostics && {diagnostics})}}),
      status: viewerReady !== false && diagnostics?.valid!==false && (!verify || viewer) && results.every((r) => r === 'opened' || r === 'focused') ? 'ok' : 'incomplete',
      results,
      links,
    }
  }
  // Keep paths out of browser history. A link never preserves a file grant.
  const resources = new Map()
  function resolvePaths(paths) {
    const folders = new Map(),
      items = []
    const results = paths.map((path) => {
      if (
        typeof path !== 'string' ||
        !path ||
        /[\\\x00-\x1f]/.test(path) || (!root && !path.startsWith('/'))
      )
        return 'blocked'
      try {
        const absolute = resolve(root || '/',path)
        path = root && !singleFile && inside(root, absolute) ? relative(root,absolute) : absolute
        const parent = path.slice(0, Math.max(0, path.lastIndexOf('/'))) || (path.startsWith('/') ? '/' : '')
        if (!folders.has(parent)) folders.set(parent, files.list(parent))
        const item = folders.get(parent).find((i) => i.path === path)
        if (!item) return 'failed'
        if (item.blocked || item.guarded) return 'blocked'
        items.push(item)
        return null
      } catch {
        return 'blocked'
      }
    })
    return { results, items }
  }
  function resource(id) {
    const path = resources.get(id)
    const target = path && provider()
    if (!target) return
    const { items } = resolvePaths([path])
    if (items.length) return { ...target, id: randomUUID(), items, expires: Date.now() + 12000 }
  }
  return {
    resource,
    key,
    poll,
    ack,
    request,
    acceptNavigation,
    claim,
    authorized,
    leave,
    listen,
    expired: () =>
      !listeners.size &&
      !pending &&
      !ready &&
      (switchedAt ? Date.now() - switchedAt > 15000 : Date.now() - lastSeen > (desktop ? 30000 : 30 * 60000)),
    close() {
      for (const finish of listeners.values()) finish()
      ready?.('unavailable')
      pending?.finish([])
    },
  }
}
