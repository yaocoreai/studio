import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, get as request } from 'node:http'
import { once } from 'node:events'
import { createRouter, selectExport } from '../../packages/server/router.mjs'
import { activate } from '../../dist/providers/proxy.mjs'
import { compilePage } from '../../dist/providers/web-preview.mjs'
import { filesystem } from '../../packages/services/files.mjs'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

function fetch(url, { headers = {} } = {}) {
  const addr = new URL(url)
  return new Promise((done, fail) => {
    request(
      {
        agent: false,
        host: '127.0.0.1',
        port: addr.port,
        path: addr.pathname + addr.search,
        headers: { ...headers, host: addr.host },
      },
      async (r) => {
        let body = ''
        for await (const part of r) body += part
        done({
          status: r.statusCode,
          headers: new Headers(r.headers),
          text: () => body,
          json: () => JSON.parse(body),
        })
      },
    ).on('error', fail)
  })
}
test('Independent owners mount routes, select longest prefix, reject conflicting mounts and release all connections', async (t) => {
  const router = createRouter('demo'),
    owner = { id: 'example', active: true }
  const server = createServer((req, res) => {
    if (!router.dispatch(req, res)) res.writeHead(404).end()
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const api = router.allocate(owner, 'docs', server.address().port)
  api.mount('/', (_, r) => r.end('root'))
  api.mount('/api/', (_, r) => r.end('child'))
  assert.throws(() => api.mount('/', () => {}), /conflict/)
  assert.throws(() => router.allocate(owner, 'docs', server.address().port), /conflict/)
  const get = (path, headers = {}) => fetch(api.origin + path, { headers })
  assert.equal(await (await get('/api/items')).text(), 'child')
  assert.equal(await (await get('/apix')).text(), 'root')
  assert.equal((await get('/api/', { origin: 'http://bad.example' })).status, 403)
  assert.equal((await get('/', { 'service-worker': 'script' })).status, 403)
  assert.equal((await get('/%2fetc')).status, 403)
  router.revoke(owner)
  assert.equal((await get('/')).status, 404)
})
test('Proxy preserves range, strips credentials, refuses foreign targets and leaves upstream alive on removal', async (t) => {
  const backend = createServer((req, res) => {
    if (req.url === '/redirect')
      return res.writeHead(302, { location: 'https://example.invalid' }).end()
    res.writeHead(206, { 'set-cookie': 'secret=hidden' })
    res.end(
      JSON.stringify({
        url: req.url,
        range: req.headers.range,
        cookie: req.headers.cookie,
        key: req.headers['x-studio'],
      }),
    )
  }).listen(0, '127.0.0.1')
  await once(backend, 'listening')
  const router = createRouter('example')
  const server = createServer((req, res) => {
    if (!router.dispatch(req, res)) res.writeHead(404).end()
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { host, invoke, reconcile } = activate({})
  t.after(() => {
    host.close()
    for (const s of [server, backend]) {
      s.closeAllConnections()
      s.close()
    }
  })
  host.bind({
    origin: (id) => router.allocate({ id: 'independent', active: true }, id, server.address().port),
  })
  const addr = 'http://127.0.0.1:' + backend.address().port
  for (const target of [
    'https://example.com',
    'http://127.0.0.1:' + server.address().port,
    'http://user@localhost:8080',
  ])
    assert.throws(() => host.manage('add', ['private', target]))
  const { url } = host.manage('add', ['demo', addr])
  const r = await fetch(url + 'item?x=1', {
    headers: { range: 'bytes=0-2', 'x-studio': 'never', cookie: 'a=b' },
  })
  assert.equal(r.status, 206)
  assert.equal(r.headers.get('set-cookie'), null)
  assert.deepEqual(await r.json(), { url: '/item?x=1', range: 'bytes=0-2' })
  assert.equal((await fetch(url + 'redirect')).status, 502)
  host.manage('remove', ['demo'])
  assert.equal((await fetch(url)).status, 404)
  assert.equal((await fetch(addr)).status, 206)
  const session = 'e'.repeat(36)
  const lease = (id, { routes, ...payload }) => {
    if (routes) payload.routes = [{name: 'site', path: '/', port: routes.site['/'], publicHost: false}]
    return Object.fromEntries(invoke('lease', payload, { id, generation: 'initial' }).map(({ name, url }) => [name, url]))
  }
  const routes = { site: { '/': backend.address().port } }
  const first = lease('one', { session, routes, active: ['site'] })
  const second = lease('two', { session, routes, active: [] })
  assert.notEqual(first.site, second.site)
  assert.equal((await fetch(second.site)).status, 503)
  const response = await fetch(first.site, {
    headers: { cookie: 'id=test', 'x-studio': 'private' },
  })
  assert.equal(response.headers.get('set-cookie'), 'secret=hidden')
  assert.deepEqual(response.json(), { url: '/', cookie: 'id=test' })
  assert.equal((await fetch(first.site, { headers: { origin: second.site } })).status, 403)
  assert.throws(
    () => lease('one', { session, routes: { site: { '/': 1234 } }, active: ['site'] }),
    /changed/,
  )
  assert.throws(
    () => lease('bad', { session, routes: { site: { '/': server.address().port } }, active: [] }),
    /loopback/,
  )
  lease('one', { session, release: true, active: [] })
  lease('two', { session, active: ['site'] })
  assert.equal((await fetch(first.site)).status, 404)
  assert.equal((await fetch(second.site)).status, 206)
  reconcile([{ id: 'two', generation: 'replacement' }])
  assert.equal((await fetch(second.site)).status, 404)
})
test('HTML bundles local modules, custom elements and filtered assets, refusing private paths and missing packages', async (t) => {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'preview-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const files = filesystem({ root, home: join(root, '.studio'), base: root, readonly: true })
  const save = (file, s) => fs.writeFileSync(join(root, file), s)
  save('index.html', '<script type="module" src="./main.ts"></script><img src="icon.png">')
  save('icon.png', 'image')
  save('main.ts', "import './demo.widget'")
  save('demo.widget', 'demo-tag')
  const run = () =>
    compilePage(files, root, 'index.html', (ext) =>
      ext === 'widget'
        ? ({ source }) => ({
            code:
              'customElements.define(' + JSON.stringify(source) + ',class extends HTMLElement{})',
          })
        : null,
    )
  const { html } = await run()
  assert.match(html, /customElements.define/)
  assert(html.indexOf('studio.embed.v1') >= 0 && html.indexOf('studio.embed.v1') < html.indexOf('customElements.define'))
  assert(!fs.readFileSync(join(root, 'index.html'), 'utf8').includes('studio.embed.v1'))
  assert.match(html, /data:image\/png;base64/)
  const direct = await compilePage(files, root, 'demo.widget', () => ({ source }) => ({
    code: 'export function mount(root){root.textContent=' + JSON.stringify(source) + '}',
  }))
  assert.match(direct.html, /demo-tag/)
  assert.doesNotMatch(direct.html, /react-dom/)
  await assert.rejects(compilePage(files, root, 'demo.widget'), /Unsupported entry/)
  save('main.ts', "import './.env.js'")
  save('.env.js', 'throw Error("secret")')
  await assert.rejects(run, /Outside preview/)
  save('main.ts', "import 'package-does-not-exist'")
  await assert.rejects(run, /Could not resolve/)
})

test('Transport exports follow public bindings without fallback across owners or versions', () => {
  const owners = ['a', 'b'].map((id) => ({
    id,
    active: true,
    host: { exports: { stream: () => id } },
  }))
  const pick = (bindings) => selectExport(owners, bindings, 'stream', 'example.resolve', 2)
  assert.throws(() => pick({ 'example.resolve@1': 'a' }), /Conflicting/)
  const binding = { 'example.resolve@2': 'b' }
  assert.equal(pick(binding).id, 'b')
  owners[1].active = false
  assert.equal(pick(binding), undefined)
  assert.equal(pick({}).id, 'a')
})
