import test from 'node:test'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import http from 'node:http'
import { environment, base } from '../../packages/services/environment.mjs'
import { hash } from '../../packages/services/files.mjs'
import { serve } from '../../packages/server/index.mjs'
async function fixture(t, readonly = false) {
  fs.mkdirSync('studio-debug', { recursive: true })
  const root = fs.mkdtempSync(resolve('studio-debug', '.streams-'))
  const opts = { base, root, readonly, home: join(root, '.studio') }
  const app = await serve(opts, environment(opts), 0, true)
  t.after(() => {
    app.server.close()
    app.server.closeAllConnections()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const html = await (await fetch(app.url)).text()
  const headers = {
    origin: app.url,
    'x-studio': html.match(/name="studio"\s+content="([^"]+)"/)[1],
  }
  const request = (path, body, extra = {}) =>
    fetch(app.url + path, { method: 'POST', body, headers: { ...headers, ...extra } })
  return { root, request, headers, app }
}
test('Large streams enforce version, cancellation and path checks', async (t) => {
  const { root, request, app, headers } = await fixture(t)
  const body = randomBytes(5 * 1024 * 1024 + 19)
  const up = '/upload?path=sample.bin',
    down = '/download?path=sample.bin'
  const r = await request(up, body)
  assert.equal(r.status, 200)
  const first = await r.json()
  assert.equal(first.sha256, hash(body))
  const range = await request(down + '&start=65534&end=65542')
  assert.equal(range.headers.get('x-revision'), first.revision)
  assert.deepEqual(Buffer.from(await range.arrayBuffer()), body.subarray(65534, 65542))
  assert.equal((await request(down + '&end=99999999')).status, 400)
  const version = { 'x-revision': first.revision }
  const responses = await Promise.all([
    request(up, 'version A', version),
    request(up, 'version B', version),
  ])
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 400])
  assert.match(fs.readFileSync(join(root, 'sample.bin'), 'utf8'), /^version [AB]$/)
  assert.equal((await request(up, 'bad', version)).status, 400)
  fs.symlinkSync(root, join(root, 'alias'))
  for (const path of ['alias/sample.bin', '../.env', '.env', '.studio/config.json']) {
    assert.equal((await request('/upload?path=' + path, 'x')).status, 400)
    assert.equal((await request('/download?path=' + path)).status, 400)
  }
  const req = http.request(app.url + '/upload?path=aborted.bin', { method: 'POST', headers })
  req.on('error', () => {})
  req.write(body.subarray(0, 4096))
  const pending = () => fs.readdirSync(root).some((n) => n.startsWith('.studio-transfer-'))
  for (let i = 0; i < 100 && !pending(); i++) await new Promise((r) => setTimeout(r, 10))
  assert(pending())
  req.destroy()
  for (let i = 0; i < 100 && pending(); i++) await new Promise((r) => setTimeout(r, 10))
  assert(!pending())
  assert(!fs.existsSync(join(root, 'aborted.bin')))
})
test('Read-only access and unauthorized services', async (t) => {
  const { root, request } = await fixture(t, true)
  assert.equal((await request('/upload?path=x', 'no')).status, 400)
  assert(!fs.existsSync(join(root, 'x')))
  const r = await request(
    '/api',
    JSON.stringify({ op: 'service', args: { id: 'layout', op: 'read', args: { path: 'x' } } }),
  )
  assert.equal(r.status, 400)
  assert.match((await r.json()).error, /Service not authorized/)
})
test('Directory notifications reveal no names and reject links and protected paths', {timeout: 10000}, async t => {
  const {root, request} = await fixture(t, true)
  const folder = join(root, 'metadata')
  fs.mkdirSync(folder)
  fs.symlinkSync(folder, join(root, 'linked'))
  for (const path of ['linked', '.studio', '../metadata', 'missing']) {
    const response = await request('/watch?directory=' + encodeURIComponent(path))
    assert.equal(response.status, 400)
  }
  const response = await request('/watch?directory=metadata')
  assert.equal(response.status, 200)
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  try {
    fs.writeFileSync(join(folder, 'private-name'), 'private-value')
    let text = ''
    while (!text.includes('\n')) {
      const {done,value} = await reader.read()
      assert(!done)
      text += value
    }
    assert.deepEqual(JSON.parse(text.split('\n')[0]), [{path:'',type:'reset'}])
  } finally {
    await reader.cancel()
  }
})

