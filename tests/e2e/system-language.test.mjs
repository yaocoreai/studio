import labels from '../../languages/zh-CN/messages.json' with { type: 'json' }
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { environment, base, defaults } from '../../packages/services/environment.mjs'
import { serve } from '../../packages/server/index.mjs'
import { hash } from '../../packages/services/files.mjs'

test('Language selection returns to the host language on narrow screens', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'locale-ui-'))
  const before = process.env.HOME
  const previousLocale = process.env.LC_ALL
  process.env.LC_ALL = 'zh_CN.UTF-8'
  process.env.HOME = temp
  let app, browser
  t.after(async () => {
    if (previousLocale === undefined) delete process.env.LC_ALL
    else process.env.LC_ALL = previousLocale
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

  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 390, height: 780 } })
  page.setDefaultTimeout(10000)
  await page.goto(app.url)
  const layout = page.frameLocator('[data-plugin="layout"]')
  const open = () => layout.getByRole('button', { name: labels.Settings, exact: true }).click()
  const field = (name) => layout.getByRole('combobox', { name, exact: true })
  const prompt = layout.getByRole('region', { name: labels['Workbench guide'] })
  await prompt.getByText(labels.Preview).click()
  const preview = layout.getByRole('alertdialog').locator('pre')
  if (process.env.STUDIO_SETTINGS_SCREENSHOTS) await page.screenshot({path:join(process.env.STUDIO_SETTINGS_SCREENSHOTS,'preview.png')})
  assert.match(await preview.locator('code').innerText(), /studio extension resolve/)
  assert(await preview.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  await layout.getByRole('alertdialog').getByText(labels.Cancel).click()
  await prompt.getByText(labels['No thanks']).click()
  await prompt.waitFor({state:'hidden'})
  assert(!fs.existsSync(join(root,'AGENTS.md')))
  await open()
  assert.equal(await field(labels.Language).innerText(), labels['Follow system'])
  await field(labels.Language).click()
  await layout.getByRole('option', { name: 'English', exact: true }).click()
  await field('Language').click()
  await layout.getByRole('option', { name: 'Follow system', exact: true }).click()
  await field(labels.Language).waitFor()
  await page.reload()
  await open()
  assert.equal(await field(labels.Language).innerText(), labels['Follow system'])
  await layout.getByRole('button', { name: labels['About us'], exact: true }).click()
  await layout.locator('a[data-slot=button][target=_blank]').first().waitFor()
  const menu = layout.locator('.settings-menu button[aria-description]')
  assert.equal(await menu.count(), defaults.length)
  await layout.getByRole('button', { name: labels.Workbench, exact: true }).click()
  await layout.getByRole('heading', { name: labels.Workbench, exact: true }).waitFor()
  assert.equal(await prompt.count(), 0)
  const capture = async name => {
    if (process.env.STUDIO_SETTINGS_SCREENSHOTS)
      await page.screenshot({path:join(process.env.STUDIO_SETTINGS_SCREENSHOTS,name+'.png')})
  }
  await layout.locator('.workbench-settings .preference-group').nth(2).waitFor()
  await capture('workbench')
  await layout.getByText(labels['Current instructions'],{exact:true}).click()
  await capture('workbench-expanded')
  await page.setViewportSize({width:1200,height:780})
  await capture('workbench-wide')
  for (const width of [1200, 390]) {
    await page.setViewportSize({width,height:780})
    for (let index = 0; index < 6; index++) {
      await menu.nth(index).click()
      await layout.locator('.settings-menu button[aria-description][aria-pressed="true"]')
        .and(menu.nth(index)).waitFor()
      const id = await layout.locator('.extension-settings [data-developer]').getAttribute('data-developer')
      const content = layout.locator('.extension-preferences')
      await content.waitFor()
      // Layout renders locally. Other plugins mount their own isolated settings frame.
      const view = id === 'layout' ? content :
        content.frameLocator('iframe[data-surface=settings][data-plugin="' + id + '"]')
      const group = view.locator('.preference-group').first()
      await group.waitFor()
      await group.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      await capture(id + width)
      const footer = layout.locator('[data-developer="'+id+'"]')
      await footer.scrollIntoViewIfNeeded()
      if (width === 390 && index === 0) {
        await footer.getByRole('button',{name: labels['Developer interfaces']}).click()
        const topic = footer.locator('[data-slot=collapsible-content] button[data-slot=collapsible-trigger]').first()
        await topic.click()
        assert.equal(await topic.getAttribute('aria-expanded'), 'true')
        await footer.getByRole('button',{name: labels['Developer interfaces']}).click()
      }
      assert(await footer.evaluate(el => el.getBoundingClientRect().bottom <= el.closest('section').getBoundingClientRect().bottom + 1), id)
      assert(await group.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),id)
      assert(await layout.locator('.extension-settings').evaluate(el => el.scrollWidth <= el.clientWidth + 1),id)
      assert(await layout.locator('.extension-summary').evaluate(el =>
        el.nextElementSibling.getBoundingClientRect().top - el.getBoundingClientRect().bottom >= 12
      ),id)
    }
  }
  await layout.getByRole('button', { name: labels.Workbench, exact: true }).click()
  const start = layout.getByRole('combobox', { name: labels['Start page'], exact: true })
  assert.equal(await start.count(), 0)
  await menu.filter({ hasText: labels.Layout }).click()
  assert.equal(await start.innerText(), labels.Welcome)
  await menu.filter({ hasText: labels.Documents }).click()
  const developer = layout.locator('[data-developer="document"] .preference-group')
  const triggers = developer.locator('button[data-slot=collapsible-trigger]:visible')
  assert.deepEqual(await triggers.allTextContents(), [labels['Developer interfaces'], labels['AI guide']])
  await developer.getByRole('button', { name: labels['AI guide'], exact: true }).click()
  const guide = layout.locator('[data-slot=collapsible-content][data-state=open] pre code').filter({ hasText: 'name: document' })
  await guide.waitFor()
  assert.match(await guide.innerText(), /index.mdx/)
  assert(await guide.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  const file = join(root, 'AGENTS.md')
  assert(!fs.existsSync(file))
  await layout.getByRole('button', { name: labels.Workbench, exact: true }).click()
  const toggle = name => layout.getByRole('switch', {name, exact:true})
  const apply = async name => {
    await toggle(name).click()
    const dialog = layout.getByRole('alertdialog')
    await dialog.getByText(labels.Apply, {exact:true}).click()
    await dialog.waitFor({state:'hidden'})
  }
  const main = labels['Workbench guide']
  await apply(main)
  assert.match(fs.readFileSync(file,'utf8'), /studio extension resolve/)
  assert(!fs.readFileSync(file,'utf8').includes('document'))
  await apply(labels.Documents)
  await apply(main)
  const actual = fs.readFileSync(file,'utf8').trim()
  assert.match(actual,/studio extension skill document/)
  assert(!actual.includes('studio extension resolve'))
  await layout.getByText(labels['Current instructions'],{exact:true}).click()
  await layout.locator('pre').filter({hasText:actual}).waitFor()
  await toggle(labels.Documents).locator('xpath=ancestor::div[@class="guide-entry"]')
    .getByRole('button', { name: labels['AI guide'], exact: true }).click()
  await layout.getByText('studio extension skill document/references/views.md',{exact:true}).click()
  await layout.locator('.guide-entry pre code').waitFor()
  await apply(labels.Documents)
  assert.equal(fs.readFileSync(file,'utf8').trim(),'')
  await page.reload()
  await layout.getByRole('button', { name: labels.Settings, exact: true }).waitFor()
  assert.equal(await prompt.count(),0)
})
