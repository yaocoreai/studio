import { languagePack } from '../fixtures/language-pack.mjs'
const labels = languagePack('zh-CN').messages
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
  const opts = { base, root, home: join(temp, '.studio'), reviewProject: t.mock.fn() }
  const env = environment(opts)
  app = await serve(opts, env, 0, true)
  browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )

  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 390, height: 780 } })
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => {
      if (window.denyCopy) throw Error('Denied')
      window.copiedPath = text
    } } })
  })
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
  const dialog = layout.getByRole('alertdialog')
  const trust = dialog.getByRole('switch', { name: labels['Trust local plugin builds'] })
  await trust.waitFor()
  const color = locator => locator.evaluate(el => getComputedStyle(el).color)
  const titleColor = await color(dialog.getByText(labels['Trust local plugin builds'], { exact: true }))
  assert.equal(titleColor, await color(dialog.getByRole('heading')))
  assert.notEqual(titleColor, await color(dialog.locator('.preference-label small')))
  await trust.click()
  assert.equal(await trust.getAttribute('aria-checked'), 'true')
  await layout.getByRole('alertdialog').getByText(labels.Cancel).click()
  await prompt.getByText(labels['No thanks']).click()
  await prompt.waitFor({state:'hidden'})
  assert(!fs.existsSync(join(root,'AGENTS.md')))
  await open()
  assert.equal(await field(labels.Language).innerText(), labels['Follow system'])
  const menu = layout.locator('.settings-menu button[aria-description]')
  async function checkTitles(messages) {
    const titles = (await menu.allTextContents()).map(text => text.trim())
    for (const key of [
      'Git', 'Explorer', 'Proxy', 'Web preview', 'Local filesystem', 'Multilingual document',
    ]) assert(titles.includes(messages[key]), key + ' missing from ' + titles.join(', '))
  }
  const grouped = ['privacy-contract', 'resource-contract', 'service-contract', 'web-contract',
    'language-de', 'language-en', 'language-ja', 'language-ko', 'language-zh-cn', 'theme-zinc']
  const standalone = defaults.filter(id => !grouped.includes(id))
  const catalog = JSON.parse(fs.readFileSync(join(base, 'dist/catalog.json')))
  const header = layout.locator('.settings-page-header')
  const appearanceDescription = 'Customize the interface language, theme, icons, fonts and display options.'
  async function verifyDescription(messages) {
    const description = messages[appearanceDescription]
    assert(description)
    await header.getByText(description, { exact: true }).waitFor()
    assert(await header.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    const search = layout.getByPlaceholder(messages['Search settings'])
    const packDescription = messages[catalog['language-de'].description]
    await search.fill(packDescription)
    const pack = menu.filter({ hasText: 'Deutsch' })
    await pack.waitFor()
    await pack.hover()
    await layout.getByRole('tooltip').filter({ hasText: packDescription }).waitFor()
    await page.mouse.move(0, 0)
    await search.fill(description)
    await layout.locator('.settings-menu').getByText(messages.Appearance, { exact: true }).waitFor()
    await search.fill('')
  }
  await verifyDescription(labels)
  let current = labels
  for (const locale of ['ja', 'ko', 'de', 'en']) {
    const { title, messages } = languagePack(locale)
    await field(current.Language).click()
    await layout.getByRole('option', { name: title, exact: true }).click()
    await field(messages.Language).waitFor()
    assert.equal(await field(messages.Language).innerText(), title)
    await checkTitles(messages)
    await verifyDescription(messages)
    await layout.getByRole('button', { name: messages['Language packs'] + ' · 5' }).waitFor()
    await layout.getByRole('button', { name: messages['Theme packs'] + ' · 1' }).waitFor()
    current = messages
  }
  await field('Language').click()
  await layout.getByRole('option', { name: 'Follow system', exact: true }).click()
  await field(labels.Language).waitFor()
  await page.reload()
  await open()
  assert.equal(await field(labels.Language).innerText(), labels['Follow system'])
  const packs = layout.getByRole('button', { name: labels['Language packs'] + ' · 5' })
  const packHeading = layout.getByRole('heading', { name: labels['Appearance extensions'] })
  await packHeading.scrollIntoViewIfNeeded()
  assert(await packHeading.evaluate(el => {
    const section = el.closest('section')
    const prior = [...section.querySelectorAll('.preference-row')].filter(row =>
      row.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1)
    return el.getBoundingClientRect().top - prior.getBoundingClientRect().bottom >= 16
  }))
  if (process.env.STUDIO_SETTINGS_SCREENSHOTS)
    await page.screenshot({ path: join(process.env.STUDIO_SETTINGS_SCREENSHOTS, 'packs.png') })
  await packs.press('Enter')
  const chinese = layout.locator('.preference-row').filter({ hasText: 'language-zh-cn' })
  await chinese.getByText(labels['Current language'], { exact: false }).waitFor()
  assert(await chinese.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  const checkSeparators = async (row, count) => {
    const borders = await row.evaluate(el => Array.from(el.parentElement.children,
      child => parseFloat(getComputedStyle(child).borderBottomWidth) > 0))
    assert.deepEqual(borders, Array.from({ length: count }, (_, i) => i < count - 1))
  }
  await checkSeparators(chinese, 5)
  await layout.getByRole('button', { name: labels['Theme packs'] + ' · 1' }).click()
  await checkSeparators(layout.locator('.preference-row').filter({ hasText: 'theme-zinc' }), 1)
  await chinese.getByRole('button').click()
  await layout.getByText(labels['Disabling this pack may change the interface language or fall back to English.']).waitFor()
  await layout.locator('.extension-summary').getByText(labels[catalog['language-zh-cn'].description], { exact: true }).waitFor()
  const back = layout.getByRole('button', { name: labels.Back + ' · ' + labels.Appearance })
  const title = await layout.locator('.extension-summary h3').boundingBox()
  assert.equal(await back.getAttribute('data-variant'), 'outline')
  assert.equal(await back.getAttribute('data-size'), 'icon-sm')
  const arrow = await back.boundingBox()
  assert(arrow.x + arrow.width <= title.x && Math.abs(arrow.y + arrow.height / 2 - title.y - title.height / 2) < 2)
  if (process.env.STUDIO_SETTINGS_SCREENSHOTS)
    await page.screenshot({ path: join(process.env.STUDIO_SETTINGS_SCREENSHOTS, 'pack-details.png') })
  await back.click()
  await chinese.waitFor()
  const search = layout.getByPlaceholder(labels['Search settings'])
  await search.fill('theme-zinc')
  await menu.filter({ hasText: 'Zinc' }).click()
  assert.equal(await search.inputValue(), '')
  await layout.locator('.extension-summary h3').filter({ hasText: 'Zinc' }).waitFor()
  await layout.getByRole('button', { name: labels['About us'], exact: true }).click()
  await layout.locator('a[data-slot=button][target=_blank]').first().waitFor()
  assert.equal(await menu.count(), standalone.length)
  await checkTitles(labels)
  await layout.getByRole('button', { name: labels['Keyboard shortcuts'], exact: true }).click()
  const startTest = layout.getByRole('button', { name: labels['Start test'], exact: true })
  const stopTest = layout.getByRole('button', { name: labels['Stop test'], exact: true })
  const leader = layout.getByRole('button', { name: labels['Leader key'], exact: true })
  const prefix = await leader.innerText()
  const shortcutCard = layout.locator('.preference-card').first()
  assert.equal(await shortcutCard.locator('.preference-row').count(), 5)
  await shortcutCard.getByText(labels['{n}s'].replace('{n}', '2'), { exact: true }).waitFor()
  await leader.click()
  await page.keyboard.press('Escape')
  assert.equal(await leader.innerText(), prefix)
  await startTest.press('Enter')
  await stopTest.waitFor()
  await page.keyboard.press('Alt+K')
  assert.match(await stopTest.locator('kbd').innerText(), /K/)
  await page.keyboard.press('Alt+J')
  assert.match(await stopTest.locator('kbd').innerText(), /J/)
  assert(await shortcutCard.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  await page.keyboard.press('Escape')
  await startTest.click()
  await page.keyboard.press('Tab')
  await startTest.waitFor()
  await page.setViewportSize({width:1200,height:780})
  await startTest.click()
  await stopTest.click()
  await startTest.waitFor()
  assert.equal(await leader.innerText(), prefix)
  if (process.env.STUDIO_SETTINGS_SCREENSHOTS) {
    await shortcutCard.evaluate(el => el.closest('section').scrollTop = 0)
    await page.mouse.move(0, 0)
    await page.screenshot({path:join(process.env.STUDIO_SETTINGS_SCREENSHOTS,'shortcuts.png')})
  }
  await page.setViewportSize({width:390,height:780})
  await layout.getByRole('button', { name: labels.Workbench, exact: true }).click()
  await layout.getByRole('heading', { name: labels.Workbench, exact: true }).waitFor()
  assert.equal(await prompt.count(), 0)
  const capture = async name => {
    if (process.env.STUDIO_SETTINGS_SCREENSHOTS)
      await page.screenshot({path:join(process.env.STUDIO_SETTINGS_SCREENSHOTS,name+'.png')})
  }
  await layout.locator('.workbench-settings .preference-group').nth(2).waitFor()
  await capture('workbench')
  const paths = layout.locator('.workbench-settings code.truncate')
  await page.setViewportSize({ width: 1200, height: 780 })
  await capture('workbench-paths-wide')
  const methods = layout.locator('.workbench-settings .preference-group').nth(1).locator('button')
  await methods.nth(1).waitFor()
  const widths = await methods.evaluateAll(items => items.map(item => item.getBoundingClientRect().width))
  assert(widths.length >= 2 && new Set(widths).size === 1)
  await page.setViewportSize({ width: 390, height: 780 })
  for (const [index, path] of [root, opts.home].entries()) {
    const code = paths.nth(index)
    assert.equal(await code.textContent(), path)
    assert(await code.evaluate(el => {
      const style = getComputedStyle(el)
      return style.whiteSpace === 'nowrap' && style.textOverflow === 'ellipsis' &&
        el.scrollWidth > el.clientWidth && el.closest('.preference-row').scrollWidth <= el.closest('.preference-row').clientWidth + 1
    }))
    if (index) await code.focus()
    else await code.hover()
    await layout.getByRole('tooltip').filter({ hasText: path }).waitFor()
    await page.keyboard.press('Escape')
    const copy = layout.getByRole('button', { name: labels['Copy path'] + ' · ' +
      labels[index ? 'Studio environment' : 'Current folder'], exact: true })
    await copy.click()
    assert.equal(await code.evaluate(() => window.copiedPath), path)
  }
  await paths.first().evaluate(() => { window.denyCopy = true })
  await layout.getByRole('button', { name: labels['Copy path'] + ' · ' + labels['Current folder'] }).click()
  await layout.getByText(labels['Copy failed. Check clipboard permissions.'], { exact: true }).first().waitFor()
  await paths.first().evaluate(() => { window.denyCopy = false })
  const instruction = layout.getByRole('button', { name: labels['Current instructions'], exact: true })
  await instruction.hover()
  assert(await instruction.evaluate(el => parseFloat(getComputedStyle(el).paddingInlineStart) >= 8))
  await instruction.press('Enter')
  assert.equal(await instruction.getAttribute('aria-expanded'), 'true')
  const subtitles = layout.locator('.workbench-settings .preference-heading > .preference-note')
  for (const message of [
    'Applies to all projects. Your privacy vault is separate.',
    'Turning a skill off removes its hint. Resource addresses can still identify the extension.',
  ]) {
    const note = subtitles.filter({ hasText: labels[message] })
    await note.waitFor()
    assert(await note.evaluate(el =>
      el.getBoundingClientRect().top - el.previousElementSibling.getBoundingClientRect().bottom >= 3 &&
      el.scrollWidth <= el.clientWidth + 1))
  }
  await capture('workbench-expanded')
  await page.setViewportSize({width:1200,height:780})
  assert(await subtitles.evaluateAll(notes => notes.every(el => {
    const title = el.previousElementSibling.getBoundingClientRect()
    const note = el.getBoundingClientRect()
    return note.left >= title.right + 9 && note.top < title.bottom
  })))
  await capture('workbench-wide')
  const panels = defaults.filter(id =>
    catalog[id].contributes?.slots?.some(row => row.slot === 'settings.content'))
  assert(panels.length > 0)
  for (const width of [1200, 390]) {
    const seen = new Set()
    await page.setViewportSize({width,height:780})
    assert(await menu.evaluateAll(buttons => buttons.length > 0 && buttons.every(button => {
      const [icon, title, status] = button.children
      return icon.querySelector('svg') && icon.getBoundingClientRect().right <= title.getBoundingClientRect().left &&
        title.getBoundingClientRect().right <= status.getBoundingClientRect().left &&
        button.getBoundingClientRect().right - status.getBoundingClientRect().right < 24
    })))
    for (let index = 0; index < standalone.length; index++) {
      await menu.nth(index).click()
      await layout.locator('.settings-menu button[aria-description][aria-pressed="true"]')
        .and(menu.nth(index)).waitFor()
      const id = await layout.locator('.extension-settings [data-developer]').getAttribute('data-developer')
      assert(standalone.includes(id), id)
      if (!panels.includes(id)) continue
      seen.add(id)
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
      if (width === 390 && id === 'layout') {
        const guideButton = footer.getByRole('button', { name: labels['AI guide'], exact: true })
        await guideButton.click()
        await footer.locator('pre code').filter({hasText:'name: layout'}).waitFor()
        const command = footer.locator('.guide-command')
        assert(await command.evaluate(el => {
          const next = el.nextElementSibling
          const gap = next.getBoundingClientRect().top - el.getBoundingClientRect().bottom
          return gap >= 0 && gap <= 8.5
        }))
        await guideButton.click()
      }
      if (width === 390 && id === panels[0]) {
        await footer.getByRole('button',{name: labels['Developer interfaces']}).click()
        const reference = footer.getByRole('button', { name: labels['Open reference'], exact: true })
        await reference.scrollIntoViewIfNeeded()
        await page.mouse.move(0, 0)
        assert(await reference.evaluate(el => {
          const style = getComputedStyle(el)
          return !el.matches(':hover') && parseFloat(style.borderTopWidth) > 0 &&
            style.borderTopColor !== 'rgba(0, 0, 0, 0)' && el.scrollWidth <= el.clientWidth + 1
        }))
        const topic = footer.locator('[data-slot=collapsible-content] button[data-slot=collapsible-trigger]').first()
        await topic.click()
        assert.equal(await topic.getAttribute('aria-expanded'), 'true')
        const emptyTopic = footer.locator('button[data-slot=collapsible-trigger]').filter({hasText: /· 0$/}).first()
        await emptyTopic.press('Enter')
        const empty = footer.locator('[data-view-state=empty][data-state-size=compact]').first()
        await empty.waitFor()
        assert.equal(await empty.innerText(), labels['None declared'])
        assert(await empty.evaluate(el => {
          const icon = el.querySelector('[data-slot=empty-icon] svg')
          const text = el.querySelector('[data-slot=empty-description]')
          return icon.getBoundingClientRect().right <= text.getBoundingClientRect().left &&
            el.clientHeight <= 48 && el.scrollWidth <= el.clientWidth + 1
        }))
        await footer.getByRole('button',{name: labels['Developer interfaces']}).click()
      }
      assert(await footer.evaluate(el => el.getBoundingClientRect().bottom <= el.closest('section').getBoundingClientRect().bottom + 1), id)
      assert(await group.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),id)
      assert(await layout.locator('.extension-settings').evaluate(el => el.scrollWidth <= el.clientWidth + 1),id)
      assert(await layout.locator('.extension-summary').evaluate(el =>
        el.nextElementSibling.getBoundingClientRect().top - el.getBoundingClientRect().bottom >= 12
      ),id)
    }
    assert.deepEqual(seen, new Set(panels))
  }
  await layout.getByRole('button', { name: labels.Workbench, exact: true }).click()
  const start = layout.getByRole('combobox', { name: labels['Start page'], exact: true })
  assert.equal(await start.count(), 0)
  await menu.filter({ hasText: labels.Layout }).click()
  assert.equal(await start.innerText(), labels.Welcome)
  await menu.filter({ hasText: labels['Infinite canvas'] }).click()
  await layout.getByText(labels[catalog.canvas.description],{exact:true}).waitFor()
  const developer = layout.locator('[data-developer="canvas"] .preference-group')
  const triggers = developer.locator('button[data-slot=collapsible-trigger]:visible')
  assert.deepEqual(await triggers.allTextContents(), [labels['Developer interfaces'], labels['AI guide']])
  await developer.getByRole('button', { name: labels['AI guide'], exact: true }).click()
  const guide = layout.locator('[data-slot=collapsible-content][data-state=open] pre code').filter({ hasText: 'name: canvas' })
  await guide.waitFor()
  assert.match(await guide.innerText(), /index.json/)
  assert(await guide.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  await developer.getByText('studio extension skill canvas/references/views.md',{exact:true}).click()
  await developer.locator('pre code').nth(1).waitFor()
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
  await toggle(main).waitFor()
  assert.equal(await layout.locator('.guide-entry').count(), 3)
  await apply(main)
  assert.match(fs.readFileSync(file,'utf8'), /studio extension resolve/)
  assert(!fs.readFileSync(file,'utf8').includes('canvas'))
  await apply(labels['Infinite canvas'])
  await apply(main)
  const actual = fs.readFileSync(file,'utf8').trim()
  assert.match(actual,/studio extension skill canvas/)
  assert(!actual.includes('studio extension resolve'))
  await layout.getByText(labels['Current instructions'],{exact:true}).click()
  await layout.locator('pre').filter({hasText:actual}).waitFor()
  await apply(labels['Infinite canvas'])
  assert.equal(fs.readFileSync(file,'utf8').trim(),'')
  await page.reload()
  await layout.getByRole('button', { name: labels.Settings, exact: true }).waitFor()
  assert.equal(await prompt.count(),0)
})