test('Subtree invalidation covers nested edits without disclosing paths', { timeout: 10000 }, async t => {
  const { root, request } = await fixture(t, true)
  fs.mkdirSync(join(root, 'nested'))
  const response = await request('/watch?directory=.&recursive=1')
  if (!['darwin', 'win32'].includes(process.platform)) return assert.equal(response.status, 400)
  assert.equal(response.status, 200)
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  try {
    fs.writeFileSync(join(root, 'nested', 'private-name'), 'private-value')
    let text = ''
    while (!text.includes('\n')) {
      const { done, value } = await reader.read()
      assert(!done)
      text += value
    }
    assert.deepEqual(JSON.parse(text.split('\n')[0]), [{ path: '', type: 'reset' }])
  } finally {
    await reader.cancel()
  }
})

test('Watchers handle multiple subscribers, nested creation and cancellation', async (t) => {
  const { root, request } = await fixture(t)
  const subscribe = async () => {
    const reader = (await request('/watch')).body.pipeThrough(new TextDecoderStream()).getReader()
    let text = ''
    return {
      cancel: () => reader.cancel(),
      next: async () => {
        while (!text.includes('\n')) text += (await reader.read()).value
        const i = text.indexOf('\n'),
          events = JSON.parse(text.slice(0, i))
        text = text.slice(i + 1)
        return events
      },
    }
  }
  const a = await subscribe(),
    b = await subscribe()
  await Promise.all([a.next(), b.next()])
  fs.mkdirSync(join(root, 'nested'))
  fs.writeFileSync(join(root, 'nested/x'), 'one')
  fs.writeFileSync(join(root, '.env'), 'mock')
  for (const client of [a, b]) {
    const events = await client.next()
    assert(events.some((e) => e.path === 'nested/x' && e.type === 'create'))
    assert(!events.some((e) => e.path === '.env'))
  }
  await a.cancel()
  fs.renameSync(join(root, 'nested/x'), join(root, 'nested/y'))
  const moved = await b.next()
  assert(moved.some((e) => e.type === 'delete' && e.path === 'nested/x'))
  assert(moved.some((e) => e.type === 'create' && e.path === 'nested/y'))
  await b.cancel()
})

test('Preview revisions cannot overwrite whole streams', async (t) => {
  const { readTextPreview } = await import('../../packages/sdk/text-preview.ts')
  const { root, request } = await fixture(t)
  const path = 'sample.txt'
  const original = 'fiction@demo.invalid\n' + '€€\n'.repeat(160000)
  fs.writeFileSync(join(root, path), original)
  const api = async (op, args) => {
    const response = await request('/api', JSON.stringify({ op, args }))
    assert.equal(response.status, 200)
    return (await response.json()).value
  }
  const first = await readTextPreview(api, { path })
  assert.equal(first.preview.loaded, 65536)
  assert.ok(first.text.startsWith('[Email]'))
  const next = await readTextPreview(api, { path }, { step: 2, version: first.revision })
  assert.equal(next.preview.loaded, 131072)
  const write = await request('/upload?path=' + path, first.text, { 'x-revision': first.revision })
  assert.equal(write.status, 400)
  assert.equal(fs.readFileSync(join(root, path), 'utf8') === original, true)
})

test('Authorized Blob previews remain local and support cancellation', async () => {
  const { readTextPreview } = await import('../../packages/sdk/text-preview.ts')
  const sourceBlob = new Blob(['a'.repeat(65535) + '€' + 'b'.repeat(1048576)])
  const item = { path: 'virtual.txt', sourceBlob }
  const api = () => assert.fail('No requests allowed')
  const first = await readTextPreview(api, item)
  assert.equal(first.text.length, 65535)
  assert.equal(first.editableText, false)
  assert.equal(first.preview.loaded, 65536)
  const next = await readTextPreview(api, item, { step: 2, version: first.revision })
  assert.equal(next.text[65535], '€')
  await assert.rejects(readTextPreview(api, item, { step: 5 }), /Invalid preview range/)
  await assert.rejects(readTextPreview(api, item, { signal: AbortSignal.abort() }), {
    name: 'AbortError',
  })
})

