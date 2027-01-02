import { fixture } from '../../../../tests/fixtures/sitenera.mjs'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { isolateStorage } from '../../../../tests/fixtures/storage-env.mjs'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import dns from 'node:dns/promises'
import https from 'node:https'
import { connect } from '../../../../tests/fixtures/plugin-rpc.mjs'
import { syncBuiltinESMExports } from 'node:module'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { environment } from '../../../../packages/services/environment.mjs'
import { serve } from '../../../../packages/server/index.mjs'
import { fileUri } from '../../../../packages/contracts/uri.mjs'

const cli = resolve('packages/cli/index.mjs')
const base = 'https://cms.example/_/admin/'
const project = 'Store #1.sitenera'
const config = { version: 2, mode: 'service', siteId: 'north', url: 'https://cms.example' }

function mockCMS(t, snapshot) {
  let code = 'export default {}'
  const assets = new Map([['assets/face.woff2', Buffer.from([0, 255, 2])]])
  const checksum = () =>
    createHash('sha256')
      .update(code)
      .update(JSON.stringify([...assets]))
      .digest('hex')
  let fields = { title: 'North' },
    page = { slots: { main: [] } },
    revision = 5
  const lookup = t.mock.method(dns, 'lookup', async () => ({ address: '93.184.216.34' }))
  const send = t.mock.method(https, 'request', (url, options, reply) => {
    assert(url.href.startsWith(base))
    assert.equal(options.headers.authorization, 'Bearer fictional-site-credential')
    const req = new EventEmitter()
    req.end = (body) => {
      const res = new EventEmitter()
      if (url.pathname.endsWith('/native-source-file-upload')) {
        assert.equal(options.method, 'POST')
        const boundary = options.headers['content-type'].split('boundary=')[1]
        const fields = {}
        for (const part of body
          .toString('latin1')
          .split('--' + boundary)
          .slice(1, -1)) {
          const key = part.match(/name="([^"]+)"/)[1]
          fields[key] = part.slice(part.indexOf('\r\n\r\n') + 4, -2)
        }
        assert.equal(fields.siteId, 'north')
        assert.equal(fields.revision, checksum())
        assert.equal(fields.replace, assets.has(fields.path) ? 'true' : undefined)
        assets.set(fields.path, Buffer.from(fields.file, 'latin1'))
        res.statusCode = 200
        reply(res)
        res.emit(
          'data',
          Buffer.from(
            JSON.stringify({
              data: { revision: checksum(), previousRevision: fields.revision, staged: true },
            }),
          ),
        )
        res.emit('end')
        return
      }
      const args = body ? JSON.parse(body.toString()) : Object.fromEntries(url.searchParams)
      assert.equal(args.siteId, 'north')
      if (assets.has(args.path)) {
        assert.equal(args.revision, checksum())
        assert.equal(options.headers.accept, 'application/octet-stream')
        res.statusCode = 200
        res.complete = true
        res.headers = { 'content-type': 'application/octet-stream' }
        reply(res)
        res.emit('data', assets.get(args.path))
        res.emit('end')
        return
      }
      const entry = { id: 'post', moduleId: 'articles', page: { id: 'home', templateKey: 'page' } }
      const route = options.method + ' ' + url.pathname.split('/cms-')[1]
      if (route === 'POST theme/native-source-save') {
        assert.equal(args.originalHash, createHash('sha256').update(code).digest('hex'))
        code = args.text
      } else if (options.method !== 'GET') {
        assert.equal(args.expectedRevision, revision)
        if (route === 'POST field/save') fields = args.values
        else if (route === 'PATCH theme/page-update') page = JSON.parse(args.contentJson)
        else assert.fail(route)
        revision++
      }
      const document = {
        id: 'home',
        entryId: 'post',
        templateKey: 'page',
        revision,
        entryRevision: revision,
        contentJson: JSON.stringify(page),
      }
      const data = {
        'GET site/read': {
          id: 'north',
          snapshot,
        },
        'GET theme/list': { items: [{ id: 'draft' }], total: 1 },
        'GET theme/native-source': args.path
          ? { path: args.path, revision: checksum(), text: code }
          : {
              readOnly: false,
              revision: checksum(),
              files: [
                { path: 'manifest.ts', kind: 'text' },
                ...[...assets.keys()].map((path) => ({ path, kind: 'asset' })),
              ],
            },
        'POST theme/native-source-save': { revision: checksum() },
        'GET module/list': { items: [{ id: 'articles', key: 'article' }] },
        'GET entry/list': {
          items: [args.page === '2' ? { ...entry, id: 'last' } : entry],
          total: 31,
        },
        'GET entry/read': entry,
        'GET field/read': { fields, revision },
        'POST field/save': { revision },
        'GET theme/page-read': document,
        'PATCH theme/page-update': document,
      }[route]
      assert(data, route)
      res.statusCode = 200
      reply(res)
      res.emit('data', Buffer.from(JSON.stringify({ data })))
      res.emit('end')
    }
    return req
  })
  syncBuiltinESMExports()
  t.after(() => {
    send.mock.restore()
    lookup.mock.restore()
    syncBuiltinESMExports()
  })
  return {
    get fields() {
      return fields
    },
    get page() {
      return page
    },
    change() {
      revision++
    },
  }
}

