import test from 'node:test'
import { tmpdir } from 'node:os'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { environment } from '../../../../packages/services/environment.mjs'
import { serve } from '../../../../packages/server/index.mjs'
import { filesystem } from '../../../../packages/services/files.mjs'

function savedState(page, key, matches) {
  return page.waitForResponse((response) => {
    if (
      !response.ok() ||
      !response.url().endsWith('/api') ||
      response.request().method() !== 'POST'
    )
      return false
    const body = response.request().postDataJSON()
    return body.op === 'state' && body.args?.key === key && matches(body.args.value)
  })
}

test('Implicit archive parents obey project boundaries', (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), 'studio-archive-check-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const files = filesystem({ root, projectBoundaries: () => ['.cx'] })
  assert.throws(() => files.writeTarget('Plan.cx/docs/Nested.CX/index.json'), /Nested projects/)
  assert.doesNotThrow(() => files.writeTarget('Plan.cx/docs/Notes.mx/en.md'))
  assert.doesNotThrow(() => files.writeTarget('Plan.cx/docs/ordinary.cx'))
  assert.deepEqual(fs.readdirSync(root), [])
})

test('Canvas restores the viewport and MX writes only the selected language', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-mx-check-'))
  const before = process.env.HOME
  process.env.HOME = temp
  let browser, app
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
  fs.cpSync('examples/multilingual.cx', join(root, 'Example.cx'), { recursive: true })
  fs.mkdirSync(join(root, 'Test.mx'))
  fs.writeFileSync(join(root, 'Test.mx/en.md'), '# Original')
  const opts = { base: process.cwd(), root, home: join(root, '.studio') }
  app = await serve(opts, environment(opts), 0, true)
  browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )

  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  await page.goto(app.url + '/#explorer')
  const ws = page
    .frameLocator('[data-plugin=layout]')
    .frameLocator('[data-plugin=explorer][data-surface=page]')
  const doc = ws.frameLocator('iframe[data-plugin=canvas][data-surface=page]:visible')
  const open = (name) =>
    ws.getByRole('treeitem', { name, exact: true }).locator('.tree-name').click()
  await open('Example.cx')
  const world = doc.locator('.board-world')
  await doc.getByRole('button', { name: 'Maximize window' }).first().waitFor()
  const initial = await world.evaluate((el) => [
    el.style.backgroundPosition,
    el.style.backgroundSize,
  ])
  await doc.getByRole('button', { name: 'Zoom in', exact: true }).click()
  const area = await world.boundingBox()
  await page.mouse.move(area.x + 7, area.y + 7)
  // A zoom or intermediate pan can be saved before the last pointer move.
  // Wait for the full drag to reach storage before reloading the page.
  const [x, y] = await world.evaluate((el) =>
    el.style.backgroundPosition.split(' ').map(parseFloat),
  )
  const dx = 54
  const dy = 31
  const persisted = savedState(page, 'canvasViews', (values) => {
    const view = values?.['Example.cx']
    return view && Math.abs(view.x - x - dx) < 0.01 && Math.abs(view.y - y - dy) < 0.01
  })
  await page.mouse.down()
  await page.mouse.move(area.x + 7 + dx, area.y + 7 + dy, { steps: 4 })
  await page.mouse.up()
  const viewport = () =>
    world.evaluate((el) => [el.style.backgroundPosition, el.style.backgroundSize])
  await persisted
  const pos = await viewport()
  await page.reload()
  await world.waitFor({ timeout: 15000 })
  await doc.getByRole('button', { name: 'Maximize window' }).first().waitFor()
  assert.notEqual(initial[0], pos[0])
  assert.notEqual(initial[1], pos[1])
  assert.deepEqual(await viewport(), pos)
  await open('Test.mx')
  await world.waitFor({ state: 'hidden' })
  // The previous CX tab also has an MX toolbar. Verify the active document first.
  const mx = ws.frameLocator('iframe[data-plugin=multilingual][data-surface=page]:visible')
  const reader = mx.frameLocator('iframe[data-plugin=files][data-surface=page]:visible')
  await reader.getByRole('heading', { name: 'Original', exact: true }).waitFor()
  assert.equal(await mx.locator('.board-world').count(), 0)
  const menu = reader.getByRole('combobox', { name: 'Language' })
  await menu.click()
  await reader.getByRole('option', { name: 'Add language version' }).click()
  await mx.getByPlaceholder('zh-CN.md').fill('ja.md')
  await mx.getByRole('button', { name: 'Create', exact: true }).click()
  await menu.filter({ hasText: /· ja$/ }).waitFor()
  await reader.getByRole('heading', { name: 'ja', exact: true }).waitFor()
  assert.equal(fs.readFileSync(join(root, 'Test.mx/en.md'), 'utf8'), '# Original')
  assert.equal(fs.readFileSync(join(root, 'Test.mx/ja.md'), 'utf8'), '# ja\n')
  assert.deepEqual(fs.readdirSync(join(root, 'Test.mx')).sort(), ['en.md', 'ja.md'])
})

