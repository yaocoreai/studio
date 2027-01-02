import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { environment, base } from '../../../../packages/services/environment.mjs'
import { serve } from '../../../../packages/server/index.mjs'
test('CX delegates privacy to MX and keeps its structural entry available', async (t) => {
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
  const { saveLanguage } = await import('../../../../packages/services/language.mjs')
  saveLanguage('en')
  const root = join(temp, 'work')
  fs.mkdirSync(root)
  const dir = join(root, 'Board.cx', 'Guide.mx')
  fs.mkdirSync(dir, { recursive: true })
  const {newIndex} = await import('../../../../plugins/canvas/src/model.ts')
  const structure = JSON.stringify(newIndex('Board.cx'))
  fs.writeFileSync(join(root,'Board.cx/index.json'),structure)
  const path = join(dir, 'en.md')
  const text = 'Contact fixture-private@example.com'
  fs.writeFileSync(path, text)
  const manual = join(root, 'Manual.mx')
  fs.mkdirSync(manual)
  fs.writeFileSync(join(manual, 'en.md'), '# English')
  fs.writeFileSync(join(manual, 'ja.md'), '# Japanese')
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
  await panel.locator('[type=submit]').first().hover()
  await panel.locator('[type=submit]').first().click()
  await button(panel, 'Lock').waitFor()
  await page.goto(app.url + '/#explorer')
  await page.reload()
  const ws = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]')
  const overlay = layout.frameLocator('[data-plugin="privacy"][data-surface="overlay"]')
  async function waitForDismissal() {
    await overlay.getByRole('dialog').waitFor({ state: 'hidden' })
    // The parent releases pointer capture after the iframe posts its close message.
    await layout.locator('[data-plugin="privacy"][data-surface="overlay"]').waitFor({state:'hidden'})
  }
  async function menu() {
    await ws.locator('[data-tree-path="Board.cx"].tree-name').click({ button: 'right' })
    await ws.getByText('Privacy', { exact: true }).click()
    await overlay.getByText('Guide.mx/en.md', { exact: true }).waitFor()
    return overlay.getByText('Guide.mx/en.md', { exact: true }).locator('..')
  }
  const row = await menu()
  assert.equal(await button(overlay, 'Encrypt file').count(), 1)
  await button(row, 'Encrypt file').click()
  await button(overlay, 'Confirm file encryption').click()
  await waitForDismissal()
  assert(!fs.readFileSync(path).includes(text))
  await button(await menu(), 'Decrypt file').click()
  await button(overlay, 'Confirm file decryption').click()
  await waitForDismissal()
  assert.equal(fs.readFileSync(path, 'utf8'), text)
  await button(await menu(), 'Redact fields').click()
  await button(overlay, 'Redact and save').click()
  await waitForDismissal()
  assert.match(fs.readFileSync(path, 'utf8'), /^Contact ⟦privacy:Email:[a-f0-9]{32}⟧$/)
  const manualTree = ws.locator('[data-tree-path="Manual.mx"].tree-name')
  await manualTree.press('Enter')
  await ws.getByRole('tab',{name:/Manual\.mx/}).waitFor()
  const doc = ws.frameLocator('iframe[data-plugin=multilingual][data-surface=page]:visible')
  assert.equal(fs.readFileSync(join(root,'Board.cx/index.json'),'utf8'),structure)
  const version = doc.frameLocator('iframe[data-plugin=files][data-surface=page]:visible')
    .getByRole('combobox',{name:'Language'})
  await version.filter({hasText:/· en$/}).waitFor()
  async function change(name, operation, confirm) {
    await manualTree.click({ button: 'right' })
    await ws.getByText('Privacy', { exact: true }).click()
    await button(overlay.getByText(name, { exact: true }).locator('..'), operation).click()
    await button(overlay, confirm).click()
    await waitForDismissal()
  }
  await change('en.md', 'Encrypt file', 'Confirm file encryption')
  await version.filter({hasText:/· ja$/}).waitFor()
  await change('ja.md', 'Encrypt file', 'Confirm file encryption')
  await doc.getByText('Encrypted', { exact: true }).waitFor()
  await change('en.md', 'Decrypt file', 'Confirm file decryption')
  await version.filter({hasText:/· en$/}).waitFor()
  assert.equal(fs.readFileSync(join(manual, 'en.md'), 'utf8'), '# English')
  assert.deepEqual(errors, [])
})