test('Regression / Official Sitenera resources require a live project lease and a separate authorized HTTPS grant', async (t) => {
  isolateStorage(t)
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-site-'))
  const before = process.env.HOME
  process.env.HOME = home
  const root = join(home, 'work')
  const descriptor = join(root, project, 'project.json')
  fs.mkdirSync(join(root, project), { recursive: true })
  fs.writeFileSync(descriptor, JSON.stringify(config))
  const themeDir = join(root, project, 'themes', 'linen')
  fs.mkdirSync(join(themeDir, 'layout'), { recursive: true })
  fs.writeFileSync(join(themeDir, 'layout', 'render.astro'), '<slot />')
  fs.writeFileSync(join(themeDir, 'manifest.ts'), 'export default {}')
  const opts = { root, home: join(home, '.studio'), keyBase: home, base: process.cwd() }
  const app = await serve(opts, environment(opts), 0, true)
  t.after(async () => {
    app.server.closeAllConnections()
    await new Promise((done) => app.server.close(done))
    if (before === undefined) delete process.env.HOME
    else process.env.HOME = before
    fs.rmSync(home, { recursive: true, force: true })
  })
  const token = (await (await fetch(app.url)).text()).match(/name="studio" content="([^"]+)"/)[1]
  const {
    value: { plugins },
  } = await (
    await fetch(app.url + '/api', {
      method: 'POST',
      headers: { origin: app.url, 'x-studio': token },
      body: JSON.stringify({ op: 'bootstrap' }),
    })
  ).json()
  const site = await connect(app, plugins, 'sitenera')
  const privacy = await connect(app, plugins, 'privacy')
  const call = (id, payload) => site('callService', { id, payload })
  const revision = (await site('read', { path: project + '/project.json' })).revision
  const uri = fileUri(join(root, project)).replace('studio://file/', 'studio://sitenera/')
  const tree = await site('resource', { operation: 'list', project })
  assert.equal(tree.items[0].uri, uri + '/overview')
  const run = async (args, input = '', encoding = 'utf8') => {
    const child = promisify(execFile)(
      process.execPath,
      [cli, ...args, '--port', new URL(app.url).port],
      { cwd: root, env: { ...process.env, HOME: home }, encoding, maxBuffer: 13 * 1024 * 1024 },
    )
    child.child.stdin.end(input)
    return (await child).stdout
  }
  const file = async (op, path, rev, text) =>
    JSON.parse(await run(['file', op, path, '--json', ...(rev ? ['--revision', rev] : [])], text))
  const mcp = async (operation, uri, payload = {}) => {
    const messages = [
      { id: 1, method: 'initialize' },
      {
        id: 2,
        method: 'tools/call',
        params: { name: 'studio.call', arguments: { operation, uri, payload } },
      },
    ]
    const out = await run(
      ['mcp'],
      messages.map((m) => JSON.stringify({ jsonrpc: '2.0', ...m })).join('\n') + '\n',
    )
    const { result } = JSON.parse(out.trim().split('\n').at(-1))
    assert(!result.isError, result.content[0].text)
    return JSON.parse(result.content[0].text)
  }
  const content = uri + '/content'
  const fields = content + '/articles/post/fields.json'
  const page = content + '/articles/post/page.json'
  const share = (mode) =>
    call('sitenera.share', {
      uri,
      session: 'example',
      mode,
      base,
      siteId: 'north',
      locale: 'en',
      revision,
    })
  await assert.rejects(file('read', fields))
  const sample = fixture(t)
  const cms = mockCMS(t, sample.snapshot)
  const { token: session } = await privacy('/vault', {
    action: 'create',
    password: 'fictional-sitenera-test',
  })
  const ticket = await call({contract: 'privacy.prepare-bearer', version: 1}, { base })
  await privacy('/vault', {
    action: 'grantDecision',
    ticket,
    token: session,
    confirmed: true,
    credential: 'fictional-site-credential',
  })
  await assert.rejects(file('read', fields))
  await share('read')
  const pulse = setInterval(() => void share('pulse').catch(() => {}), 1500)
  t.after(() => clearInterval(pulse))
  if (process.env.STUDIO_TEST_WEBUNIT) {
    fs.cpSync(join(sample.stage, 'themes/linen'), join(root, project, 'themes/demo'), {
      recursive: true,
    })
    const output = join(home, 'release')
    const invoke = async (action, ...args) => {
      const result = await promisify(execFile)(
        process.execPath,
        [
          resolve('tools/sitenera/pipeline.mjs'),
          action,
          uri,
          'demo',
          '--webunit',
          process.env.STUDIO_TEST_WEBUNIT,
          '--service',
          'https://cms.example',
          '--port',
          new URL(app.url).port,
          ...args,
        ],
        { cwd: root, env: { ...process.env, HOME: home } },
      )
      return JSON.parse(result.stdout)
    }
    const review = await invoke('review')
    assert.equal(review.version, sample.snapshot.version)
    Object.assign(sample.snapshot, fixture(t, sample.snapshot.siteId, 2).snapshot)
    const release = await invoke('build', '--approve', review.build, '--output', output)
    assert.equal(release.version, sample.snapshot.version)
    assert.notEqual(release.version, review.version)
    assert.match(release.artifact, /^[a-f0-9]{64}$/)
    assert.match(fs.readFileSync(join(output, 'index.html'), 'utf8'), /NORTH WORKS/)
    fs.appendFileSync(join(output, 'index.html'), 'changed')
    await assert.rejects(
      invoke('deploy', '--output', output, '--artifact', release.artifact),
      /changed artifact/,
    )
    await share('pulse')
  }
  const remote = uri + '/remote-themes/draft/manifest.ts'
  assert((await file('list', uri + '/remote-themes/draft')).items.some((row) => row.uri === remote))
  const { collect } = await import('../../../../tools/sitenera/pipeline.mjs')
  const asset = uri + '/themes/draft/assets/face.woff2'
  const status = await file('stat', asset)
  assert.equal(status.state, 'not-downloaded')
  assert.equal(status.size, 3)
  const syncAsset = async (path, rev, action) =>
    JSON.parse(await run(['file', 'write', path, '--revision', rev, '--sync', action, '--json']))
  const replace = async (path, rev, data) =>
    JSON.parse(await run(['file', 'write', path, '--revision', rev, '--binary', '--json'], data))
  assert.equal((await mcp('read', asset)).text, 'AP8C')
  await assert.rejects(syncAsset(asset, status.revision, 'download'))
  const delivery = (op, path, cursor, rev, text) =>
    text !== undefined
      ? file('write', path, rev, text)
      : op === 'write'
        ? syncAsset(path, rev, 'download')
        : file(op, path, cursor)
  await assert.rejects(collect(uri, 'draft', delivery, 'remote-themes'))
  const draft = await file('read', remote)
  await assert.rejects(file('write', remote, draft.revision, 'denied'))
  const theme = uri + '/themes/linen'
  const layout = theme + '/layout/render.astro'
  assert.equal((await file('list', theme)).items[0].id, 'layout')
  const source = await file('read', layout)
  assert.equal(source.text, '<slot />')
  await assert.rejects(file('write', layout, source.revision, 'blocked'))
  await assert.rejects(file('read', theme + '/../project.json'))
  assert.equal((await file('read', uri + '/snapshot.json')).revision, sample.snapshot.version)
  assert.equal((await file('list', content)).items[0].uri, content + '/articles')
  const entries = await file('list', content + '/articles')
  assert.equal(entries.items[0].id, 'post')
  assert.equal(
    JSON.parse(
      await run(['file', 'list', content + '/articles', '--cursor', entries.nextCursor, '--json']),
    ).items[0].id,
    'last',
  )
  assert.equal((await mcp('list', content + '/articles', { cursor: '2' })).items[0].id, 'last')
  assert.deepEqual(
    (await file('list', content + '/articles/post')).items.map((i) => i.uri),
    [fields, page],
  )
  const read = await file('read', fields)
  assert.deepEqual(JSON.parse(read.text), cms.fields)
  await assert.rejects(file('write', fields, read.revision, '{}'))
  await share('write')
  const big = Buffer.alloc(8 * 1024 * 1024, 0xfe)
  big[0] = 0
  const bigPath = theme + '/assets/video.mp4'
  const large = await replace(bigPath, 'new', big)
  assert.equal(large.state, 'not-uploaded')
  const raw = await run(['file', 'read', bigPath, '--binary'], '', 'buffer')
  assert.equal(raw.length, big.length)
  assert(raw.equals(big))
  await assert.rejects(replace(bigPath, large.revision, Buffer.alloc(big.length + 1)))
  await assert.rejects(replace(layout, source.revision, big.subarray(0, 32)))
  const sync = await collect(uri, 'draft', delivery, 'remote-themes')
  assert.deepEqual(sync.sources, {
    'manifest.ts': 'export default {}',
    'assets/face.woff2': { base64: 'AP8C' },
  })
  assert.ok(draft.revision.startsWith(sync.remoteVersion + '-'))
  const savedSync = await file('read', uri + '/sync.json')
  assert.equal(JSON.parse(savedSync.text).version, 1)
  assert(!savedSync.text.includes('face.woff2'))
  await assert.rejects(file('write', uri + '/sync.json', 'new', savedSync.text))
  await assert.rejects(
    replace(
      uri + '/sync.json',
      savedSync.revision,
      Buffer.from('{"version":1,"themes":{"secret":{}}}'),
    ),
  )
  const downloaded = await file('stat', asset)
  assert.equal(downloaded.state, 'online')
  await assert.rejects(syncAsset(asset, status.revision, 'download'))
  const image = Buffer.from([0, 128, 255, 13, 10, 1])
  const staged = await replace(asset, downloaded.revision, image)
  assert.equal(staged.state, 'not-uploaded')
  const localManifest = join(root, project, 'themes/draft/manifest.ts')
  fs.writeFileSync(localManifest, 'export default { local: true }')
  const mixed = await collect(uri, 'draft', delivery, 'remote-themes')
  assert.equal(mixed.sources['manifest.ts'], 'export default { local: true }')
  assert.equal(mixed.states['manifest.ts'], 'not-uploaded')
  assert.equal(mixed.states['assets/face.woff2'], 'not-uploaded')
  assert.equal((await file('read', remote)).text, 'export default {}')
  assert.equal((await file('read', uri + '/remote-themes/draft/assets/face.woff2')).text, 'AP8C')
  fs.unlinkSync(localManifest)
  assert.equal(mixed.sources['assets/face.woff2'].base64, image.toString('base64'))
  assert.equal((await file('stat', asset)).state, 'not-uploaded')
  await assert.rejects(syncAsset(asset, staged.revision, 'download'))
  assert.equal((await syncAsset(asset, staged.revision, 'upload')).state, 'online')
  assert.equal((await file('stat', asset)).state, 'online')
  const picture = uri + '/themes/draft/assets/images/a.png'
  const fresh = await replace(picture, 'new', image)
  assert.equal(fresh.state, 'not-uploaded')
  await assert.rejects(replace(picture, 'new', image))
  assert.equal((await syncAsset(picture, fresh.revision, 'upload')).state, 'online')
  assert.equal((await file('read', picture)).text, image.toString('base64'))
  assert.equal(
    (await file('list', uri + '/themes/draft/assets')).items.filter((r) => r.uri === asset).length,
    1,
  )
  const folder = uri + '/themes/draft/assets'
  const batch = async (...args) =>
    JSON.parse(
      (
        await promisify(execFile)(
          process.execPath,
          [
            resolve('tools/sitenera/pipeline.mjs'),
            'assets',
            ...args,
            '--port',
            new URL(app.url).port,
          ],
          { cwd: root, env: { ...process.env, HOME: home } },
        )
      ).stdout,
    )
  assert.equal((await batch('status', folder, asset)).counts.skip, 2)
  const pendingAsset = folder + '/images/b.png'
  await replace(pendingAsset, 'new', image)
  fs.unlinkSync(join(root, project, 'themes/draft/assets/face.woff2'))
  const plan = await batch('sync', folder)
  assert.deepEqual(plan.counts, { upload: 1, download: 1, skip: 1, blocked: 0 })
  assert.equal((await batch('upload', folder)).counts.download, 0)
  assert.equal((await batch('download', folder)).counts.upload, 0)
  await assert.rejects(batch('upload', folder, '--approve', plan.approval))
  assert.equal((await batch('sync', folder, '--approve', plan.approval)).completed.length, 2)
  assert.equal((await batch('status', folder)).counts.skip, 3)
  const synced = await mcp('stat', asset)
  assert.equal(
    (
      await mcp('write', asset, {
        text: '',
        encoding: 'base64',
        revision: synced.revision,
        sync: 'auto',
      })
    ).state,
    'online',
  )
  const afterUpload = await file('read', remote)
  await file('write', remote, afterUpload.revision, 'export default {title:"Draft"}')
  assert.equal((await file('read', remote)).text, 'export default {title:"Draft"}')
  await assert.rejects(file('write', remote, draft.revision, 'stale'))
  await file('write', layout, source.revision, '<main><slot /></main>')
  assert.equal((await mcp('read', layout)).text, '<main><slot /></main>')
  await assert.rejects(file('write', layout, source.revision, 'stale'))
  const first = await file('read', fields)
  await assert.rejects(file('write', page, first.revision, '{}'))
  cms.change()
  await assert.rejects(file('write', fields, first.revision, '{}'))
  const next = await file('read', fields)
  await file('write', fields, next.revision, '{"title":"Updated"}')
  assert.equal(cms.fields.title, 'Updated')
  const pageContent = await mcp('read', page)
  await mcp('write', page, {
    revision: pageContent.revision,
    text: '{"slots":{"main":[{"key":"hero"}]}}',
  })
  assert.equal(cms.page.slots.main[0].key, 'hero')
  await assert.rejects(file('read', fields.replace('articles', 'wrong')))
  await assert.rejects(file('read', fields.replace('post', '..')))
  await assert.rejects(site('resource', { uri: fields, operation: 'read' }))
  await share('off')
  await assert.rejects(file('read', fields))
  await share('read')
  fs.writeFileSync(descriptor, JSON.stringify({ ...config, siteId: 'other' }))
  await assert.rejects(file('read', fields))
})

