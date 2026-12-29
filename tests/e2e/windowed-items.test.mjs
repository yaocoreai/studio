import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { isolateStorage } from '../fixtures/storage-env.mjs'

test('Large tree and gallery retain keyboard access across unmounted rows', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-windowed-'))
  const previous = process.env.HOME
  process.env.HOME = temp
  isolateStorage(t)
  let app, browser
  t.after(async () => {
    await browser?.close()
    app?.server.closeAllConnections()
    app?.server.close()
    if (previous === undefined) delete process.env.HOME
    else process.env.HOME = previous
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const { environment } = await import('../../packages/services/environment.mjs')
  const { serve } = await import('../../packages/server/index.mjs')
  const { saveLanguage } = await import('../../packages/services/language.mjs')
  saveLanguage('en')
  const root = join(temp, 'work')
  const dir = join(root, 'many')
  fs.mkdirSync(dir, { recursive: true })
  for (let i = 0; i < 500; i++) fs.writeFileSync(join(dir, 'file' + i + '.md'), '# Note ' + i)
  const opts = { base: process.cwd(), root, home: join(temp, '.studio') }
  app = await serve(opts, environment(opts), 0, true)
  browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  const page = await browser.newPage({ viewport: { width: 1280, height: 780 } })
  page.setDefaultTimeout(10000)
  await page.goto(app.url + '/#explorer')
  const ws = page
    .frameLocator('[data-plugin=layout]')
    .frameLocator('[data-plugin=explorer][data-surface=page]')
  const tree = ws.getByRole('tree')
  const shelf = ws.locator('.shelf:visible')
  const row = (box, i) => box.locator('[data-tree-path="many/file' + i + '.md"]')
  const folder = tree.locator('[data-tree-path="many"]')
  await folder.click()
  await row(shelf, 0).waitFor()
  await row(tree, 0).waitFor()
  assert.ok((await tree.getByRole('treeitem').count()) < 100)
  assert.ok((await shelf.locator('.resource').count()) < 120)
  await row(tree, 0).press('End')
  await tree.locator('[data-tree-path="many/file499.md"]:focus').waitFor()
  assert.equal(await tree.locator('.tree-row:focus-within').getAttribute('aria-posinset'), '500')
  await page.keyboard.press('ArrowUp')
  await tree.locator('[data-tree-path="many/file498.md"]:focus').waitFor()
  await page.keyboard.press('Home')
  await tree.locator('[data-tree-path="many"]:focus').waitFor()
  await page.keyboard.press('ArrowRight')
  await tree.locator('[data-tree-path="many/file0.md"]:focus').waitFor()
  await shelf.getByRole('tab', { name: 'List view' }).click()
  await shelf.locator('.line-items').waitFor()
  await shelf.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await row(shelf, 499).waitFor()
  await shelf.evaluate((el) => (el.scrollTop = 0))
  await shelf.getByRole('tab', { name: 'Grid view' }).click()
  await ws.getByRole('button', { name: 'Collapse sidebar' }).click()
  await page.setViewportSize({ width: 600, height: 740 })
  await shelf.locator('.grid-items').waitFor()
  await shelf.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await row(shelf, 499).waitFor()
  assert.ok(
    await row(shelf, 499).evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight + 1),
  )
  await row(shelf, 499).click()
  await ws
    .frameLocator('iframe[data-plugin=files]:visible')
    .getByRole('heading', { name: 'Note 499' })
    .waitFor()
})
