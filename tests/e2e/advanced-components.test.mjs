import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { environment, base } from '../../packages/services/environment.mjs'
import { serve } from '../../packages/server/index.mjs'

test('Component MDX details render working table, form and data examples', async (t) => {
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
  const article = layout.locator('.component-doc')
  const open = async (api) => {
    await search.fill(api)
    await button('Details · ' + api).click()
    await article.getByRole('heading', { name: 'API', exact: true }).waitFor()
    assert.match(await article.locator('pre').first().innerText(), /from ["']@studio\/ui["']/)
  }
  const back = async (api) => {
    await layout.locator('.gallery-back').click()
    await button('Details · ' + api)
      .and(layout.locator(':focus'))
      .waitFor()
  }
  try {
    await open('AppTable')
    const table = article.locator('table').first()
    assert.equal(await table.evaluate((el) => getComputedStyle(el).fontSize), '14px')
    await table.getByText('Atlas', { exact: true }).click()
    await table.getByText('Atlas · a').waitFor()
    const sort = table.getByRole('button', { name: 'Count' })
    for (const first of ['Birch', 'Cedar', 'Atlas']) {
      await sort.click()
      await table.locator('tbody tr').first().getByText(first, { exact: true }).waitFor()
    }
    await article.getByText('Atlas Mini', { exact: true }).waitFor()
    await back('AppTable')
    await open('AppForm')
    const form = article.locator('form').first()
    const checkForm = async (columns, font, height) => {
      const actual = await form.evaluate((el) => {
        const css = (selector) => getComputedStyle(el.querySelector(selector))
        const controls = ['input', '[role=combobox]', '[type=submit]']
        return {
          columns: css('.studio-fields-grid').gridTemplateColumns.split(' ').length,
          fonts: ['label', ...controls].map((selector) => css(selector).fontSize),
          heights: controls.map((selector) => css(selector).height),
          overflow: el.scrollWidth > el.clientWidth + 1,
        }
      })
      assert.deepEqual(actual, {
        columns,
        fonts: Array(4).fill(font),
        heights: Array(3).fill(height),
        overflow: false,
      })
      const grouped = article.locator('form').nth(1)
      const small = await grouped.evaluate((el) => ({
        span: getComputedStyle(el.querySelector('.studio-field')).gridColumnStart,
        height: getComputedStyle(el.querySelector('[type=submit]')).height,
      }))
      assert.deepEqual(small, { span: `span ${columns}`, height: height === '32px' ? '28px' : '24px' })
    }
    await checkForm(2, '14px', '32px')
    await button('Narrow viewport').click()
    await checkForm(1, '14px', '32px')
    await button('Density').click()
    await layout.locator('html[data-density=compact]').waitFor()
    await checkForm(1, '13px', '28px')
    await button('Restore width').click()
    await checkForm(2, '13px', '28px')
    await button('Density').click()
    await layout.locator('html[data-density=compact]').waitFor({ state: 'detached' })
    await form.getByRole('button', { name: 'Save' }).click()
    await form.getByText('Name is required').waitFor()
    await form.getByRole('textbox').fill('Ada')
    await form.getByRole('button', { name: 'Save' }).click()
    await article.locator('output').filter({ hasText: 'Ada' }).waitFor()
    const grouped = article.locator('form').nth(1)
    await grouped.getByRole('tab', { name: 'Members' }).click()
    await grouped.getByRole('tab', { name: 'Members', selected: true }).waitFor()
    await grouped.getByRole('button', { name: 'Add', exact: true }).click()
    const sheet = layout.locator('.studio-sheet')
    await sheet.getByRole('textbox').fill('Alex')
    assert.equal(
      await sheet
        .locator('.studio-fields-grid')
        .first()
        .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length),
      1,
    )
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'hidden' })
    await back('AppForm')
    await open('AppDataView')
    const view = article.locator('[data-demo]').first()
    await view.getByRole('button', { name: 'Next page' }).click()
    await view.getByText('Cedar', { exact: true }).waitFor()
    await view.getByRole('textbox').fill('Atlas')
    await view.getByRole('button', { name: 'Search' }).click()
    await view.getByText('Atlas', { exact: true }).waitFor()
    assert.equal(await view.getByText('Birch', { exact: true }).count(), 0)
    await page.setViewportSize({ width: 390, height: 740 })
    assert(await article.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await page.setViewportSize({ width: 1200, height: 800 })
    await back('AppDataView')
    await search.fill('SchemaForm')
    await button('Details · SchemaForm').click()
    await article.getByRole('heading', { name: 'API', exact: true }).waitFor()
    await back('SchemaForm')
    assert.deepEqual(errors, [])
  } catch (e) {
    console.log(errors, (await layout.locator('body').innerText()).slice(0, 1200))
    throw e
  }
})