test('an abandoned view loses its lease and heartbeats cannot extend the absolute deadline', async (t) => {
  const { execute, deactivate } = await import('../../../../plugins/sitenera/host.mjs')
  t.after(deactivate)
  let now = 1000000
  t.mock.method(Date, 'now', () => now)
  const share = (mode, session = 'example') =>
    execute({
      command: 'share',
      payload: {
        uri: 'studio://sitenera/tmp/Test.sitenera',
        mode,
        session,
        base,
        siteId: 'north',
        locale: 'en',
        revision: 'version',
      },
    })
  await share('read')
  await assert.rejects(share('pulse', 'other'))
  now += 5000
  await assert.rejects(share('pulse'))
  await share('write')
  for (let i = 1; i < 150; i++) {
    now += 4000
    await share('pulse')
  }
  now += 4000
  await assert.rejects(share('pulse'))
})

test('selection is read-only, checked after filtering and scoped to a live grant', async t => {
  const { execute, deactivate } = await import('../../../../plugins/sitenera/host.mjs')
  t.after(deactivate)
  const root = 'studio://sitenera/tmp/Local.sitenera'
  const grant = {uri:root,session:'test',revision:'one',mode:'preview',siteId:'local',locale:'local',delivery:crypto.randomUUID()}
  const share=mode=>execute({command:'share',payload:{...grant,mode}})
  const selected = {value:{element:{tag:'h1'}},current:{}}
  const delivery = {selection:(uri,lease)=>uri===root&&lease.delivery===grant.delivery?selected:undefined}
  const ctx={project:{verify:async (uri,name,revision,text)=>{
    assert.equal(uri,root)
    assert.equal(name,'project.json')
    assert.equal(revision,'one')
    assert.deepEqual(JSON.parse(text),selected.value)
    return 'filtered'
  }}}
  const call=(leaf='selection.json',command='read',resourceChannel='mcp')=>execute({command,resourceChannel,payload:{uri:root+'/'+leaf}},ctx,delivery)
  await assert.rejects(call())
  await share('preview')
  assert.equal((await call()).revision,'filtered')
  await assert.rejects(call('selection.json','write'))
  await assert.rejects(call('selection.json','read','view'))
  await assert.rejects(call('themes/linen/manifest.ts'))
  await assert.rejects(call('snapshot.json'))
  ctx.project.verify=async()=>{throw Error('PROTECTED_RESOURCE')}
  await assert.rejects(call(),/PROTECTED_RESOURCE/)
  ctx.project.verify=async()=>{await share('off');return 'filtered'}
  await assert.rejects(call())
  await assert.rejects(call())
})

