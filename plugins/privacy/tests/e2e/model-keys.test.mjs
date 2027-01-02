import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { environment, base } from '../../../../packages/services/environment.mjs'
import { serve } from '../../../../packages/server/index.mjs'
import { hash } from '../../../../packages/services/files.mjs'

test('Privacy model key settings and sample requests on narrow screens', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'privacy-ui-'))
  const before = process.env.HOME
  process.env.HOME = temp
  let app, browser
  t.after(async () => {
    await browser?.close()
    app?.server.closeAllConnections()
    app?.server.close()
    if (before === undefined) delete process.env.HOME
    else process.env.HOME = before
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const root = join(temp, 'work')
  fs.mkdirSync(root)
  const opts = { base, root, home: join(temp, '.studio') }
  const env = environment(opts)
  app = await serve(opts, env, 0, true)
  browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  const context = await browser.newContext()
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(app.url + '/#dashboard')
  const layout = page.frameLocator('[data-plugin="layout"]')
  const button = (scope, name) => scope.getByRole('button', { name, exact: true })
  await button(layout, 'Settings').click()
  await layout.getByText('Privacy', { exact: true }).last().click()
  const panel = layout.frameLocator('[data-plugin="privacy"][data-surface="settings"]')
  await panel.locator('[name=password]').fill('fictional-only')
  await panel.locator('[name=repeat]').fill('fictional-only')
  await panel.locator('[type=submit]').first().press('Enter')
  await button(panel, 'Lock').waitFor()
  const sent = []
  const original = globalThis.fetch
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (!String(url).startsWith('https://fixture.invalid/')) return original(url, init)
    sent.push({ auth: new Headers(init.headers).get('authorization'), ...JSON.parse(init.body) })
    return Response.json({ message: { content: 'OK' } })
  })
  await page.setViewportSize({ width: 390, height: 680 })
  await button(panel, 'AI redaction').press('Enter')
  const field = (name) => panel.getByLabel(name, { exact: true })
  async function enter(input, value) {
    await input.focus()
    await input.fill(value)
    assert.equal(await input.inputValue(), value)
  }
  await enter(field('Redaction model'), 'demo')
  await enter(field('Model URL'), 'https://fixture.invalid')
  const key = field('Text and document API key')
  assert.equal(await key.getAttribute('type'), 'password')
  await enter(key, 'fixture-key')
  const testButtons = button(panel, 'Test connection')
  const success = panel.getByText('Model responded', { exact: true })
  assert(await testButtons.first().evaluate(el => {
    const style = getComputedStyle(el)
    return parseFloat(style.borderTopWidth) > 0 && style.borderTopColor !== 'rgba(0, 0, 0, 0)'
  }))
  await testButtons.first().press('Enter')
  await success.waitFor()
  assert.equal(sent[0].auth, 'Bearer fixture-key')
  await button(panel, 'Document and vision models').press('Enter')
  await enter(field('Document model'), 'doc')
  await testButtons.nth(1).press('Enter')
  await success.waitFor()
  assert.equal(sent[1].model, 'doc')
  assert.equal(sent[1].auth, sent[0].auth)
  await enter(field('Vision model URL (Ollama)'), 'https://fixture.invalid')
  await enter(field('Vision model'), 'camera')
  await enter(field('Vision API key'), 'fixture-camera')
  await testButtons.last().press('Enter')
  await success.waitFor()
  assert.equal(sent[2].auth, 'Bearer fixture-camera')
  assert.equal(sent[2].messages[0].images.length, 1)
  await button(panel, 'Save model settings').press('Enter')
  await panel
    .getByText('Remove saved API key', { exact: true })
    .first()
    .waitFor({ state: 'attached' })
  assert.equal(await key.inputValue(), '')
  assert(
    await key.evaluate(
      (el) =>
        el.ownerDocument.documentElement.scrollWidth <=
        el.ownerDocument.documentElement.clientWidth + 1,
    ),
  )
  await testButtons.first().press('Enter')
  await success.waitFor()
  assert.equal(sent[3].auth, sent[0].auth)
  await panel.getByRole('checkbox', { name: 'Remove saved API key' }).first().press('Space')
  await button(panel, 'Save model settings').press('Enter')
  await panel
    .locator('input[aria-label="Text and document API key"][placeholder="Optional"]')
    .waitFor({ state: 'attached' })
  assert.equal(await key.inputValue(), '')
  assert.deepEqual(errors, [])
})
