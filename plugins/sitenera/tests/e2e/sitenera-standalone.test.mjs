import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { standaloneSource } from '../../../../tests/fixtures/sitenera-standalone.mjs'
import { processSessions } from '../../../../tools/sitenera/processes.mjs'

const upstream = process.env.STUDIO_TEST_WEBUNIT
test(
  'real standalone SQLite, wizard, Admin dashboard and restart',
  { skip: !upstream, timeout: 420000 },
  async (t) => {
    const { DatabaseSync } = await import('node:sqlite')
    const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-standalone-'))
    const project = 'Sample.sitenera',
      session = randomUUID(),
      source = join(root, project, 'source')
    t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    standaloneSource(upstream, source)
    const database = join(source, 'apps/service/runtime/sqlite/default.sqlite')
    assert(!fs.existsSync(database))
    fs.writeFileSync(
      join(root, project, 'project.json'),
      JSON.stringify({
        version: 3,
        name: 'Test workshop',
        service: { mode: 'local' },
        admin: { mode: 'local' },
      }),
    )
    let devLogin = false
    const keys = {
      APP_KEY: randomBytes(32).toString('hex'),
      THEME_KEY: randomBytes(32).toString('hex'),
    }
    const runner = processSessions((file, args, opt) => {
      assert.equal(opt.cwd, source)
      Object.assign(opt.env, keys, { ADMIN_SKIP_LOGIN: String(devLogin) })
      return spawn(file, args, opt)
    })
    t.after(() => runner.dispose())
    const read = (path) => ({ text: fs.readFileSync(resolve(root, path), 'utf8'), revision: 'one' })
    const ctx = {
      root,
      signal: t.signal,
      resources: {
        read,
        exportTexts: (paths) => paths.map(read),
        list: (path) =>
          fs
            .readdirSync(path, { withFileTypes: true })
            .map((e) => ({ name: e.name, dir: e.isDirectory() })),
        checkWrites: (paths) => paths.forEach(({ path }) => assert(path.startsWith(source + '/'))),
      },
    }
    const call = (operation, role, more = {}) =>
      runner.call({ session, project, revision: 'one', role, operation, ...more }, ctx)
    const pulse = setInterval(() => call('status').catch(() => {}), 10000)
    t.after(() => clearInterval(pulse))
    async function start(role, operation = 'start') {
      const plan = await call('review', role)
      await call(operation, role, plan)
      for (let i = 0; i < 100; i++) {
        const row = (await call('status'))[role]
        if (row.state === 'failed') assert.fail(JSON.stringify(row.logs))
        if (row.state === (role === 'database' ? 'ready' : 'running')) return row
        await delay(500)
      }
      assert.fail(role + ' startup timed out')
    }
    function counts() {
      const db = new DatabaseSync(database, { readOnly: true })
      try {
        return [
          'database_migration_records',
          'admin_accounts',
          'cms_sites',
          'cms_pages',
          'cms_themes',
        ].map((name) => db.prepare('SELECT count(*) AS n FROM ' + name).get().n)
      } finally {
        db.close()
      }
    }
    assert.equal((await start('database')).migrated, true)
    const [migrations, ...empty] = counts()
    assert(migrations > 0)
    assert.deepEqual(empty, [0, 0, 0, 0])
    t.diagnostic('SQLite migrations: ' + migrations)
    assert.equal((await start('web')).installation, 'uninstalled')
    await start('admin')
    const browser = await chromium.launch({ channel: 'chrome' })
    t.after(() => browser.close())
    const page = await browser.newPage({ locale: 'en-US' })
    await page.route('**/*', (route) =>
      ['localhost', '127.0.0.1'].includes(new URL(route.request().url()).hostname)
        ? route.continue()
        : route.abort(),
    )
    page.setDefaultTimeout(45000)
    const running = await call('status')
    const origin = running.admin.url
    const service = running.web.url
    await page.goto(origin + '/install')
    await page.getByText('US Dollar (USD)', { exact: true }).first().waitFor()
    await page.getByPlaceholder('Enter a site name').fill('Test workshop')
    await page.getByPlaceholder('www.example.com').fill('localhost')
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByPlaceholder('Enter an administrator account').fill('demo-owner')
    await page.getByPlaceholder('Enter an administrator name').fill('Demo Owner')
    await page.getByPlaceholder('Enter an administrator password').fill('W8' + randomUUID())
    await page.getByRole('button', { name: 'Install', exact: true }).last().click()
    await page.waitForURL('**/login**')
    await page.locator('#identifier').waitFor()
    assert.equal((await call('status')).web.installation, 'installed')
    assert.deepEqual(counts(), [migrations, 1, 1, 1, 1])
    t.diagnostic('Wizard created one administrator, site, page and theme. Sign-in page loaded.')
    const denied = await page.request.get(service + '/_/admin/cms-site/list?pageSize=25', {
      headers: { Origin: origin },
    })
    assert([401, 403].includes(denied.status()), 'Anonymous CMS access must be rejected')
    // WebUnit development login is scoped to this disposable child. Do not automate the human challenge.
    devLogin = true
    assert.equal((await start('web', 'restart')).installation, 'installed')
    await page.goto(origin + '/')
    await page.waitForURL('**/dashboard**')
    const sites = async () => {
      const res = await page.request.get(service + '/_/admin/cms-site/list?pageSize=25', {
        headers: { Origin: origin },
      })
      assert.equal(res.status(), 200)
      const { data } = await res.json()
      assert.equal(data.items.length, 1)
      return data.items[0]
    }
    const site = await sites()
    assert.equal(site.domains[0].host, 'localhost')
    const edit = await page.request.patch(service + '/_/admin/cms-site/update', {
      headers: { Origin: origin },
      data: { siteId: site.id, expectedRevision: site.revision, remark: 'Tested locally' },
    })
    assert.equal(edit.status(), 200)
    assert.equal((await sites()).remark, 'Tested locally')
    const homepage = await page.request.get(service + '/')
    assert.equal(homepage.status(), 200)
    assert.match(homepage.headers()['content-type'], /text\/html/)
    t.diagnostic('Admin dashboard, authenticated site update and public homepage verified')
    await call('stop', 'web')
    assert.equal((await call('status')).admin.state, 'stopped')
    assert.equal((await start('web')).installation, 'installed')
    await start('admin')
    await page.goto(origin + '/')
    await page.waitForURL('**/dashboard**')
    assert.equal((await sites()).remark, 'Tested locally')
    assert.deepEqual(counts(), [migrations, 1, 1, 1, 1])
    devLogin = false
    assert.equal((await start('web', 'restart')).installation, 'installed')
    await page.context().clearCookies()
    await page.goto(origin + '/dashboard')
    await page.waitForURL('**/login**')
    await page.locator('#identifier').waitFor()
    t.diagnostic('Anonymous CMS access refused and normal login restored')
    await call('close')
    assert.deepEqual(await call('status'), {})
  },
)
