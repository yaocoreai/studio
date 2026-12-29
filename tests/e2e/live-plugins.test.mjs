import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { main } from '../../packages/cli/main.mjs'
import { developmentPlugins } from '../../tools/dev-plugins.mjs'
import { isolateStorage } from '../fixtures/storage-env.mjs'

for (const dev of [false, true])
  test('Live folder plugin changes in ' + (dev ? 'development' : 'regular launch'), async (t) => {
    const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-live-browser-'))
    const previous = process.env.HOME
    process.env.HOME = home
    isolateStorage(t)
    const root = join(home, 'folder')
    fs.mkdirSync(root)
    const local = join(root, '.studio')
    let app, browser
    try {
      app = await main([root, '--no-open', '-p', '0'], dev, '', (opts, env) =>
        developmentPlugins(
          opts,
          env,
          async () => new Map(),
          async (row) => row.id === 'example',
        ),
      )
      browser = await chromium.launch(
        process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
      )
      const page = await browser.newPage()
      page.setDefaultTimeout(60000)
      await page.goto(app.url)
      const layout = page.frameLocator('iframe[data-plugin=layout]')
      await layout
        .frameLocator('iframe[data-plugin=dashboard][data-surface=page]')
        .locator('[data-widget]')
        .first()
        .waitFor()
      const original = await page.locator('iframe[data-plugin=layout]').elementHandle()
      async function change(write, matches) {
        const updated = page.waitForResponse(async (response) => {
          if (
            response.url() !== app.url + '/api' ||
            response.request().postDataJSON()?.op !== 'bootstrap'
          )
            return false
          const { value } = await response.json()
          return matches(value.plugins.find((p) => p.id === (dev ? 'example' : 'document')))
        })
        write()
        await updated
        assert(await original.evaluate((element) => element.isConnected))
      }
      if (dev) {
        const dir = join(local, 'plugins', 'example')
        const write = (title) =>
          fs.writeFileSync(
            join(dir, 'plugin.json'),
            JSON.stringify({
              id: 'example',
              type: 'plugin',
              apiVersion: 1,
              version: '1.0.0',
              title,
            }),
          )
        await change(
          () => {
            fs.mkdirSync(dir, { recursive: true })
            fs.writeFileSync(
              join(dir, 'package.json'),
              JSON.stringify({
                name: 'example',
                version: '1.0.0',
                studio: { type: 'plugin', manifest: 'plugin.json' },
              }),
            )
            write('First')
          },
          (p) => p?.active && p.title === 'First',
        )
        await change(
          () => write('Second'),
          (p) => p?.title === 'Second',
        )
        await change(
          () => fs.rmSync(dir, { recursive: true }),
          (p) => !p,
        )
      } else {
        const lock = join(local, 'extensions.lock.json')
        fs.mkdirSync(local, { recursive: true })
        const write = (productState) =>
          fs.writeFileSync(lock, JSON.stringify({ format: 1, entries: {}, productState }))
        await change(
          () => write({ document: 'disabled' }),
          (p) => p && !p.active,
        )
        await change(
          () => write({}),
          (p) => p?.active && p.installationScope === 'global',
        )
        await change(
          () => write({ document: 'disabled' }),
          (p) => p && !p.active,
        )
        await change(
          () => fs.unlinkSync(lock),
          (p) => p?.active,
        )
      }
    } finally {
      await browser?.close()
      app?.server?.closeAllConnections()
      app?.server?.close()
      process.env.HOME = previous
      fs.rmSync(home, { recursive: true, force: true })
    }
  })
