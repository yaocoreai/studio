import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { environment, base } from '../../../../packages/services/environment.mjs'
import { serve } from '../../../../packages/server/index.mjs'
test('CX dashboard edits, follows disk updates and focuses the requested task', async (t) => {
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
  const dir = join(root, 'Board.cx')
  fs.mkdirSync(dir)
  const { newIndex } = await import('../../../../plugins/canvas/src/model.ts')
  const index = newIndex('Board.cx')
  const path = join(dir, 'index.json')
  const write = () => fs.writeFileSync(path, JSON.stringify(index))
  const card = { id: 'a', title: 'Draft', files: [], notes: 'Keep', column: 'todo' }
  index.board.cards.push(card)
  write()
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
  const dashboard = layout.frameLocator('[data-plugin="dashboard"][data-surface="page"]')
  const tasks = dashboard.frameLocator('[data-widget="canvas.tasks"] iframe')
  const status = tasks.getByRole('combobox').first()
  await tasks.getByText('Board.cx', { exact: true }).waitFor()
  assert.equal(await dashboard.locator('[data-widget="projects"]').count(), 0)
  await status.click()
  await tasks.getByRole('option', { name: 'In progress' }).click()
  await tasks.getByText('In progress', { exact: true }).waitFor()
  const read = () => JSON.parse(fs.readFileSync(path, 'utf8'))
  assert.deepEqual(read().board.cards, [{ ...card, column: 'in-progress' }])
  card.column = 'in-progress'
  card.title = 'External edit'
  index.board.cards.push({ ...card, id: 'b', title: 'Second', notes: 'Target' })
  write()
  await tasks.getByText('External edit').waitFor()
  await status.click()
  await tasks.getByRole('option', { name: 'Done', exact: true }).click()
  await tasks.getByText('External edit').waitFor({ state: 'hidden' })
  await tasks.getByText('Second', { exact: true }).click()
  const doc = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]').frameLocator('[data-plugin="canvas"][data-surface="page"]')
  await doc.locator('.task:focus').getByText('Target').waitFor()
  assert.equal(read().board.cards[0].column, 'done')
  const welcome = layout.getByRole('tab', { name: 'Welcome' })
  await welcome.click()
  await tasks.getByText('Board.cx', { exact: true }).click()
  await doc.locator('.board-world[aria-busy="false"]').waitFor()
  await welcome.click()
  await tasks.getByText('Second', { exact: true }).click()
  await doc.locator('.task:focus').getByText('Target').waitFor()
  assert.equal(await doc.locator('.task:focus').getAttribute('aria-current'), 'location')
  env.toggle('plugin', 'canvas', false)
  await page.goto(app.url + '/#dashboard')
  await page.reload()
  await dashboard.locator('[data-widget="recent"]').waitFor({ state: 'attached' })
  assert.equal(await dashboard.locator('[data-widget="canvas.tasks"]').count(), 0)
  assert.deepEqual(errors, [])
})
