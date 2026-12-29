import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

test('Documentation projects resolve language, headings and confirmed local links', async (t) => {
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
  fs.cpSync('docs', root, { recursive: true })
  const opts = { base: process.cwd(), root, home: join(root, '.studio') }
  const env = environment(opts)
  const app = await serve(opts, env, 0, true)
  try {
    const browser = await chromium.launch(
      process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
    )
    try {
      const page = await browser.newPage()
      page.setDefaultTimeout(10000)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(app.url + '/#explorer')
      const layout = page.frameLocator('[data-plugin="layout"]')
      const ws = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]')
      const rendered = (view) =>
        view
          .frameLocator('[data-plugin="document"]')
          .frameLocator('iframe.plugin-frame[sandbox~="allow-scripts"]:visible')
      const project = ws.frameLocator(
        'iframe[data-plugin="document"][data-surface="page"]:visible',
      )
      const file = 'iframe[data-plugin="files"][data-surface="page"]:visible'
      const inner = rendered(project.frameLocator('[data-note="0"] ' + file))
      for (const [slug, title] of [
        ['features', 'Using Studio'],
        ['runtime', 'Studio runtime and verification'],
        ['privacy-acceptance', 'Privacy acceptance report'],
        ['guide', 'Studio user and developer guide'],
      ]) {
        await ws
          .getByRole('treeitem', { name: slug + '.ax', exact: true })
          .locator('.tree-name')
          .click()
        // Resolve the nested frames only after the previous project has been replaced.
        await project.locator('[data-note="0"]').getByText(title, { exact: true }).first().waitFor({ state: "attached" })
        await inner.getByRole('heading', { name: title, exact: true }).first().waitFor()
        await project.getByRole('button', { name: 'Restore window', exact: true }).waitFor()
        if (slug === 'privacy-acceptance') {
          assert.equal(await project.locator('[data-note]:visible').count(), 1)
          await project.getByRole('button', { name: 'Restore window', exact: true }).click()
          await project.locator('[data-note]:visible').nth(1).waitFor()
          assert.equal(await project.locator('[data-note]:visible').count(), 2)
        }
      }
      await inner.getByRole('link', { name: 'Package a plugin' }).click()
      assert(
        Math.abs(
          await inner
            .locator('h3[id="build-and-package"]')
            .evaluate((el) => el.getBoundingClientRect().top),
        ) < 2,
      )
      await inner.getByRole('link', { name: 'files and privacy' }).click()
      await layout.getByRole('button', { name: 'Open', exact: true }).last().click()
      const heading = rendered(ws.frameLocator(file)).locator('h2[id="privacy"]')
      await heading.waitFor()
      await heading
        .evaluate(
          (el) =>
            new Promise((resolve) => {
              const observer = new IntersectionObserver((entries) => {
                if (entries[0].isIntersecting) {
                  observer.disconnect()
                  resolve(true)
                }
              })
              observer.observe(el)
              setTimeout(() => {
                observer.disconnect()
                resolve(false)
              }, 2000)
            }),
        )
        .then((visible) => assert(visible, 'target section should be visible'))
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  } finally {
    app.server.closeAllConnections()
    app.server.close()
  }
})
