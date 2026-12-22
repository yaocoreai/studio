import labels from '../../languages/zh-CN/messages.json' with { type: 'json' }
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

test('Localized project entry and explicitly opened base document edit independently', async (t) => {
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
  const { saveLanguage } = await import('../../packages/services/language.mjs')
  saveLanguage('zh-CN')
  const root = join(temp, 'work')
  fs.mkdirSync(root)
  fs.cpSync('docs/runtime.ai', join(root, 'runtime.ai'), { recursive: true })
  const opts = { base: process.cwd(), root, home: join(root, '.studio'), wid: hash(root) }
  const env = environment(opts)
  env.sync()
  const app = await serve(opts, env, 0, true)
  try {
    const browser = await chromium.launch(
      process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
    )
    try {
      const page = await browser.newPage({ viewport: { width: 1900, height: 950 } })
      page.setDefaultTimeout(10000)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(app.url + '/#workspace')
      const layout = page.frameLocator('[data-plugin="layout"]')
      const ws = layout.frameLocator('[data-plugin="workspace"][data-surface="page"]')
      const rendered = (view) =>
        view
          .frameLocator('[data-plugin="interactive-document"]')
          .frameLocator('iframe.plugin-frame[sandbox="allow-scripts"]:visible')
      const project = ws.frameLocator(
        'iframe[data-plugin="interactive-document"][data-surface="page"]:visible',
      )
      const file = 'iframe[data-plugin="files"][data-surface="page"]:visible'
      const windowAt = (i) => project.frameLocator(`[data-note="${i}"] ` + file)
      const source = join(root, 'runtime.ai/index.mdx')
      const translation = join(root, 'runtime.ai/index-zh.mdx')
      const original = fs.readFileSync(source, 'utf8')
      const translated = fs.readFileSync(translation, 'utf8')
      await ws
        .getByRole('treeitem', { name: 'runtime.ai', exact: true })
        .locator('.tree-name')
        .click()
      const primary = windowAt(0)
      await rendered(primary).getByRole('link', { name: 'English', exact: true }).click()
      await layout.getByRole('button', { name: labels.Open, exact: true }).last().click()
      const secondary = windowAt(1)
      await rendered(secondary)
        .getByRole('heading', { name: 'Studio runtime and verification', exact: true })
        .waitFor()
      await project.locator('.board-world[aria-busy="false"]').waitFor()
      const edit = async (frame, path, marker) => {
        await frame.getByRole('button', { name: labels.Edit, exact: true }).click()
        await frame.locator('.monaco-editor textarea.inputarea, textarea.editor').first().focus()
        await page.keyboard.press('Home')
        const saved = page.waitForResponse(
          (r) =>
            r.url().endsWith('/api') &&
            r.request().postDataJSON()?.op === 'save' &&
            r.request().postDataJSON()?.args?.path === 'runtime.ai/' + path,
        )
        await page.keyboard.insertText(marker)
        assert((await saved).ok())
        await frame.getByRole('button', { name: labels.Preview, exact: true }).click()
      }
      await edit(secondary, 'index.mdx', 'EditedBase')
      assert(fs.readFileSync(source, 'utf8').includes('EditedBase'))
      assert.equal(fs.readFileSync(translation, 'utf8'), translated)
      await edit(primary, 'index-zh.mdx', 'EditedTranslation')
      assert(fs.readFileSync(translation, 'utf8').includes('EditedTranslation'))
      assert.equal(fs.readFileSync(source, 'utf8').replace('EditedBase', ''), original)
      // A denied directory read during automatic selection affects only that window.
      const nested = join(root, 'runtime.ai/nested')
      fs.mkdirSync(nested)
      fs.writeFileSync(join(nested, 'home.mdx'), '# Default')
      await page.route('**/api', (route) => {
        const req = route.request().postDataJSON()
        if (req?.op === 'list' && req.args?.path === 'runtime.ai/nested')
          return route.fulfill({ status: 403, json: { error: 'Local access only' } })
        return route.continue()
      })
      const meta = join(root, 'runtime.ai/studio.json')
      fs.writeFileSync(
        meta,
        JSON.stringify({
          ...JSON.parse(fs.readFileSync(meta, 'utf8')),
          entry: './nested/home.mdx',
        }),
      )
      await project.locator('[data-note="0"]').getByRole('button', { name: labels.Retry }).waitFor()
      await secondary.getByRole('button', { name: labels.Edit, exact: true }).waitFor()
      // An explicit file from the project tree must be independent of the broken entry.
      await project
        .getByRole('treeitem', { name: 'index-zh.mdx', exact: true })
        .locator('.tree-name')
        .click()
      await windowAt(2).getByRole('button', { name: labels.Edit, exact: true }).waitFor()
      await project.locator('.board-world[aria-busy="false"]').waitFor()
      await project.locator('[data-note="0"]').getByRole('button', { name: labels.Retry }).waitFor()
      await project.getByRole('button', { name: labels['Fit all'], exact: true }).click()
      await page.unroute('**/api')
      await project.locator('[data-note="0"]').getByRole('button', { name: labels.Retry }).click()
      await rendered(primary).getByRole('heading', { name: 'Default', exact: true }).waitFor()
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  } finally {
    app.server.closeAllConnections()
    app.server.close()
  }
})