test('selected Service field requires the same live pick, locale and CMS revision', async (t) => {
  const { execute, deactivate } = await import('../../../../plugins/sitenera/host.mjs')
  t.after(deactivate)
  const root = 'studio://sitenera/tmp/Site.sitenera'
  const uri = root + '/content/page/home/fields/title.json'
  const grant = {
    uri: root,
    session: 'test',
    revision: 'one',
    siteId: 'north',
    locale: 'en',
    base: 'https://north.example/_/admin/',
    delivery: crypto.randomUUID(),
  }
  const share = (mode) => execute({ command: 'share', payload: { ...grant, mode } })
  const cms = { locale: 'en', fields: { title: 'North' } }
  const pick = { current: {}, value: { binding: { kind: 'cms', field: 'title', uri }, cms } }
  const delivery = { selection: () => pick }
  let revision = 2
  let fields = { title: 'North', description: 'Keep' }
  const ctx = {
    project: { verify: async () => true },
    services: {
      call: async (_, request) => {
        let data
        if (request.address.includes('entry/read')) data = { id: 'home', moduleId: 'page' }
        else if (request.address.includes('field/read')) data = { revision, fields }
        else {
          assert.match(request.address, /field\/save$/)
          const body = JSON.parse(request.body)
          assert.equal(body.expectedRevision, revision)
          fields = body.values
          data = { revision: ++revision }
        }
        return { status: 200, text: JSON.stringify({ data }) }
      },
    },
  }
  const read = () =>
    execute({ command: 'read', resourceChannel: 'cli', payload: { uri } }, ctx, delivery)
  const write = (doc, text = '"New"') =>
    execute(
      { command: 'write', resourceChannel: 'cli', payload: { uri, revision: doc.revision, text } },
      ctx,
      delivery,
    )
  await share('read')
  const doc = await read()
  assert.equal(doc.text, '"North"')
  await assert.rejects(write(doc))
  await share('off')
  await share('write')
  const stale = await read()
  pick.current = {}
  await assert.rejects(write(stale))
  const changed = await read()
  revision++
  await assert.rejects(write(changed))
  cms.locale = 'de'
  await assert.rejects(read())
  cms.locale = 'en'
  await assert.rejects(write(await read(), '42'))
  await write(await read())
  assert.deepEqual(fields, { title: 'New', description: 'Keep' })
  await assert.rejects(read())
  await share('off')
  await assert.rejects(read())
})

