import test from 'node:test'
import assert from 'node:assert/strict'
import { activate } from '../../dist/providers/web-preview.mjs'
import { activate as proxy } from '../../dist/providers/proxy.mjs'
import { createRouter } from '../../packages/server/router.mjs'
import { filesystem } from '../../packages/services/files.mjs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { createServer } from 'node:http'
import fs from 'node:fs'
import { chromium } from 'playwright-core'

test('An external origin owner can replace either side of an HTTP preview without the shell', async (t) => {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'web-fixture-'))
  const files = filesystem({ root, home: join(root, '.studio'), base: root, readonly: true })
  const router = createRouter(root)
  const server = createServer((req, res) => {
    if (!router.dispatch(req, res)) res.writeHead(404).end()
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(async () => {
    await browser.close()
    server.closeAllConnections()
    server.close()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const owner = { id: 'vendor', active: true }
  const context = {
    files,
    origin: (id) => router.allocate(owner, id, server.address().port),
    ancestors: () => ["'self'"],
  }
  const vendor = context.origin('vendor')
  const html =
    '<script type="module">const r=await fetch("/data");document.body.textContent=await r.text()</script>'
  vendor.mount('/', (_, res) =>
    res.writeHead(200, { 'content-type': 'text/html' }).end('<body>' + html),
  )
  const page = await browser.newPage()
  page.setDefaultTimeout(7000)
  const reader = activate({ root, pluginConfig: { service: 'demo' } })
  fs.writeFileSync(join(root, 'example.html'), '<body>' + html)
  reader.host.bind({
    ...context,
    provide: (name) =>
      name === 'service.forward'
        ? (id, req, res) => {
            assert.equal(id, 'demo')
            assert.equal(req.url, '/data')
            res.end('vendor transport')
          }
        : undefined,
  })
  const { url } = await reader.host.manage('resolve', ['example.html'])
  await page.goto(url)
  await page.getByText('vendor transport').waitFor()
  assert.equal(await page.evaluate(() => window.studioEmbed.state.available), false)
  reader.host.close()
  const upstream = createServer((req, res) => res.end('official transport')).listen(0, '127.0.0.1')
  await once(upstream, 'listening')
  const sender = proxy({}).host
  t.after(() => {
    sender.close()
    upstream.closeAllConnections()
    upstream.close()
  })
  sender.bind(context)
  sender.manage('add', ['external', 'http://127.0.0.1:' + upstream.address().port])
  vendor.mount('/data', (req, res, head) =>
    sender.exports['service.forward']('external', req, res, head),
  )
  await page.goto(vendor.origin)
  await page.getByText('official transport').waitFor()
  vendor.dispose()
})