test('View token revocation on disable, reactivation and permission change', async (t) => {
  const root = fs.mkdtempSync(join(process.env.TMPDIR || '/tmp', 'studio-views-'))
  const opts = { root, base, home: join(root, '.studio') }
  const plugin = {
    id: 'fixture',
    type: 'plugin',
    source: 'npm',
    active: true,
    hash: 'sample',
    permissions: ['read'],
    path: root,
    meta: { official:true,viewGrants:['protection.filter','commands.send'], viewBundle: 'view.js', services: ['read','pack','unpack'],
      portable: { extension: '.outline', entry: 'index.md' },
      assets: { 'worker.js': { entry: 'worker.ts' } } },
  }
  const env = environment(opts)
  const app = await serve(
    opts,
    {
      ...env,
      inspect: () => [...env.inspect().filter(p=>p.meta.server?.filesystem),plugin],
      load: () => ({ active: plugin.active, permissions: plugin.permissions }),
    },
    0,
    true,
  )
  t.after(() => {
    app.server.closeAllConnections()
    app.server.close()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const token = (html) => html.match(/name="studio" content="([^"]+)"/)[1]
  async function currentOrigin(){
  const bootstrap = await fetch(app.url + '/api', {
    method: 'POST',
    headers: { origin: app.url, 'x-studio': token(await (await fetch(app.url)).text()) },
    body: JSON.stringify({ op: 'bootstrap' }),
  })
  const view = (await bootstrap.json()).value.plugins.find((p) => p.id === plugin.id)
  assert(!view.viewGrants)
  return view.origin
  }
  let origin=await currentOrigin()
  async function renew(){
    const changed=await currentOrigin()
    assert.notEqual(origin,changed)
    origin=changed
  }
  async function send(secret) {
    const req = http.request(app.url + (secret ? '/api' : '/'), {
      method: secret ? 'POST' : 'GET',
      headers: { host: new URL(origin).host, origin, 'x-studio': secret || '' },
    })
    req.end(secret ? JSON.stringify({ op: 'services' }) : undefined)
    const [res] = await once(req, 'response')
    let body = ''
    for await (const chunk of res) body += chunk
    return secret ? res.statusCode : token(body)
  }
  const first = await send()
  assert.equal(await send(first), 200)
  async function transfer(url, secret, body) {
    const req = http.request(app.url + url, {
      method: secret ? 'POST' : 'GET',
      headers: { host: new URL(origin).host, origin, 'x-studio': secret || '' },
    })
    req.end(body)
    const [res] = await once(req, 'response')
    const chunks = []
    for await (const part of res) chunks.push(part)
    return { status: res.statusCode, bytes: Buffer.concat(chunks) }
  }
  fs.writeFileSync(join(root,'worker.js'),'// fixture')
  assert.equal((await transfer('/worker.js')).bytes.toString(),'// fixture')
  assert.notEqual((await transfer('/other.js')).status,200)
  fs.mkdirSync(join(root,'A.outline'))
  fs.writeFileSync(join(root,'A.outline/index.md'),'Sample')
  const pack = '/pack?path=A.outline'
  const unpack = '/unpack?path=B.outline'
  const zip = await transfer(pack,first)
  assert.equal(zip.status,200)
  assert.equal((await transfer('/pack?path=A.cx',first)).status,400)
  assert.equal((await transfer(unpack,first,zip.bytes)).status,400)
  plugin.permissions = ['write']
  await renew()
  const writer = await send()
  assert.equal((await transfer(pack,writer)).status,400)
  assert.equal((await transfer(unpack,writer,zip.bytes)).status,200)
  assert.equal(fs.readFileSync(join(root,'B.outline/index.md'),'utf8'),'Sample')
  assert.equal((await transfer(unpack,writer,zip.bytes)).status,400)
  plugin.permissions = ['read']
  assert.equal((await transfer(pack,first)).status,400)
  await renew()
  const latest = await send()
  plugin.active = false
  assert.equal(await send(latest), 400)
  assert.notEqual((await transfer('/worker.js')).status,200)
  plugin.active = true
  assert.equal(await send(first), 400)
  await renew()
  const second = await send()
  assert.equal(await send(second), 200)
  plugin.permissions = []
  assert.equal(await send(second), 400)
  await renew()
  assert.equal(await send(await send()), 200)
})

test('Only immutable static files may be cached', async (t) => {
  const { root, app, request } = await fixture(t)
  fs.writeFileSync(join(root, 'example.txt'), 'example')
  const script = await fetch(app.url + '/app.js')
  const etag = script.headers.get('etag')
  assert(etag)
  await script.arrayBuffer()
  const hit = await fetch(app.url + '/app.js', { headers: { 'If-None-Match': etag } })
  assert.equal(hit.status, 304)
  assert.equal(await hit.text(), '')
  for (const response of [
    await fetch(app.url),
    await request('/api', JSON.stringify({ op: 'read', args: { path: 'example.txt' } })),
    await request('/download?path=example.txt'),
  ]) {
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.get('etag'), null)
    await response.arrayBuffer()
  }
})

