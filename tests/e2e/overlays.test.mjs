import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { environment, base } from '../../packages/services/environment.mjs'
import { serve } from '../../packages/server/index.mjs'

test('Public overlays support keyboard dismissal, focus return and shared notifications', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-overlays-'))
  const original = process.env.HOME
  process.env.HOME = temp
  let browser, app
  t.after(async () => {
    await browser?.close()
    app?.server.closeAllConnections()
    app?.server.close()
    if (original === undefined) delete process.env.HOME
    else process.env.HOME = original
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const root = join(temp, 'folder')
  fs.mkdirSync(root)
  const opts = { base, root, home: join(temp, '.studio') }
  const env = environment(opts)
  fs.mkdirSync(opts.home, { recursive: true })
  fs.writeFileSync(join(opts.home, 'config.json'), JSON.stringify({ showComponents: true }))
  app = await serve(opts, env, 0, true)
  browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(app.url + '/#explorer')
  const layout = page.frameLocator('[data-plugin="layout"]')
  const explorer = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]')
  await explorer.getByRole('button', { name: 'Switch folder' }).click()
  const folders = explorer.getByRole('dialog', { name: 'Folders' })
  await folders.waitFor()
  await page.keyboard.press('Escape')
  await folders.waitFor({ state: 'hidden' })
  await layout.getByRole('tab', { name: 'Components' }).click()
  const search = layout.getByRole('searchbox', { name: 'Find components' })
  const button = (name) => layout.getByRole('button', { name, exact: true })
  await search.fill('Side sheet')
  const trigger = button('Side sheet')
  await trigger.click()
  const sheet = layout.getByRole('dialog', { name: 'Side sheet' })
  await sheet.getByRole('textbox').waitFor()
  assert(await sheet.evaluate((el) => Math.abs(el.getBoundingClientRect().right - innerWidth) < 1))
  await page.setViewportSize({ width: 360, height: 680 })
  assert(
    await sheet.evaluate(
      (el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().left >= 0,
    ),
  )
  await page.keyboard.press('Escape')
  await sheet.waitFor({ state: 'hidden' })
  await trigger.and(layout.locator(':focus')).waitFor()
  await page.setViewportSize({ width: 1200, height: 800 })
  await search.fill('PopoverPanel')
  await button('Popover').click()
  const panel = layout.getByRole('dialog', { name: 'Details' })
  await panel.waitFor()
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  await button('StatusOverlay').click()
  await layout.getByRole('status').filter({ hasText: 'Details' }).waitFor()
  await button('StatusOverlay').click()
  await search.fill('NoticeHost')
  await button('Success toast').click()
  await layout.locator('.toast[data-tone=success]').filter({ hasText: 'Changes saved' }).waitFor()
  await button('Dismiss notification').click()
  await search.fill('ui/drawer')
  await button('Drawer').click()
  const drawer = layout.getByRole('dialog', { name: 'Export settings' })
  await drawer.getByRole('button', { name: 'Done' }).click()
  await drawer.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
})
