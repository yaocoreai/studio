import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { serve } from '../../packages/server/index.mjs'
import { environment, base } from '../../packages/services/environment.mjs'
import { hash } from '../../packages/services/files.mjs'
import { rememberFolder, readFolders } from '../../packages/services/recent-folders.mjs'
import { discover } from '../../packages/services/control.mjs'
import { manageFolders } from '../../packages/cli/mac-app.mjs'

test('lazy cards, independent local clients and draft-safe tab reuse and invalidation', async (t) => {
  const previous = process.env.HOME
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-retention-'))
  process.env.HOME = temp
  t.after(() => {
    if (previous === undefined) delete process.env.HOME
    else process.env.HOME = previous
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const home = join(temp, '.studio')
  async function start(name) {
    const root = join(temp, name)
    fs.mkdirSync(root)
    fs.mkdirSync(join(root, 'FolderA'))
    fs.writeFileSync(join(root, 'Draft.unlisted'), 'before')
    for (const id of ['One', 'Two', 'Three', 'Four']) fs.writeFileSync(join(root, id + '.md'), '# ' + id + (id === 'One' ? '\n\n' + 'x'.repeat(70000) : ''))
    const opts = {
      root,
      home,
      base,
      manageFolders,
      desktop: name === 'Alpha',
      terminal: name === 'Beta',
    }
    const env = environment(opts)
    const app = await serve(opts, env, 0, true)
    t.after(() => {
      app.server.closeAllConnections()
      app.server.close()
    })
    return { ...app, root }
  }
  const a = await start('Alpha'),
    b = await start('Beta')
  const browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 410, height: 420 } })
  page.setDefaultTimeout(10000)
  rememberFolder(a.root, readFolders().version)
  const { ticket } = await (await discover(a.root)).grant('browser')
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text
        },
      },
    })
  })
  await page.goto(a.url + '/?studioApp=1#launch=' + ticket)
  const layout = page.frameLocator('iframe[data-plugin=layout]')
  const dashboard = layout.frameLocator('iframe[data-plugin=dashboard][data-surface=page]')
  const last = dashboard.locator('[data-widget="privacy.status"]')
  await last.waitFor({ state: 'attached' })
  assert.deepEqual(
    await dashboard.locator('[data-widget]').evaluateAll((cards) =>
      cards.map((card) => [card.dataset.widget, card.style.getPropertyValue('--widget-span')]),
    ),
    [['greeting', '12'], ['projects', '6'], ['ai.tasks', '6'], ['ux.tasks', '6'], ['recent', '6'], ['favorites', '6'], ['privacy.status', '6']],
  )
  const positions = () => dashboard.locator('[data-widget]').evaluateAll(cards =>
    cards.map(card => [card.offsetLeft, card.offsetTop, card.offsetWidth]))
  const narrow = await positions()
  assert(narrow.every(([left, , width]) => left === narrow[0][0] && width === narrow[0][2]))
  assert.equal(await last.locator('iframe').count(), 0)
  await last.scrollIntoViewIfNeeded()
  await last.locator('iframe').waitFor()
  await page.setViewportSize({ width: 1180, height: 760 })
  await dashboard.locator('body').evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))))
  const wide = await positions()
  for (const i of [1, 3, 5]) {
    const [left, top, width] = wide[i]
    const [right, otherTop, otherWidth] = wide[i + 1]
    assert.equal(top, otherTop)
    assert(Math.abs(width - otherWidth) <= 1)
    assert(right > left + width)
    assert(Math.abs(right + otherWidth - left - wide[0][2]) <= 1)
  }
  await layout.getByRole('tab', { name: 'Explorer' }).click()
  const ws = layout.frameLocator('iframe[data-plugin=explorer][data-surface=page]')
  const select = (name) => ws.locator('[data-tree-path="' + name + '"].tree-name').click()
  await ws.locator('[data-tree-path="Draft.unlisted"].tree-name').waitFor()
  assert.equal(await ws.getByRole('button', { name: 'Refresh folder' }).count(), 0)
  await ws.getByRole('button', { name: 'Folder actions', exact: true }).click()
  await ws.getByRole('menuitem', { name: 'Refresh folder', exact: true }).click()
  await layout.getByText('Refresh successful', { exact: true }).first().waitFor()
  await ws.getByRole('button', { name: 'FolderA actions', exact: true }).click()
  const listed = page.waitForRequest(
    (req) => req.postData()?.includes('FolderA') && req.postData()?.includes('"list"'),
  )
  await ws.getByRole('menuitem', { name: 'Refresh folder', exact: true }).click()
  await listed
  await select('Draft.unlisted')
  const draft = ws.getByRole('textbox', { name: 'Text content' })
  await draft.fill('Only in this tab')
  const dirty = ws.getByRole('tab', { name: /Draft.unlisted.*•/ })
  await dirty.waitFor()
  let reads = 0
  page.on('request', req => {
    if (!req.url().endsWith('/api')) return
    const { op, args } = req.postDataJSON() ?? {}
    if (op === 'read' && args?.path === 'One.md') reads++
  })
  const preview = ws.frameLocator('iframe[data-plugin=files]:visible')
  for (const name of ['One', 'Two', 'Three', 'Four']) {
    await select(name + '.md')
    await preview.getByRole('heading', { name, exact: true }).waitFor()
  }
  const views = ws.locator('iframe[data-plugin=files]')
  assert.equal(await views.count(), 4)
  const initialReads = reads
  assert(initialReads > 0)
  await page.waitForTimeout(12500)
  assert.equal(await views.count(), 4)
  await select('One.md')
  await preview.getByRole('heading', { name: 'One', exact: true }).waitFor()
  await page.waitForTimeout(350)
  assert.equal(reads, initialReads)
  await select('Two.md')
  fs.writeFileSync(join(a.root, 'One.md'), '# Changed')
  await views.nth(3).waitFor({ state: 'detached' })
  assert.equal(reads, initialReads)
  await select('One.md')
  await preview.getByRole('heading', { name: 'Changed', exact: true }).waitFor()
  assert(reads > initialReads)
  await ws.getByRole('tab', { name: 'One.md', exact: true }).hover()
  await ws.getByRole('button', { name: 'Close One.md', exact: true }).click()
  await views.nth(3).waitFor({ state: 'detached' })
  await dirty.click()
  assert.equal(await draft.inputValue(), 'Only in this tab')
  assert.equal(fs.readFileSync(join(a.root, 'Draft.unlisted'), 'utf8'), 'before')
  const toggle = ws.getByRole('button', { name: 'Switch folder' })
  const beta = ws.getByRole('button', { name: /^Beta/ })
  const menu = ws.getByRole('dialog', { name: 'Folders' })
  const actions = ws.getByRole('button', { name: 'Folder actions', exact: true })
  const outside = await actions.boundingBox()
  assert.ok(outside)
  await toggle.click()
  await menu.waitFor()
  await page.mouse.click(outside.x + outside.width / 2, outside.y + outside.height / 2)
  await menu.waitFor({ state: 'hidden' })
  assert.equal(await ws.getByRole('menuitem', { name: 'Refresh folder' }).count(), 0)
  await toggle.click()
  await menu.waitFor()
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  assert.equal(await draft.inputValue(), 'Only in this tab')
  // Simulate two lost replies without blocking the host's ordinary polls.
  let dropped = 0
  await page.route('**/api', async (route) => {
    const body = route.request().postData()
    if (body?.includes('"appFolders"') && body.includes('"list"') && dropped < 2) {
      dropped++
      return route.fulfill({ status: 503, json: { error: 'Studio app unavailable' } })
    }
    return route.continue()
  })
  await toggle.click()
  assert.equal(await ws.getByRole('button', { name: 'Open folder' }).count(), 0)
  await ws.getByRole('button', { name: 'Retry', exact: true }).click()
  assert.equal(dropped, 2)
  await page.unroute('**/api')
  await menu.waitFor()
  const triggerBox = await ws
    .getByRole('button', { name: 'Switch folder', includeHidden: true })
    .boundingBox()
  const menuBox = await menu.boundingBox()
  assert.ok(triggerBox && menuBox)
  assert.ok(Math.abs(menuBox.y - triggerBox.y - triggerBox.height - 10) <= 1)
  await menu.getByRole('button', { name: 'Open folder' }).waitFor()
  const copy = ws.getByRole('button', { name: 'Copy window URL Beta' })
  const selected = ws.locator('button[aria-current="true"]').filter({ hasText: 'Alpha' })
  await selected.getByText('Recent', { exact: true }).waitFor()
  await beta.getByText('Terminal', { exact: true }).waitFor()
  assert.equal(await menu.getByText('Terminal workspaces', { exact: true }).count(), 0)
  assert.equal(await selected.evaluate((el) => getComputedStyle(el).opacity), '1')
  const cardHeight = (await selected.boundingBox()).height
  assert.ok(cardHeight >= 60 && cardHeight <= 68)
  assert.equal(await selected.locator('svg').count(), 1)
  const external = ws.getByRole('button', { name: 'Open in browser Beta' })
  assert.ok(Math.abs((await external.boundingBox()).y - (await copy.boundingBox()).y) < 1)
  assert.equal((await copy.boundingBox()).width, 24)
  assert.equal((await copy.locator('svg').boundingBox()).width, 12)
  assert.equal(await copy.evaluate((el) => getComputedStyle(el, '::after').borderTopWidth), '1px')
  await copy.click()
  const copied = await copy.evaluate(() => window.copied)
  assert.equal(copied, b.url)
  const linked = await browser.newPage()
  await linked.goto(copied + '/#explorer')
  const linkedView = linked
    .frameLocator('iframe[data-plugin=layout]')
    .frameLocator('iframe[data-plugin=explorer][data-surface=page]')
  await linkedView.getByRole('button', { name: 'Switch folder' }).click()
  await linkedView.getByRole('button', { name: 'Copy window URL Beta' }).waitFor()
  assert.equal(await linkedView.getByText('Alpha', { exact: true }).count(), 0)
  for (const name of ['Open folder', 'Set as default explorer', 'Open in browser Beta'])
    assert.equal(await linkedView.getByRole('button', { name }).count(), 0)
  await linked.close()
  const initial = readFolders()
  for (const name of ['ExtraA', 'ExtraB', 'ExtraC']) {
    const dir = join(temp, name)
    fs.mkdirSync(dir)
    rememberFolder(dir, readFolders().version)
  }
  const search = menu.getByRole('textbox', { name: 'Search folders' })
  await search.fill('ExtraA')
  await menu.getByText('ExtraA', { exact: true }).waitFor()
  fs.writeFileSync(
    join(home, 'app/recent-folders.json'),
    JSON.stringify(initial.recent),
  )
  await menu.getByText('No matches').waitFor()
  await search.fill('  bEtA  ')
  await beta.waitFor()
  await search.fill('')
  await search.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 600, height: 460 })
  const box = await copy.boundingBox()
  assert.ok(box && box.x >= 0 && box.x + box.width <= 600)
  await page.setViewportSize({ width: 1180, height: 760 })
  await beta.click()
  await ws.getByRole('alert').filter({ hasText: 'Save changes' }).waitFor()
  await page.keyboard.press('Escape')
  await ws.getByRole('button', { name: 'Save', exact: true }).click()
  await dirty.waitFor({ state: 'hidden' })
  assert.equal(fs.readFileSync(join(a.root, 'Draft.unlisted'), 'utf8'), 'Only in this tab')
  const other = await browser.newPage()
  await other.goto(a.url + '/#explorer')
  const direct = other
    .frameLocator('iframe[data-plugin=layout]')
    .frameLocator('iframe[data-plugin=explorer][data-surface=page]')
  await direct.locator('[data-tree-path="Draft.unlisted"].tree-name').waitFor()
  await toggle.click()
  await selected.getByText('Recent', { exact: true }).waitFor()
  await beta.click()
  await page.waitForURL(b.url + '/**')
  await layout.getByRole('tab', { name: 'Explorer' }).waitFor()
  assert.equal(new URL(page.url()).origin, b.url)
  assert.equal(new URL(other.url()).origin, a.url)
  await direct.locator('[data-tree-path="Draft.unlisted"].tree-name').click()
  assert.equal(
    await direct.getByRole('textbox', { name: 'Text content' }).inputValue(),
    'Only in this tab',
  )
})