test('Protected downloads reject plaintext substitutions and writes', async (t) => {
  const { root, request } = await fixture(t)
  const path = join(root, 'sample.txt')
  const sealed = Buffer.concat([Buffer.from('STUDIO-ENCRYPTED\0'), randomBytes(24 + 4112)])
  fs.writeFileSync(path, sealed)
  const url = '/download?path=sample.txt&guarded=1'
  assert.equal((await request('/download?path=sample.txt')).status, 400)
  assert.deepEqual(Buffer.from(await (await request(url)).arrayBuffer()), sealed)
  assert.equal((await request('/upload?path=sample.txt&guarded=1', 'overwrite')).status, 400)
  assert.deepEqual(fs.readFileSync(path), sealed)
  fs.writeFileSync(path, 'fictional plaintext')
  assert.equal((await request(url)).status, 400)
  fs.writeFileSync(path, sealed.subarray(0, 24))
  assert.equal((await request(url)).status, 400)
  fs.writeFileSync(path + '.studio-ref', sealed)
  assert.equal((await request('/download?path=sample.txt.studio-ref&guarded=1')).status, 400)
})

test('Saving index rules resets watchers without reporting deletions and enforces uploads', { timeout: 10000 }, async t => {
  const { root, request } = await fixture(t)
  fs.writeFileSync(join(root, 'skip'), 'example')
  const reader = (await request('/watch')).body.pipeThrough(new TextDecoderStream()).getReader()
  t.after(() => reader.cancel())
  const next = async () => JSON.parse((await reader.read()).value.trim())
  const reset = [{ path: '', type: 'reset' }]
  assert.deepEqual(await next(), reset)
  const rules = {
    directories: 'directory', files: 'readonly', deletionDirectories: '', deletionFiles: '', hiddenDirectories: '', hiddenFiles: '',
    indexDirectories: '', indexFiles: 'skip', searchDirectories: '', searchFiles: '',
  }
  const save = value => request('/api', JSON.stringify({ op: 'config', args: { key: 'fileRules', value } }))
  assert.equal((await save({ ...rules, files: 'bad/path' })).status, 400)
  assert.equal((await save(rules)).status, 200)
  assert.deepEqual(await next(), reset)
  assert.equal((await request('/upload?path=readonly', 'denied')).status, 400)
  assert.equal((await request('/upload?path=directory', 'file')).status, 200)
  fs.writeFileSync(join(root, 'skip'), 'changed')
  const events = await next()
  assert(!events.some(e => e.path === 'skip'))
  assert(events.some(e => e.path === 'directory'))
})

