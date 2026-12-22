import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

test('Canvas lines snap to notes and files, follow movement and support keyboard editing', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-tabs-'))
  const before = process.env.HOME
  process.env.HOME = temp
  t.after(() => {
    if (before === undefined) delete process.env.HOME
    else process.env.HOME = before
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const { environment } = await import('../../packages/services/environment.mjs')
  const { serve } = await import('../../packages/server/index.mjs')
  const { hash } = await import('../../packages/services/files.mjs')
  const root = join(temp, 'work')
  fs.mkdirSync(root)
  const opts = { base: process.cwd(), root, home: join(temp, '.studio'), wid: hash(root) }
  environment(opts).sync()
  const tabs = Array.from({ length: 2 }, (_, i) => {
    const name = 'Long example document number ' + i + '.md'
    fs.writeFileSync(join(root, name), '# Visible document ' + i)
    return { name, path: name, ext: '.md', dir: false }
  })
  const folder = join(opts.home, 'workspaces', opts.wid)
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(
    join(folder, 'state.json'),
    JSON.stringify({ tabs, active: tabs.at(-1).path, sidebar: false, workspaceMode: 'canvas' }),
  )
  const app = await serve(opts, environment(opts), 0, true)
  t.after(() => {
    app.server.closeAllConnections()
    app.server.close()
  })
  const browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1180, height: 740 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(10000)
  await page.goto(app.url + '/#workspace')
  const ws = page
    .frameLocator('[data-plugin="layout"]')
    .frameLocator('[data-plugin="workspace"][data-surface="page"]')

  const canvas = ws.locator('[data-file-canvas]')
  const world = canvas.locator('.board-world')
  const card = world.locator('[data-card]').last()
  const add = canvas.getByRole('button', { name: 'Add element' })
  const chooseElement = async (name) => {
    await add.click()
    await ws.getByRole('menuitem', { name, exact: true }).click()
  }
  const dragLine = async (x, y, toX, toY) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(toX, toY, { steps: 5 })
    await page.mouse.up()
  }
  await chooseElement('Straight line')
  await world.locator('[data-drawing=line]').waitFor()
  await page.keyboard.press('Escape')
  await world.locator('[data-drawing]').waitFor({ state: 'detached' })
  await canvas.waitFor()
  await chooseElement('Note')
  const note = canvas.locator('[data-note]')
  await note.getByRole('textbox').fill('Compare headings')
  const a = await note.boundingBox()
  const b = await card.boundingBox()
  await chooseElement('Double arrow')
  await world.locator('[data-drawing=both]').waitFor()
  await dragLine(a.x + a.width - 2, a.y + 84, b.x + b.width - 2, a.y + 84)
  const line = world.locator('[data-line=both]')
  const body = line.locator('[data-line-body]')
  await body.waitFor({ state: 'attached' })
  assert.equal(await line.locator('path').count(), 2)
  assert.equal(await line.locator('[data-attached=true]').count(), 2)
  const x = Number(await body.getAttribute('x1'))
  await dragLine(a.x + 34, a.y + 14, a.x + 69, a.y + 14)
  assert(Math.abs(Number(await body.getAttribute('x1')) - x - 35) < 2)
  const center = await body.boundingBox()
  await page.mouse.click(center.x + center.width / 2, center.y + center.height / 2)
  const handle = await line.locator('[data-end=start]').boundingBox()
  await dragLine(handle.x + 5, handle.y + 5, handle.x + 50, handle.y + 55)
  assert.equal(await line.locator('[data-end=start]').getAttribute('data-attached'), 'false')
  await page.keyboard.press('Delete')
  await line.waitFor({ state: 'detached' })

  await chooseElement('Note')
  const second = note.nth(1)
  const n2 = await second.boundingBox()
  await dragLine(n2.x + 26, n2.y + 16, n2.x + 337, n2.y + 46)
  const box1 = await note.first().boundingBox(),
    box2 = await second.boundingBox()
  await chooseElement('Left arrow')
  await world.locator('[data-drawing=left]').waitFor()
  await dragLine(box1.x + box1.width, box1.y + 88, box2.x, box2.y + 88)
  assert.equal(await world.locator('[data-attached=true]').count(), 2)
  const arrow = world.locator('[data-line=left] [data-line-body]')
  const middle = await arrow.boundingBox()
  const x0 = middle.x + middle.width / 2,
    y0 = middle.y + middle.height / 2
  await dragLine(x0, y0, x0 + 25, y0 + 10)
  assert.equal(await world.locator('[data-attached=false]').count(), 2)
  const saved = page.waitForResponse(
    (r) =>
      r.url().endsWith('/api') &&
      r
        .request()
        .postDataJSON()
        ?.args?.value?.lines?.some((l) => l.kind === 'right'),
  )
  await chooseElement('Straight line')
  await world.locator('[data-drawing=line]').waitFor()
  const temporary = await second.boundingBox()
  await dragLine(temporary.x, temporary.y + 65, box1.x + box1.width, box1.y + 65)
  assert.equal(await world.locator('[data-line=line] [data-attached=true]').count(), 2)
  await chooseElement('Right arrow')
  await world.locator('[data-drawing=right]').waitFor()
  const bounds = await world.boundingBox()
  await page.keyboard.down('Shift')
  await dragLine(bounds.x + 160, bounds.y + 320, bounds.x + 340, bounds.y + 335)
  await page.keyboard.up('Shift')
  const right = world.locator('[data-line=right] [data-line-body]')
  await right.waitFor({ state: 'attached' })
  assert.equal(await right.getAttribute('y1'), await right.getAttribute('y2'))
  await saved
  await page.reload()
  await right.waitFor({ state: 'attached' })
  assert.equal(await note.count(), 0)
  assert.equal(await world.locator('[data-line=line]').count(), 0)
  assert.equal(await world.locator('[data-line=left]').count(), 1)
  assert.deepEqual(errors, [])
})