test('Creating MX follows the interface language and a local language override survives reload', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-localized-mx-'))
  const before = process.env.HOME
  process.env.HOME = temp
  let browser, app
  t.after(async () => {
    await browser?.close()
    app?.server.closeAllConnections()
    app?.server.close()
    if (before === undefined) delete process.env.HOME
    else process.env.HOME = before
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const { saveLanguage } = await import('../../../../packages/services/language.mjs')
  const labels = JSON.parse(fs.readFileSync('languages/zh-CN/package.json', 'utf8')).studio
    .contributes.slots[0].messages
  saveLanguage('zh-CN')
  const root = join(temp, 'work')
  fs.mkdirSync(root)
  const opts = { base: process.cwd(), root, home: join(root, '.studio') }
  app = await serve(opts, environment(opts), 0, true)
  browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )

  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  await page.goto(app.url + '/#explorer')
  const ws = page
    .frameLocator('[data-plugin=layout]')
    .frameLocator('[data-plugin=explorer][data-surface=page]')
  await ws.locator('.tree-wrap').click({ button: 'right', position: { x: 4, y: 4 } })
  await ws.getByText(labels['New file'], { exact: true }).click()
  const dialog = ws.getByRole('dialog')
  await dialog.getByRole('combobox').click()
  await ws.getByRole('option', { name: new RegExp(labels['Multilingual document']) }).click()
  await dialog.getByRole('textbox', { name: labels.Name, exact: true }).fill('Notes')
  await dialog.getByRole('button', { name: labels.Create, exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  const files = fs.readdirSync(join(root, 'Notes.mx'))

  assert.deepEqual(files, ['zh-CN.md'])
  const doc = ws
    .frameLocator('iframe[data-plugin=multilingual][data-surface=page]:visible')
    .frameLocator('iframe[data-plugin=files][data-surface=page]:visible')

  const menu = doc.getByRole('combobox')
  await menu.filter({ hasText: /· zh-CN$/ }).waitFor()
  fs.writeFileSync(join(root, 'Notes.mx', 'en.md'), '# English')
  await menu.click()
  const persisted = savedState(
    page,
    'multilingual.languages',
    (values) => values?.['Notes.mx'] === 'en.md',
  )
  await doc.getByRole('option', { name: /· en$/ }).click()
  await menu.filter({ hasText: /· en$/ }).waitFor()
  await persisted
  await page.reload()
  await menu.filter({ hasText: /· en$/ }).waitFor()
  await menu.click()
  await doc.getByRole('option', { name: labels['Use interface language'] }).click()
  await menu.filter({ hasText: /· zh-CN$/ }).waitFor()
  assert.deepEqual(fs.readdirSync(join(root, 'Notes.mx')).sort(), ['en.md', 'zh-CN.md'])
})
