import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID, randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { standaloneSource } from '../../../../tests/fixtures/sitenera-standalone.mjs'
import { processSessions } from '../../../../tools/sitenera/processes.mjs'
import { createRouter } from '../../../../packages/server/router.mjs'
import { activate } from '../../../../dist/providers/proxy.mjs'

const upstream = process.env.STUDIO_TEST_WEBUNIT
test(
  'Two real WebUnit projects share a Studio proxy without sharing data or lifetimes',
  { skip: !upstream, timeout: 420000 },
  async (t) => {
    const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-projects-'))
    const router = createRouter(root)
    const server = createServer((req, res) => {
      if (!router.dispatch(req, res))
        res.writeHead(404, { 'content-type': 'text/plain' }).end('Route not mounted')
    }).listen(0, '127.0.0.1')
    server.on('upgrade', (req, s, h) => {
      if (!router.dispatch(req, s, h)) s.destroy()
    })
    await once(server, 'listening')
    const { host: proxy, invoke } = activate({})
    const owner = { id: 'vendor', active: true }
    proxy.bind({ origin: (id) => router.allocate(owner, id, server.address().port) })
    const browser = await chromium.launch({ channel: 'chrome' })
    const context = await browser.newContext()
    const keys = new Map()
    const runner = processSessions((file, args, opt) => {
      const config = keys.get(opt.cwd)
      assert(config)
      Object.assign(opt.env, config)
      return spawn(file, args, opt)
    })
    const pending = []
    t.after(async () => {
      for (const timer of pending) clearInterval(timer)
      await browser.close()
      await runner.dispose()
      proxy.close()
      server.closeAllConnections()
      server.close()
      fs.rmSync(root, { recursive: true, force: true })
    })
    const sites = ['North', 'South'].map((name) => {
      const project = name + '.sitenera',
        source = join(root, project, 'source'),
        session = randomUUID()
      standaloneSource(upstream, source)
      keys.set(source, {
        APP_KEY: randomBytes(32).toString('hex'),
        THEME_KEY: randomBytes(32).toString('hex'),
        ADMIN_SKIP_LOGIN: 'false',
      })
      fs.writeFileSync(
        join(root, project, 'project.json'),
        JSON.stringify({ version: 3, name, service: { mode: 'local' }, admin: { mode: 'local' } }),
      )
      const read = (path) => ({
        text: fs.readFileSync(resolve(root, path), 'utf8'),
        revision: 'one',
      })
      const ctx = {
        root,
        signal: t.signal,
        services: { call: (_, args) => invoke('lease', args, { id: 'vendor' }) },
        resources: {
          read,
          list: (path) =>
            fs
              .readdirSync(path, { withFileTypes: true })
              .map((e) => ({ name: e.name, dir: e.isDirectory() })),
          exportTexts: (paths) => paths.map(read),
          checkWrites: (paths) =>
            paths.forEach(({ path }) => assert(path.startsWith(source + '/'))),
        },
      }
      const call = (operation, role = 'web', extra = {}) =>
        runner.call({ session, project, revision: 'one', operation, role, ...extra }, ctx)
      async function start(role, operation = 'start') {
        await call(operation, role, await call('review', role))
        for (let i = 0; i < 120; i++) {
          const row = (await call('status'))[role]
          assert.notEqual(row.state, 'failed', JSON.stringify(row.logs))
          if (row.state === 'running') return row
          await delay(500)
        }
        assert.fail('Startup timeout ' + name + ' ' + role)
      }
      pending.push(setInterval(() => call('status').catch(() => {}), 10000))
      return { name, call, start, source }
    })
    await Promise.all(
      sites.map(async (s) => {
        s.web = await s.start('web')
        assert.equal(s.web.installation, 'uninstalled')
      }),
    )
    const [a, b] = sites
    async function install(s) {
      await s.call('install', 'web', {
        setup: {
          siteName: s.name,
          account: 'demo-owner',
          name: 'Demo Owner',
          defaultLocale: 'en',
          defaultCurrency: 'USD',
          password: 'Aa8' + randomUUID(),
        },
      })
      assert.equal((await s.call('refresh')).web.installation, 'installed')
    }
    await install(a)
    assert.equal((await b.call('refresh')).web.installation, 'uninstalled')
    const early = await b.start('admin')
    const setupPage = await context.newPage()
    await setupPage.goto(early.url + '/install')
    const hasTemplate = await setupPage.evaluate(async () => {
      const response = await fetch('/_/public/install/setting-ticket', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ webOrigin: location.origin }),
      })
      const { ticket } = (await response.json()).data
      const settings = await fetch('/_setting_', { headers: { authorization: 'Bearer ' + ticket } })
      return settings.ok && (await settings.json()).data.templateSeeds.length > 0
    })
    assert.equal(hasTemplate, true)
    await setupPage.close()
    await install(b)
    // Exercise both browser clients concurrently only after both backends are ready.
    a.admin = await a.start('admin')
    b.admin = early
    await Promise.all(
      sites.map(async (s) => {
        s.page = await context.newPage()
        s.page.setDefaultTimeout(45000)
        for (const url of [s.web.url, s.admin.url])
          assert.equal(Number(new URL(url).port), server.address().port)
        const homepage = await s.page.goto(s.web.url + '/')
        assert.equal(homepage.status(), 200)
        const dashboard = await s.page.goto(s.admin.url + '/dashboard', { waitUntil: 'domcontentloaded' })
        assert.equal(dashboard.status(), 200, s.name + ' admin dashboard')
        await s.page.waitForURL('**/login**', { waitUntil: 'domcontentloaded' })
        await s.page.locator('#identifier').waitFor()
        assert.equal(
          await s.page.evaluate(
            async () => (await (await fetch('/_/public/install/status')).json()).data.installed,
          ),
          true,
        )
        await s.page.evaluate((value) => localStorage.setItem('site', value), s.name)
      }),
    )
    assert.equal(new Set(sites.flatMap((s) => [s.web.url, s.admin.url])).size, 4)
    for (const s of sites)
      assert.equal(await s.page.evaluate(() => localStorage.getItem('site')), s.name)
    // Enable the upstream development session only inside the disposable North child.
    keys.get(a.source).ADMIN_SKIP_LOGIN = 'true'
    const next = await a.start('web', 'restart')
    assert.equal(next.url, a.web.url)
    assert.equal(next.installation, 'installed')
    await a.page.goto(a.admin.url + '/')
    await a.page.waitForURL('**/dashboard**')
    const readSites = () =>
      a.page.evaluate(
        async () => (await (await fetch('/_/admin/cms-site/list?pageSize=25')).json()).data.items,
      )
    const entries = await readSites()
    assert.equal(entries.length, 1)
    const change = {
      siteId: entries[0].id,
      expectedRevision: entries[0].revision,
      remark: 'North updated',
    }
    assert.equal(
      await a.page.evaluate(
        async (data) =>
          (
            await fetch('/_/admin/cms-site/update', {
              method: 'PATCH',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(data),
            })
          ).status,
        change,
      ),
      200,
    )
    assert.equal((await readSites())[0].remark, 'North updated')
    assert.ok(
      [401, 403].includes(
        await b.page.evaluate(
          async () => (await fetch('/_/admin/cms-site/list?pageSize=25')).status,
        ),
      ),
    )
    await a.call('stop')
    assert.equal((await a.page.goto(a.admin.url)).status(), 404)
    assert.equal((await b.call('refresh')).web.installation, 'installed')
    assert.equal(
      await b.page.evaluate(async () => (await fetch('/_/public/install/status')).status),
      200,
    )
    await b.call('close')
    assert.equal((await b.page.goto(b.web.url)).status(), 404)
  },
)