test('callback and HTTP watchers share resets and survive a disconnected listener', { timeout: 10000 }, async (t) => {
  const { transport } = await import('../../packages/services/streams.mjs')
  const { EventEmitter } = await import('node:events')
  const { tmpdir } = await import('node:os')
  const root = fs.mkdtempSync(join(tmpdir(), 'watch-'))
  const stream = transport({
    locate: (path) => ({ p: join(root, path) }),
    indexRulesKey: () => '',
    indexExcluded: () => false,
    applies: () => false,
  })
  t.after(() => {
    stream.closeWatches()
    fs.rmSync(root, { recursive: true, force: true })
  })
  assert.throws(() => stream.observeChanges(null), /INVALID_INPUT/)
  const output = new EventEmitter()
  const receive = (batch) => output.emit('batch', batch)
  const res = Object.assign(new EventEmitter(), {
    writeHead() {},
    flushHeaders() {},
    write(line) { this.emit('batch', JSON.parse(line)) },
    end() { this.emit('close') },
  })
  const both = () => Promise.all([once(output, 'batch'), once(res, 'batch')])
  const reset = both()
  stream.observeChanges(() => { throw Error('disconnected') })
  const stop = stream.observeChanges(receive)
  await stream('/watch', { url: '/watch' }, res)
  for (const [batch] of await reset) assert.equal(batch[0].type, 'reset')
  const change = both()
  fs.writeFileSync(join(root, 'game.json'), '{}')
  stream.schedule()
  for (const [batch] of await change)
    assert.deepEqual(batch, [{ path: 'game.json', type: 'create' }])
  stop()
  res.end()
})

test('An edit during directory watcher startup invalidates even if the OS drops the event', { timeout: 10000 }, async t => {
  const { root, request } = await fixture(t, true)
  const folder = join(root, 'startup')
  fs.mkdirSync(folder)
  const { EventEmitter } = await import('node:events')
  const watch = fs.watch
  t.mock.method(fs, 'watch', (path, ...args) => path === folder
    ? Object.assign(new EventEmitter(), { close() {} })
    : watch(path, ...args))
  const response = await request('/watch?directory=startup')
  assert.equal(response.status, 200)
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  try {
    fs.writeFileSync(join(folder, 'hidden-name'), 'fixture')
    assert.deepEqual(JSON.parse((await reader.read()).value), [{ path: '', type: 'reset' }])
  } finally {
    await reader.cancel()
  }
})

test(
  'Replacing a directory at the same path rebinds its watcher and releases stale handles',
  { timeout: 5000 },
  async (t) => {
    const { transport } = await import('../../packages/services/streams.mjs')
    const { EventEmitter } = await import('node:events')
    const { tmpdir } = await import('node:os')
    const root = fs.mkdtempSync(join(tmpdir(), 'watch-replace-'))
    const folder = join(root, 'reports')
    fs.mkdirSync(folder)
    const handles = []
    const stream = transport({
      driver: {
        ...fs,
        watch(path, options, notify) {
          const handle = Object.assign(new EventEmitter(), {
            path,
            notify,
            closed: false,
            close() {
              this.closed = true
            },
          })
          handles.push(handle)
          return handle
        },
      },
      locate: (path) => ({ p: join(root, path) }),
      indexRulesKey: () => '',
      indexExcluded: () => false,
      applies: () => false,
    })
    t.after(() => {
      stream.closeWatches()
      fs.rmSync(root, { recursive: true, force: true })
    })
    const events = new EventEmitter()
    const reset = once(events, 'batch')
    const stop = stream.observeChanges((batch) => events.emit('batch', batch))
    await reset
    const old = handles.find((h) => h.path === folder)
    fs.renameSync(folder, join(root, 'previous'))
    fs.mkdirSync(folder)
    const replaced = once(events, 'batch')
    stream.schedule()
    await replaced
    assert(old.closed, 'watcher still follows the old directory')
    const active = handles.find((h) => h.path === folder && !h.closed)
    assert(active)
    // The OS may drop the first event while the replacement watcher attaches.
    const missed = once(events, 'batch')
    fs.writeFileSync(join(folder, 'during-attach.json'), '[]')
    const [recovered] = await missed
    assert(recovered.some((change) => change.path === join('reports', 'during-attach.json')))
    old.emit('error', new Error('late error'))
    const updated = once(events, 'batch')
    fs.writeFileSync(join(folder, 'new.json'), '[]')
    active.notify()
    const [batch] = await updated
    assert(batch.some((change) => change.path === join('reports', 'new.json')))
    stop()
    assert(handles.every((h) => h.closed))
  },
)