test('static selected field denies sibling changes and unrelated documents', async (t) => {
  const { execute, deactivate } = await import('../../../../plugins/sitenera/host.mjs')
  t.after(deactivate)
  const root = 'studio://sitenera/tmp/Static.sitenera'
  const uri = root + '/pages/page/home/locales/en.json'
  const current = {}
  const binding = { kind: 'cms', field: 'title', uri }
  const delivery = {
    selection: () => ({ current, value: { binding, cms: { fields: { title: 'North' } } } }),
  }
  await execute({
    command: 'share',
    payload: {
      uri: root,
      mode: 'preview-write',
      revision: 'one',
      session: 'test',
      siteId: 'local',
      locale: 'local',
      delivery: crypto.randomUUID(),
    },
  })
  const ctx = {
    project: {
      verify: async (_, name, revision, text) => text ?? true,
      text: async () => ({ revision: 'r', text: '{"title":"North","other":1}' }),
    },
  }
  const call = (target, text) =>
    execute(
      {
        command: text ? 'write' : 'read',
        resourceChannel: 'cli',
        payload: { uri: target, text, revision: 'r' },
      },
      ctx,
      delivery,
    )
  await assert.rejects(call(uri, '{"title":"New","other":1}'))
  await assert.rejects(call(uri.replace('en.json', 'de.json')))
  await call(uri)
  await assert.rejects(call(uri, '{"title":"New","other":2}'))
  await assert.rejects(call(uri, '{"title":true,"other":1}'))
  await call(uri, '{"title":"New","other":1}')
})

