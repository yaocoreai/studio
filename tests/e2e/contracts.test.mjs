import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { environment, base } from '../../packages/services/environment.mjs'
import { serve } from '../../packages/server/index.mjs'
test('Contract settings persist and clear a versioned provider choice', async (t) => {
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
  env.toggle('plugin', 'web-preview', false)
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
  const menu = await layout.locator('.settings-menu button').allTextContents()
  assert.deepEqual(menu.slice(0, 6), [
    'Appearance', 'Workbench', 'Keyboard shortcuts', 'Type mappings', 'File rules', 'Plugin contracts',
  ])
  await layout.getByText('Plugin contracts', { exact: true }).click()
  const nav = layout.locator('.settings-menu')
  const group = layout.locator('.preference-group').filter({ hasText: 'Contract plugins' })
  await group.waitFor()
  for (const title of ['Privacy contracts', 'Resource actions', 'Web contracts', 'Service contracts']) {
    assert(!menu.includes(title))
    assert.equal(await group.locator('.preference-row').filter({ hasText: title }).count(), 1)
  }
  assert(menu.includes('Privacy'))
  const detail = layout.locator('.extension-summary h3')
  await button(group.locator('.preference-row').filter({ hasText: 'Resource actions' }), 'View details').click()
  assert.equal(await detail.innerText(), 'Resource actions')
  assert.equal(await nav.locator('[aria-pressed=true]').innerText(), 'Plugin contracts')
  await layout.getByRole('button', { name: /^Back\s*·\s*Plugin contracts$/ }).click()
  const search = layout.getByPlaceholder('Search settings')
  await search.fill('privacy-contract')
  await button(nav, 'Privacy contracts').click()
  assert.equal(await detail.innerText(), 'Privacy contracts')
  assert.equal(await search.inputValue(), '')
  assert.equal(await button(nav, 'Privacy contracts').count(), 0)
  await button(nav, 'Plugin contracts').click()
  const selector = layout.getByRole('combobox', { name: 'privacy.encryption@1', exact: true })
  await selector.waitFor()
  const rows = layout.locator('.preference-card .preference-row')
  assert(await rows.count() > 1)
  assert(await selector.evaluate(el => {
    const row = el.closest('.preference-row')
    return Math.abs(row.getBoundingClientRect().right - el.getBoundingClientRect().right) < 2
  }))
  const web = layout.locator('.preference-group').filter({ hasText: 'web.entry@1' })
  assert.equal(await web.locator('h4').innerText(), 'web')
  const entry = web.locator('.preference-row').filter({ hasText: 'web.transform@1' })
  const unused = web.locator('.preference-row').filter({ hasText: 'web.entry@1' })
  const checkAlerts = async () => {
    assert.equal(await entry.getByRole('alert').count(), 0)
    assert.equal(await entry.locator('small').innerText(), 'Optional')
    assert.equal(await unused.locator('small').innerText(), 'Unused')
    assert.equal(await unused.getByRole('alert').count(), 0)
  }
  await checkAlerts()
  const normal = rows.filter({ hasText: 'resource.open@1' })
  const height = async row => (await row.boundingBox()).height
  const optionalHeight = await height(entry)
  const normalHeight = await height(normal)
  t.diagnostic(`Contract heights: normal ${normalHeight}px, optional ${optionalHeight}px`)
  assert(optionalHeight <= 60 && Math.abs(optionalHeight - normalHeight) < 1)
  await page.setViewportSize({ width: 390, height: 780 })
  await checkAlerts()
  assert(await rows.evaluateAll(items => items.every(el => el.scrollWidth <= el.clientWidth + 1)))
  await page.setViewportSize({ width: 1280, height: 720 })
  const config = join(opts.home, 'config.json')
  const binding = () => fs.existsSync(config) && JSON.parse(fs.readFileSync(config)).contractBindings?.['privacy.encryption@1']
  await selector.scrollIntoViewIfNeeded()
  await selector.press('ArrowDown')
  await layout.getByRole('option', { name: 'privacy', exact: true }).click()
  await selector.getByText('privacy', { exact: true }).waitFor()
  assert.equal(binding(), 'privacy')
  await page.reload()
  await button(layout, 'Settings').click()
  await layout.getByText('Plugin contracts', { exact: true }).click()
  await selector.getByText('privacy', { exact: true }).waitFor()
  await selector.scrollIntoViewIfNeeded()
  await selector.press('ArrowDown')
  await layout.getByRole('option', { name: 'Default', exact: true }).click()
  await selector.getByText('Default', { exact: true }).waitFor()
  assert.equal(binding(), undefined)
  const resource = group.locator('.preference-row').filter({ hasText: 'Resource actions' })
  await button(resource, 'View details').click()
  const toggle = layout.locator('.extension-summary').getByRole('switch')
  await toggle.click()
  await layout.locator('.extension-summary [role=switch][aria-checked=false]').waitFor()
  await button(nav, 'Plugin contracts').click()
  assert.match(await resource.innerText(), /Disabled/)
  assert.equal(await button(nav, 'Resource actions').count(), 0)
  await button(resource, 'View details').click()
  await toggle.click()
  await layout.locator('.extension-summary [role=switch][aria-checked=true]').waitFor()
  assert.deepEqual(errors, [])
})
