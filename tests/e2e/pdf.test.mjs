import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

test('PDF supports continuous high-DPI reading, page jumps and narrow views', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-create-'))
  const before = process.env.HOME
  process.env.HOME = temp
  t.after(() => {
    if (before === undefined) delete process.env.HOME
    else process.env.HOME = before
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const { environment } = await import('../../packages/services/environment.mjs')
  const { serve } = await import('../../packages/server/index.mjs')
  const { hash } = await import('../../packages/services/files.mjs')
  const root = join(temp, 'work')
  fs.mkdirSync(root)
  const browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  try {
    const source = await browser.newPage()
    await source.setContent(
      Array.from(
        { length: 8 },
        (_, i) => `<div style="break-before:page">Sheet ${i + 1}</div>`,
      ).join(''),
    )
    await source.pdf({ path: join(root, 'Sample.pdf') })
    await source.close()
    const opts = { base: process.cwd(), root, home: join(root, '.studio'), wid: hash(root) }
    const env = environment(opts)
    env.sync()
    const folder = join(opts.home, 'workspaces', opts.wid)
    fs.mkdirSync(folder, { recursive: true })
    const file = { name: 'Sample.pdf', path: 'Sample.pdf', ext: '.pdf', dir: false }
    fs.writeFileSync(
      join(folder, 'state.json'),
      JSON.stringify({ tabs: [file], active: file.path, sidebar: false }),
    )
    const app = await serve(opts, env, 0, true)
    try {
      for (const deviceScaleFactor of [1, 2]) {
        const page = await browser.newPage({
          deviceScaleFactor,
          viewport: { width: 1600, height: 1000 },
        })
        page.setDefaultTimeout(10000)
        await page.goto(app.url + '/#workspace')
        const layout = page.frameLocator('[data-plugin="layout"]')
        const ws = layout.frameLocator('[data-plugin="workspace"][data-surface="page"]')
        const view = ws.frameLocator('iframe[data-plugin="files"][data-surface="page"]:visible')
        const first = view.locator('[data-pdf-page="1"]')
        await first.getByText('Sheet 1').waitFor()
        assert(
          await first
            .locator('canvas')
            .evaluate((el) => el.width >= el.clientWidth * window.devicePixelRatio - 2),
        )
        const activate = (name) => {
          const button = view.locator('.bar').getByRole('button', { name, exact: true })
          return deviceScaleFactor === 1 ? button.click() : button.press('Enter')
        }
        await activate('Next page')
        const input = view.locator('input[inputmode=numeric]')
        await view.locator('input[inputmode=numeric][value="2"]').waitFor()
        await input.fill('7')
        await input.press('Enter')
        await view.getByText('Sheet 7').waitFor()
        await view.locator('footer').getByText(/7 \/ \d+ · \d+%/).waitFor()
        await first.locator('canvas').waitFor({ state: 'detached' })
        await activate('Zoom in')
        await activate('Fit to width')
        await page.setViewportSize({ width: 600, height: 740 })
        await view.getByText('Sheet 7').waitFor()
        await view.locator('[data-pdf-page="7"] span').first().waitFor()
        assert(
          await first.evaluate(
            (el) => el.parentElement.scrollWidth <= el.parentElement.clientWidth + 1,
          ),
        )
        await page.close()
      }
    } finally {
      app.server.closeAllConnections()
      app.server.close()
    }
  } finally {
    await browser.close()
  }
})
