import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { serve } from '../../packages/server/index.mjs'
import { environment, base } from '../../packages/services/environment.mjs'
import { hash } from '../../packages/services/files.mjs'
import { rememberFolder, readFolders } from '../../clients/launcher/recent-folders.mjs'
import { discover } from '../../packages/services/control.mjs'
import { createClient } from '../../clients/launcher/mac-app.mjs'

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
      client:createClient(),clientId:'launcher',desktop:true,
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
  const { changeFolders } = await import('../../clients/launcher/recent-folders.mjs')
  changeFolders('add', b.root)
  for (let i = 0; i < 5; i++) {
    const folder = join(temp, 'Sample ' + i)
    fs.mkdirSync(folder)
    changeFolders('add', folder)
  }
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
    [['greeting', '12'], ['canvas.tasks', '12'], ['favorites', '12'], ['recent', '6'], ['privacy.status', '6']],
  )
  assert.equal(await dashboard.locator('[data-widget="projects"]').count(), 0)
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
  assert.equal(wide.length, 5)
  assert.equal(wide[1][2], wide[0][2])
  assert.equal(wide[2][2], wide[0][2])
  assert(wide[3][1] > wide[2][1])
  {
    const i = 3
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
  await ws.locator('.tree-wrap').click({ button: 'right', position: { x: 4, y: 4 } })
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
  const entry=ws.frameLocator('iframe[data-plugin=launcher-ui][data-surface=page]')
  const overlay=layout.frameLocator('iframe[data-plugin=launcher-ui][data-surface=overlay]')
  const toggle=entry.getByRole('button',{name:'Switch project'})
  const beta=overlay.getByRole('button',{name:'Beta',exact:true})
  const menu=overlay.getByRole('dialog')
  await toggle.click()
  await beta.waitFor()
  await page.keyboard.press('Escape')
  await menu.waitFor({state:'hidden'})
  await layout.locator('iframe[data-plugin=launcher-ui][data-surface=overlay]').waitFor({state:'hidden'})
  assert.equal(await draft.inputValue(),'Only in this tab')
  // Simulate two lost replies without blocking the host's ordinary polls.
  let dropped = 0
  await page.route('**/api', async (route) => {
    const body = route.request().postData()
    if (body?.includes('"clientMessage"') && body.includes('"list"') && dropped < 2) {
      dropped++
      return route.fulfill({ status: 503, json: { error: 'Studio app unavailable' } })
    }
    return route.continue()
  })
  await toggle.click()
  await menu.waitFor()
  const retry=overlay.getByRole('button',{name:'Refresh',exact:true})
  await overlay.getByText('Studio app unavailable').waitFor()
  await retry.click()
  await overlay.getByText('Studio app unavailable').waitFor()
  await retry.click()
  assert.equal(dropped,2)
  await page.unroute('**/api')
  await beta.waitFor()
  const search=overlay.getByRole('textbox',{name:'Search projects'})
  await search.fill('bEtA')
  await beta.waitFor()
  assert.equal(await overlay.getByRole('button',{name:'Alpha',exact:true}).count(),0)
  await search.fill('')
  const selected=overlay.getByRole('button',{name:'Alpha',exact:true})
  assert(await selected.isDisabled())
  await page.setViewportSize({width:410,height:420})
  await beta.scrollIntoViewIfNeeded()
  const box=await beta.boundingBox()
  assert.ok(box&&box.x>=0&&box.x+box.width<=410)
  await page.setViewportSize({width:1180,height:760})
  await beta.evaluate(async button=>{
    for(let n=0;n<60&&button.ownerDocument.defaultView.innerWidth<=410;n++)await new Promise(requestAnimationFrame)
  })
  await beta.hover()
  await beta.click()
  await layout.locator('.toast[data-tone=error]').filter({hasText:/Save changes/}).waitFor()
  await page.keyboard.press('Escape')
  await menu.waitFor({state:'hidden'})
  await layout.locator('iframe[data-plugin=launcher-ui][data-surface=overlay]').waitFor({state:'hidden'})
  await ws.getByRole('button', { name: 'Save', exact: true }).click()
  await dirty.waitFor({ state: 'hidden' })
  assert.equal(fs.readFileSync(join(a.root, 'Draft.unlisted'), 'utf8'), 'Only in this tab')
  const other = await browser.newPage()
  await other.goto(a.url + '/#explorer')
  const direct = other
    .frameLocator('iframe[data-plugin=layout]')
    .frameLocator('iframe[data-plugin=explorer][data-surface=page]')
  await direct.locator('[data-tree-path="Draft.unlisted"].tree-name').waitFor()
  const directTitle = direct.frameLocator('iframe[data-plugin=launcher-ui][data-surface=page]')
  await directTitle.getByText('Alpha', { exact: true }).waitFor()
  assert.equal(await directTitle.getByRole('button', { name: 'Switch project' }).count(), 0)
  await toggle.click()
  await selected.waitFor()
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