test('selected CMS image uploads via storage, registers delivery and only then replaces the URL', async (t) => {
  const { execute, deactivate } = await import('../../../../plugins/sitenera/host.mjs')
  t.after(deactivate)
  const root = 'studio://sitenera/tmp/Photos.sitenera'
  const uri = root + '/content/page/home/fields/hero.json'
  const base = 'https://north.example/_/admin/'
  const grant = {
    uri: root,
    session: 'photos',
    revision: 'one',
    siteId: 'north',
    locale: 'en',
    base,
    delivery: crypto.randomUUID(),
  }
  const share = (mode) => execute({ command: 'share', payload: { ...grant, mode } })
  const binding = { kind: 'cms', uri, field: 'hero', image: true, storage: 'cms' }
  const fields = { hero: '/old.png', title: 'Keep' }
  const pick = { current: {}, value: { binding, cms: { locale: 'en', fields } } }
  const delivery = { selection: () => pick }
  const bytes =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  const read = () =>
    execute({ command: 'read', resourceChannel: 'cli', payload: { uri } }, ctx, delivery)
  const write = async (text = bytes) =>
    execute(
      {
        command: 'write',
        resourceChannel: 'cli',
        payload: { uri, text, encoding: 'base64', revision: (await read()).revision },
      },
      ctx,
      delivery,
    )
  let saved,
    deny = true,
    uploads = 0
  const ctx = {
    project: { verify: async () => true },
    services: {
      call: async (service, r) => {
        const action = new URL(r.address).pathname.split('/').at(-1)
        const body = r.body && JSON.parse(r.body)
        let data
        if (action === 'read')
          data = r.address.includes('cms-entry')
            ? { id: 'home', moduleId: 'page' }
            : { revision: 7, fields }
        else if (action === 'source-list')
          data = [
            {
              id: 'photos',
              config: { mountKey: 'photos' },
              capabilities: { uploadResource: true },
            },
          ]
        else if (action === 'upload-ticket-issue') data = { token: 'mock-ticket' }
        else if (action === 'upload-create') {
          assert.deepEqual(service, { contract: 'privacy.request-transfer', version: 1 })
          assert.equal(body.ticket, 'mock-ticket')
          assert.match(body.deliveryPath, /^north\/image\/selected-[0-9a-f]{64}\.png$/)
          data = {
            id: 'session',
            sessionKey: 'mock',
            upload: { mode: 'single', method: 'PUT', url: '/put' },
          }
        } else if (action === 'put') {
          assert.deepEqual(service, { contract: 'privacy.request-transfer', version: 1 })
          assert.equal(body.chunk, bytes)
          uploads++
          if (deny) throw Error('DENIED')
          return { status: 200, text: '{}' }
        } else if (action === 'upload-abort') data = {}
        else if (action === 'upload-complete') data = { id: 'stored' }
        else if (action === 'storage-ensure') {
          assert.equal(body.storageEntryId, 'stored')
          data = {
            asset: {
              assetId: 'asset',
              assetType: 'image',
              delivery: { url: '/_/public/storage/content?deliveryPath=hero.png' },
            },
          }
        } else if (action === 'save') {
          assert.equal(body.expectedRevision, 7)
          saved = body.values
          data = { revision: 8 }
        } else throw Error(action)
        return { status: 200, text: JSON.stringify({ data }) }
      },
    },
  }
  await share('read')
  await assert.rejects(write())
  await share('off')
  await share('write')
  await assert.rejects(write('YWJj'))
  assert.equal(uploads, 0)
  await assert.rejects(write())
  assert.equal(uploads, 1)
  assert.equal(saved, undefined)
  deny = false
  await write()
  assert.deepEqual(saved, {
    hero: 'https://north.example/_/public/storage/content?deliveryPath=hero.png',
    title: 'Keep',
  })
  binding.reference = 'asset.image'
  fields.hero = { reference: 'asset.image', id: 'old', target: '_self' }
  pick.current = {}
  await write()
  assert.deepEqual(saved, {
    hero: { reference: 'asset.image', id: 'asset', target: '_self' },
    title: 'Keep',
  })
})
