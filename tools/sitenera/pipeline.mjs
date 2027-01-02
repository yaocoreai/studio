#!/usr/bin/env node
// Standalone operator command. Never loaded by the Studio host.
import { imageName } from './images.mjs'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify, parseArgs } from 'node:util'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { mergeTheme, openSync } from './sync.mjs'

const run = promisify(execFile)
const hash = (value) => createHash('sha256').update(value).digest('hex')
const digest = (value) => hash(JSON.stringify(value))
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
import {
  build,
  freePort,
  preview,
  prepareRuntime,
  validateSnapshot,
  edge,
  treeDigest,
  walk,
  put,
  requireValue,
} from './runtime.mjs'
export { build, preview, prepareRuntime, validateSnapshot, edge, treeDigest }
export async function collect(root, theme, call, source = 'themes', baseline) {
  requireValue(
    /^studio:\/\/sitenera\/[^?#]+\.sitenera$/.test(root) &&
      typeof theme === 'string' &&
      slug.test(theme),
    'Invalid project or theme',
  )
  const local = Object.create(null)
  const site = Object.create(null)
  const remoteRoot = root + '/remote-themes/' + theme
  let online = source === 'remote-themes'
  let cursor
  while (!online) {
    const page = await call('list', root + '/remote-themes', cursor)
    online = page.items.some((row) => row.id === theme)
    cursor = page.nextCursor
    if (!cursor) break
  }
  const head = online ? await call('read', remoteRoot) : undefined
  const remoteVersion = head?.revision
  const metadata = head && JSON.parse(head.text)
  const ledgerUri = root + '/sync.json'
  const saved = online ? await call('read', ledgerUri) : undefined
  let bytes = 0
  async function visit(prefix, remote) {
    let cursor
    const folder = (remote ? remoteRoot : root + '/themes/' + theme) + prefix
    const files = remote ? site : local
    do {
      const page = await call('list', folder, cursor)
      for (const row of page.items) {
        const path = prefix + '/' + row.id
        const binary = path.startsWith('/assets/') && assetFile.test(path) && !row.expandable
        const uri = folder + '/' + row.id
        requireValue(
          /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(row.id) &&
            !['node_modules', 'prototype', 'constructor', '__proto__'].includes(row.id) &&
            (row.uri === uri ||
              (remote && binary && row.uri === root + '/themes/' + theme + path)) &&
            path.length < 512 &&
            Object.keys(files).length < 2048,
          'Invalid theme path',
        )
        if (!remote && !prefix && row.id === 'assets') continue
        if (row.expandable) {
          await visit(path, remote)
          continue
        }
        const name = path.slice(1)
        let doc = await call('read', uri)
        if (remote || (binary && online))
          requireValue(doc.revision.startsWith(remoteVersion + '-'), 'Theme changed during export')
        if (binary && !remote && doc.state === 'not-downloaded') {
          const saved = await call('write', uri, undefined, doc.revision)
          requireValue(saved.state === 'online', 'Download failed')
          doc = await call('read', uri)
          requireValue(doc.revision === saved.revision, 'Theme changed during download')
        }
        if (binary)
          requireValue(
            doc.encoding === 'base64' && (remote || ['online', 'not-uploaded'].includes(doc.state)),
            'Missing asset',
          )
        if (!binary) requireValue(!doc.encoding, 'Invalid source encoding')
        bytes += Buffer.byteLength(doc.text, doc.encoding ?? 'utf8')
        requireValue(bytes <= 40 * 1024 * 1024, 'Theme too large')
        files[name] = binary ? { base64: doc.text } : doc.text
      }
      cursor = page.nextCursor
    } while (cursor)
  }
  if (online) await visit('', true)
  bytes = 0
  await visit('', false)
  await visit('/assets', false)
  if (online)
    requireValue(
      (await call('read', remoteRoot)).revision === remoteVersion,
      'Theme changed during export',
    )
  const ledger = online
    ? await openSync(saved.revision === 'new' ? undefined : saved.text, metadata.syncScope, local)
    : undefined
  const merged = mergeTheme(
    local,
    site,
    online ? (metadata.canSaveSync ? ledger.baseline : (baseline ?? ledger.baseline)) : undefined,
  )
  requireValue(
    merged.sources['manifest.ts'] && Object.keys(merged.sources).length <= 2048,
    'Invalid theme manifest or size',
  )
  let total = 0
  for (const value of Object.values(merged.sources)) {
    if (typeof value !== 'string') total += Buffer.byteLength(value.base64, 'base64')
  }
  requireValue(total <= 24 * 1024 * 1024, 'Theme too large')
  if (metadata?.canSaveSync) {
    const text = await ledger.serialize(merged.baseline)
    if (text) await call('write', ledgerUri, undefined, saved.revision, text)
  }
  return { ...merged, sources: { ...merged.sources }, remoteVersion }
}
export async function deploy(webunit, stage, dist, options, execute = run) {
  const { account, project, branch, confirm } = options
  requireValue(
    /^[a-f0-9]{32}$/.test(account) &&
      typeof project === 'string' &&
      typeof branch === 'string' &&
      slug.test(project) &&
      slug.test(branch) &&
      confirm === account + '/' + project + '/' + branch &&
      process.env.CLOUDFLARE_API_TOKEN,
    'Check account, project, branch, confirmation and Wrangler credentials',
  )
  const env = {
    PATH: dirname(process.execPath) + ':/usr/bin:/bin',
    HOME: stage,
    CI: 'true',
    WRANGLER_SEND_METRICS: 'false',
    CLOUDFLARE_ACCOUNT_ID: account,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
  }
  const result = await execute(
    process.execPath,
    [
      join(webunit, 'node_modules/wrangler/bin/wrangler.js'),
      'pages',
      'deploy',
      dist,
      '--project-name',
      project,
      '--branch',
      branch,
    ],
    { cwd: stage, env, timeout: 240000 },
  )
  const address = result.stdout.match(/https:\/\/[a-z0-9.-]+\.pages\.dev\b/i)?.[0]
  requireValue(address, 'Deployment status unknown. Inspect Cloudflare before retrying.')
  return address
}

const assetFile =
  /\.(png|jpe?g|gif|webp|avif|ico|bmp|woff2?|ttf|otf|eot|mp4|webm|mp3|wav|ogg|pdf)$/i
const versionOf = (revision) => revision.split('-')[0]

// Keep authorization and file filtering on each exact URI, including after a draft changes.
export async function assetBatch(mode, targets, approve, call) {
  requireValue(
    ['status', 'upload', 'download', 'sync'].includes(mode) &&
      targets.length &&
      !(mode === 'status' && approve !== undefined),
    'Expected assets status|upload|download|sync URI...',
  )
  const files = new Set(),
    visited = new Set()
  let scope
  async function visit(uri, directory) {
    const match =
      /^(studio:\/\/sitenera\/[^?#]+\.sitenera\/themes\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,127}\/assets)(?:\/(.+))?$/.exec(
        uri,
      )
    requireValue(
      match &&
        (!scope || scope === match[1]) &&
        (!match[2] ||
          match[2].split('/').every((part) => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,127}$/.test(part))),
      'Use assets from one theme',
    )
    scope = match[1]
    if (visited.has(uri)) return
    visited.add(uri)
    requireValue(visited.size <= 4096, 'Too many entries')
    if (directory !== true && assetFile.test(uri)) {
      files.add(uri)
      return
    }
    const seen = new Set()
    let cursor
    do {
      requireValue(!seen.has(cursor) && seen.size < 256, 'Invalid pagination')
      seen.add(cursor)
      const page = await call('list', uri, { cursor })
      for (const row of page.items) {
        requireValue(row.uri === uri + '/' + row.id && !row.id.includes('/'), 'Invalid child')
        if (row.expandable || assetFile.test(row.id)) await visit(row.uri, row.expandable)
      }
      cursor = page.nextCursor
    } while (cursor)
  }
  for (const uri of targets) await visit(uri)
  const items = []
  let version
  for (const uri of [...files].sort()) {
    const info = await call('stat', uri)
    const { state, size, revision, contentRevision, replace, canUpload } = info
    requireValue(
      ['online', 'not-uploaded', 'not-downloaded'].includes(state) &&
        /^[a-f0-9]{64}$/.test(contentRevision) &&
        typeof canUpload === 'boolean' &&
        typeof replace === 'boolean',
      'Invalid asset status',
    )
    version ??= versionOf(revision)
    requireValue(versionOf(revision) === version, 'Draft changed during inspection')
    let action = state === 'online' ? 'skip' : state === 'not-downloaded' ? 'download' : 'upload'
    if (mode !== 'sync' && mode !== 'status' && action !== mode) action = 'skip'
    if (action === 'upload' && !canUpload) action = 'blocked'
    items.push({ uri, state, size, revision, contentRevision, replace, canUpload, action })
  }
  const counts = Object.fromEntries(
    ['upload', 'download', 'skip', 'blocked'].map((key) => [
      key,
      items.filter((r) => r.action === key).length,
    ]),
  )
  const result = { mode, counts, items }
  if (mode === 'status') return result
  const approval = digest([mode, scope, items])
  if (approve === undefined) return { ...result, approval }
  requireValue(approve === approval, 'Asset plan changed. Review again.')
  requireValue(!counts.blocked, 'Upload requires a writable Service theme')
  const completed = []
  for (const row of items) {
    if (row.action === 'skip') continue
    try {
      const info = await call('stat', row.uri)
      requireValue(
        info.contentRevision === row.contentRevision &&
          versionOf(info.revision) === version &&
          info.state === row.state &&
          info.canUpload === row.canUpload,
        'Asset changed',
      )
      const saved = await call('write', row.uri, { revision: info.revision, sync: row.action })
      requireValue(saved.state === 'online', 'Unverified transfer')
      version = versionOf(saved.revision)
      completed.push(row.uri)
    } catch {
      return {
        mode,
        counts,
        completed,
        failed: row.uri,
        error: 'Stopped. Recheck status before retrying.',
      }
    }
  }
  return { mode, counts, completed }
}

async function assetsCommand(args) {
  const {
    positionals: [mode, ...targets],
    values,
  } = parseArgs({
    args,
    allowPositionals: true,
    options: { approve: { type: 'string' }, port: { type: 'string' }, json: { type: 'boolean' } },
  })
  const env = { ...process.env }
  delete env.CLOUDFLARE_API_TOKEN
  const result = await assetBatch(
    mode,
    targets,
    values.approve,
    async (operation, uri, opts = {}) => {
      const args = [
        resolve(import.meta.dirname, '../../packages/cli/index.mjs'),
        'file',
        operation,
        uri,
        '--json',
      ]
      if (values.port) args.push('--port', values.port)
      if (opts.cursor) args.push('--cursor', opts.cursor)
      if (opts.sync) args.push('--sync', opts.sync, '--revision', opts.revision)
      return JSON.parse(
        (await run(process.execPath, args, { env, timeout: 30000, maxBuffer: 4194304 })).stdout,
      )
    },
  )
  console.log(JSON.stringify(result))
  if (result.failed) process.exitCode = 1
}

export async function pipeline(argv) {
  if (['selection', 'edit', 'image'].includes(argv[0])) {
    const { positionals, values } = parseArgs({
      args: argv.slice(1),
      allowPositionals: true,
      options: {
        port: { type: 'string' },
        json: { type: 'boolean' },
        revision: { type: 'string' },
      },
    })
    const [root] = positionals
    const image = argv[0] === 'image'
    const edit = image || argv[0] === 'edit'
    requireValue(
      positionals.length === 1 &&
        /^studio:\/\/sitenera\/[^?#]+\.sitenera$/.test(root) &&
        (!edit || values.revision),
      'Usage: studio-sitenera selection PROJECT_URI or edit|image PROJECT_URI --revision TOKEN [--port STUDIO_PORT] [--json]',
    )
    async function file(uri, revision, text, sync) {
      requireValue(uri.startsWith(root + '/'), 'Invalid preview resource')
      const args = [
        resolve(import.meta.dirname, '../../packages/cli/index.mjs'),
        'file',
        text === undefined ? 'read' : 'write',
        uri,
        '--json',
      ]
      if (Buffer.isBuffer(text)) args.push('--binary')
      if (sync) args.push('--sync', sync)
      if (values.port) args.push('--port', values.port)
      if (text !== undefined) args.push('--revision', revision)
      const child = run(process.execPath, args, { timeout: 30000, maxBuffer: 12582912 })
      if (text !== undefined) child.child.stdin.end(text)
      return JSON.parse(
        (
          await child.catch(() => {
            throw Error(
              'Preview selection unavailable. Check sharing and reselect the element before retrying.',
            )
          })
        ).stdout,
      )
    }
    const selection = root + '/selection.json'
    const result = await file(selection)
    const pick = JSON.parse(result.text)
    if (!edit) {
      console.log(JSON.stringify({ ...pick, revision: result.revision }, null, values.json ? 0 : 2))
      return
    }
    const { binding, source, cms } = pick
    requireValue(
      values.revision === result.revision && binding?.writable,
      'Selection changed or not editable',
    )
    requireValue(image === !!binding.image, 'Use image for image bindings and edit for text')
    const { uri } = binding
    let bytes, assetUri, next
    if (image) {
      const chunks = []
      let length = 0
      for await (const chunk of process.stdin) {
        length += chunk.length
        requireValue(length <= 8388608, 'Image exceeds 8 MiB')
        chunks.push(chunk)
      }
      bytes = Buffer.concat(chunks)
      const name = imageName(bytes)
      next = binding.storage === 'local-media' ? name : '/assets/' + name
      if (binding.storage !== 'cms') assetUri = binding.assetRoot + name
    } else {
      let input = ''
      for await (const chunk of process.stdin.setEncoding('utf8')) {
        input += chunk
        requireValue(input.length <= 240000, 'Input too large')
      }
      try {
        next = JSON.parse(input)
      } catch {
        throw Error('Provide one JSON scalar on stdin')
      }
    }
    let doc = await file(uri)
    let text
    if (binding.kind === 'cms') {
      const raw = cms.fields[binding.field]
      const old = binding.reference === 'asset.image' ? raw.id : raw
      requireValue(
        typeof next === typeof old &&
          ['string', 'boolean', 'number'].includes(typeof next) &&
          (typeof next !== 'number' || Number.isFinite(next)),
        'Expected matching CMS scalar type',
      )
      const data = JSON.parse(doc.text)
      const local = uri.startsWith(root + '/pages/')
      requireValue((local ? data[binding.field] : data) === old, 'CMS value changed')
      text =
        image && binding.storage === 'cms'
          ? bytes
          : local
            ? JSON.stringify({ ...data, [binding.field]: next }, null, 2) + '\n'
            : JSON.stringify(next)
    } else {
      requireValue(
        binding.kind === 'theme' && binding.literal && typeof next === 'string',
        'Expected a literal text selection',
      )
      const code = doc.text.replace(/\r\n?/g, '\n')
      requireValue(hash(code) === source.hash, 'Theme source changed')
      const { start, end } = binding.literal
      const old = code.slice(start, end)
      requireValue(old.trim() && !/[<>{}]/.test(old), 'Invalid text range')
      // Compiler offsets use LF. Keep the original line endings outside the edit.
      function offset(index) {
        let raw = 0
        for (let i = 0; i < index; i++) raw += doc.text.startsWith('\r\n', raw) ? 2 : 1
        return raw
      }
      const escaped = next.replace(/[&<>{}]/g, (c) => '&#' + c.charCodeAt(0) + ';')
      text =
        doc.text.slice(0, offset(start + old.length - old.trimStart().length)) +
        escaped +
        doc.text.slice(offset(end - old.length + old.trimEnd().length))
    }
    requireValue((await file(selection)).revision === result.revision, 'Selection changed')
    if (assetUri) {
      let staged
      try {
        staged = await file(assetUri, 'new', bytes)
      } catch {
        const existing = await file(assetUri)
        requireValue(
          existing.encoding === 'base64' && existing.text === bytes.toString('base64'),
          'Image upload failed',
        )
        staged = existing
      }
      if (binding.storage === 'remote-theme') {
        if (staged.state !== 'online') await file(assetUri, staged.revision, '', 'upload')
        const fresh = await file(uri)
        requireValue(fresh.text === doc.text, 'Source changed after upload')
        doc = fresh
      }
    }
    const saved = await file(uri, doc.revision, text)
    console.log(JSON.stringify({ uri, assetUri, revision: saved.revision }))
    return
  }
  if (argv[0] === 'assets') return assetsCommand(argv.slice(1))
  const {
    positionals: [action, root, theme, ...extra],
    values: o,
  } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: Object.fromEntries(
      [
        'source',
        'webunit',
        'port',
        'listen',
        'service',
        'output',
        'approve',
        'project',
        'branch',
        'account',
        'confirm',
        'artifact',
      ].map((k) => [k, { type: 'string' }]),
    ),
  })
  requireValue(
    ['review', 'preview', 'build', 'deploy'].includes(action) &&
      !extra.length &&
      o.webunit &&
      o.service,
    'Usage: studio-sitenera review|preview|build|deploy PROJECT_URI THEME --webunit DIR --service HTTPS_ORIGIN [--port STUDIO_PORT]',
  )
  const source = o.source ?? 'themes'
  requireValue(['remote-themes', 'themes'].includes(source), 'Invalid source')
  edge(o.service)
  const webunit = realpathSync(o.webunit)
  const stage = realpathSync(mkdtempSync(join(tmpdir(), 'studio-sitenera-')))
  const env = { ...process.env }
  delete env.CLOUDFLARE_API_TOKEN
  async function call(op, uri, cursor, revision, text) {
    const args = ['file', op, uri, '--json']
    if (text !== undefined) args.push('--revision', revision)
    else if (op === 'write') args.push('--sync', 'download', '--revision', revision)
    if (o.port) args.push('--port', o.port)
    if (cursor) args.push('--cursor', cursor)
    const child = run(
      process.execPath,
      [resolve(import.meta.dirname, '../../packages/cli/index.mjs'), ...args],
      { env, maxBuffer: 12582912, timeout: 20000 },
    )
    if (text !== undefined) child.child.stdin.end(text)
    return JSON.parse((await child).stdout)
  }
  let server,
    closing = false
  const stop = () => {
    closing = true
    void server?.stop()
  }
  try {
    const tool = prepareRuntime(webunit, stage)
    let baseline
    async function capture() {
      const input = await collect(root, theme, call, source, baseline)
      const { sources, remoteVersion, states } = input
      const snapshot = JSON.parse((await call('read', root + '/snapshot.json')).text)
      const cms = validateSnapshot(snapshot)
      requireValue(
        cms.origin !== o.service,
        'Choose a separate public Service origin to prevent proxy loops',
      )
      const review = digest([
        tool.identity,
        root,
        source,
        theme,
        o.service,
        sources,
        cms.siteId,
        cms.themeId,
        cms.origin,
      ])
      const id = digest([review, snapshot.version])
      baseline = input.baseline
      return { sources, remoteVersion, states, cms, version: snapshot.version, review, id }
    }
    const input = await capture()
    const approval = (mode, value) => digest([mode, value.review])
    if (action === 'review') {
      console.log(
        JSON.stringify(
          {
            site: input.cms.siteId,
            origin: input.cms.origin,
            service: o.service,
            theme,
            sources: Object.keys(input.sources),
            states: input.states,
            previewNotice:
              'Preview automatically runs local and Service theme updates as your OS user.',
            version: input.version,
            preview: approval('preview', input),
            build: approval('build', input),
          },
          null,
          2,
        ),
      )
      return
    }
    const output = o.output && resolve(o.output)
    if (action === 'deploy') {
      requireValue(output && o.artifact, 'Specify the reviewed output and artifact digest')
      const dist = join(stage, 'upload')
      mkdirSync(dist)
      walk(output, (key) => put(join(dist, key), readFileSync(join(output, key))))
      requireValue(
        digest([input.id, treeDigest(dist)]) === o.artifact,
        'Stale source or changed artifact',
      )
      console.log(await deploy(webunit, stage, dist, o))
      return
    }
    requireValue(
      o.approve === approval(action, input),
      'Review the current theme and runtime, then supply the matching --approve digest',
    )
    if (action === 'build') {
      requireValue(output, 'Specify a new --output directory')
      requireValue(
        !input.cms.domains.length && !input.cms.aliases.length,
        'This Pages adapter requires one independent domain and no aliases',
      )
      const dist = await build(stage, tool, theme, input.sources, input.cms, o.service)
      requireValue((await capture()).id === input.id, 'Source changed during build')
      mkdirSync(output)
      walk(dist, (key) => put(join(output, key), readFileSync(join(dist, key))))
      console.log(
        JSON.stringify({
          output,
          artifact: digest([input.id, treeDigest(output)]),
          version: input.version,
        }),
      )
      return
    }
    const port = o.listen === undefined ? await freePort() : Number(o.listen)
    requireValue(Number.isInteger(port) && port >= 1024 && port <= 65535, 'Invalid listen port')
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
    server = preview(stage, tool, theme, input.sources, input.cms, port, o.service)
    await server.waitForStartup()
    console.log(JSON.stringify({url:'http://127.0.0.1:'+port+'/'}))
    let current = input
    while (!closing && server.child.exitCode === null && !server.child.signalCode) {
      await wait(1500)
      if (closing) break
      let next
      try {
        next = await capture()
      } catch (error) {
        if (closing) break
        if (
          error.message === 'Theme changed during export' ||
          error.message === 'Theme changed during download'
        )
          continue
        throw error
      }
      if (closing) break
      if (next.id === current.id) continue
      requireValue(
        next.cms.origin === current.cms.origin &&
          next.cms.themeId === current.cms.themeId &&
          next.cms.siteId === current.cms.siteId,
        'Preview target changed. Review again.',
      )
      server.update(next.sources, next.cms)
      current = next
    }
    requireValue(closing || !server.child.exitCode, 'Preview failed')
  } finally {
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
    await server?.stop()
    rmSync(stage, { recursive: true, force: true })
  }
}
if (import.meta.main)
  pipeline(process.argv.slice(2)).catch((error) => {
    console.error(
      error.cmd
        ? error.cmd.includes('build-cms')
          ? 'WebUnit SSG failed. Check template compatibility and the published snapshot.'
          : error.cmd.includes('wrangler.js')
            ? 'Wrangler failed. Check deployment status in Cloudflare before retrying.'
            : 'Studio resource request failed. Check the running instance, project grant and resource size.'
        : error.message,
    )
    process.exitCode = 1
  })
