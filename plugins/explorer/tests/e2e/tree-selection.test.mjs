import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { isolateStorage } from '../../../../tests/fixtures/storage-env.mjs'

async function fixture(t, {readonly = false, hidden = false} = {}) {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-selection-'))
  const previous = process.env.HOME
  process.env.HOME = temp
  isolateStorage(t)
  let app, browser
  t.after(async () => {
    await browser?.close()
    app?.server.closeAllConnections()
    app?.server.close()
    if (previous === undefined) delete process.env.HOME
    else process.env.HOME = previous
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const { environment } = await import('../../../../packages/services/environment.mjs')
  const { serve } = await import('../../../../packages/server/index.mjs')
  const { saveLanguage } = await import('../../../../packages/services/language.mjs')
  saveLanguage('en')
  const root = join(temp, 'work')
  fs.mkdirSync(join(root, 'target'), { recursive: true })
  fs.mkdirSync(join(root, 'Study.cx', 'assets'), { recursive: true })
  const {newIndex} = await import('../../../../plugins/canvas/src/model.ts')
  const index = newIndex('Study.cx')
  index.canvas.nodes.push({id:'intro',component:'File',title:'Intro',props:{src:'./index.mdx'},
    x:0,y:0,width:520,height:360})
  fs.writeFileSync(join(root,'Study.cx/index.json'),JSON.stringify(index))
  for (const name of [
    'a.md',
    'b.md',
    'c.md',
    'Study.cx/index.mdx',
    'Study.cx/one.md',
    'Study.cx/two.md',
  ])
    fs.writeFileSync(join(root, name), '# ' + name)
  const opts = { base: process.cwd(), root, home: join(temp, '.studio') }
  opts.readonly = readonly
  if (hidden) {
    fs.writeFileSync(join(root, 'target/filtered.txt'), 'fictional')
    const config = join(opts.home, 'config.json')
    fs.writeFileSync(config, JSON.stringify({
      ...JSON.parse(fs.readFileSync(config, 'utf8')),
      fileRules: { hiddenFiles: 'filtered.txt' },
    }))
  }
  app = await serve(opts, environment(opts), 0, true)
  browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  const page = await browser.newPage({ viewport: { width: 1280, height: 780 } })
  page.setDefaultTimeout(25000)
  await page.goto(app.url + '/#explorer')
  const ws = page
    .frameLocator('[data-plugin=layout]')
    .frameLocator('[data-plugin=explorer][data-surface=page]')
  const layout = page.frameLocator('[data-plugin=layout]')
  const tree = ws.getByRole('tree')
  const row = (path, scope = tree) => scope.locator('[data-tree-path="' + path + '"]')
  const chosen = (scope) => scope.getByRole('treeitem', { selected: true }).count()
  const add = { modifiers: ['ControlOrMeta'] }
  const button = (name) => layout.getByRole('button', { name, exact: true })
  const menu = (scope, name) => scope.getByRole('menuitem', { name, exact: true })
  return { root, page, ws, layout, tree, row, chosen, add, button, menu }
}

test('Open a group in the Explorer canvas and place it again without duplicate tabs', async (t) => {
  const { ws, tree, row, add, menu } = await fixture(t)
  await row('a.md').click(add)
  await row('b.md').click(add)
  await row('a.md').click({ button: 'right' })
  await menu(ws, 'Add to canvas').click()
  const canvas = ws.locator('[data-file-canvas]')
  await canvas.locator('[data-card="a.md"]').waitFor()
  await canvas.locator('[data-card="b.md"]').waitFor()
  await row('a.md').click(add)
  await row('b.md').click(add)
  await row('c.md').click(add)
  assert.equal(await tree.getByRole('treeitem', { selected: true }).count(), 3)
  await row('a.md').dragTo(canvas.locator('.board-world'), { targetPosition: { x: 8, y: 8 } })
  await canvas.locator('[data-card="c.md"]').waitFor()
  assert.equal(await canvas.locator('[data-card]').count(), 3)
})

test('Tree selection, batch transfers and project canvas placement', async (t) => {
  const { root, page, ws, layout, tree, row, chosen, add, button, menu } = await fixture(t)
  await row('a.md').click(add)
  await row('c.md').click({ modifiers: ['Shift'] })
  assert.equal(await chosen(tree), 3)
  await row('b.md').click(add)
  await row('a.md').click({ button: 'right' })
  await menu(ws, 'Move to').waitFor()
  await page.keyboard.press('Escape')
  await row('b.md').click({ button: 'right' })
  await menu(ws, 'Rename').waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await chosen(tree), 1)
  await row('a.md').press('ControlOrMeta+A')
  assert.equal(await chosen(tree), 5)
  await row('a.md').press('Escape')
  await row('a.md').click(add)
  await row('b.md').click(add)
  await row('a.md').dragTo(row('target'))
  await button('Cancel').click()
  assert.ok(fs.existsSync(join(root, 'a.md')))
  await layout.locator('[role=dialog],[role=alertdialog]').waitFor({ state: 'hidden' })
  // The source changes while the dialog is open. Neither file should move.
  await row('a.md').dragTo(row('target'))
  await button('Confirm').waitFor()
  fs.writeFileSync(join(root, 'b.md'), '# Revised')
  await button('Confirm').click()
  await layout
    .getByText(/0\/2.*b\.md/)
    .first()
    .waitFor()
  assert.deepEqual(fs.readdirSync(join(root, 'target')), [])
  await row('a.md').click(add)
  await row('b.md').click(add)
  // A conflict on the second file must be detected before the first transfer.
  fs.writeFileSync(join(root, 'target/b.md'), 'Existing')
  await row('a.md').dragTo(row('target'))
  await button('Confirm').click()
  await layout
    .getByText(/Invalid or existing destination/)
    .first()
    .waitFor()
  assert.equal(fs.readFileSync(join(root, 'target/b.md'), 'utf8'), 'Existing')
  assert.ok(fs.existsSync(join(root, 'a.md')))
  fs.unlinkSync(join(root, 'target/b.md'))
  await row('a.md').click(add)
  await row('b.md').click(add)
  await row('a.md').dragTo(row('target'))
  await button('Confirm').click()
  await row('b.md').waitFor({ state: 'hidden' })
  assert.equal(fs.readFileSync(join(root, 'target/a.md'), 'utf8'), '# a.md')
  await row('Study.cx').click()
  const doc = ws.frameLocator('iframe[data-plugin=canvas][data-surface=page]:visible')
  const right = doc.getByRole('tree')
  const first = row('Study.cx/one.md', right)
  await doc.getByRole('button', { name: 'Maximize window', exact: true }).first().waitFor()
  await first.click({ button: 'right' })
  await menu(doc, 'Favorites').click()
  await first.click({ button: 'right' })
  await menu(doc, 'Remove favorite').click()
  await first.press('Escape')
  await first.click(add)
  await row('Study.cx/two.md', right).click(add)
  assert.equal(await chosen(right), 2)
  await first.click({ button: 'right' })
  await menu(doc, 'Add to canvas').click()
  const canvas = join(root, 'Study.cx/index.json')
  await new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (
        fs.existsSync(canvas) &&
        ['one.md', 'two.md'].every((n) => fs.readFileSync(canvas, 'utf8').includes(n))
      ) {
        clearInterval(timer)
        clearTimeout(timeout)
        resolve()
      }
    }, 100)
    const timeout = setTimeout(() => {
      clearInterval(timer)
      reject(Error('Missing canvas entries'))
    }, 10000)
  })
  await row('Study.cx/index.json', right).waitFor()
  assert.equal(await chosen(right), 2)
  await first.press('Delete')
  await button('Cancel').click()
  await layout.locator('[role=dialog],[role=alertdialog]').waitFor({ state: 'hidden' })
  assert.ok(fs.existsSync(join(root, 'Study.cx/one.md')))
  const client = await page.context().newCDPSession(page)
  // Drive native drag events through both plugin frames. A single pointer jump
  // can leave the source frame before Chrome starts the drag.
  async function dragAcross(source, destination, scope) {
    await source.hover()
    const src = await source.boundingBox()
    const dst = await destination.boundingBox()
    const mouse = (type, r) =>
      client.send('Input.dispatchMouseEvent', {
        type,
        button: 'left',
        buttons: type === 'mouseReleased' ? 0 : 1,
        clickCount: 1,
        x: (1 - r) * (src.x + src.width / 2) + r * (dst.x + dst.width / 2),
        y: (1 - r) * (src.y + src.height / 2) + r * (dst.y + dst.height / 2),
      })
    await mouse('mousePressed', 0)
    for (let j = 1; j <= 30; j++) await mouse('mouseMoved', j / 30)
    await mouse('mouseMoved', 1)
    await mouse('mouseMoved', 1)
    await scope.locator('.tree-row[data-drop=true]').waitFor()
    await mouse('mouseMoved', 1)
    await mouse('mouseReleased', 1)
    await client.send('Input.cancelDragging')
  }
  await dragAcross(first, row('target'), tree)
  assert.match(await layout.locator('[role=dialog],[role=alertdialog]').innerText(), /two.md/)
  await button('Confirm').click()
  await layout.locator('[role=dialog],[role=alertdialog]').waitFor({ state: 'hidden' })
  assert.deepEqual(fs.readdirSync(join(root, 'target')).sort(), [
    'a.md',
    'b.md',
    'one.md',
    'two.md',
  ])
  if (
    (await tree
      .getByRole('treeitem', { name: 'target', exact: true })
      .getAttribute('aria-expanded')) !== 'true'
  )
    await tree.getByRole('button', { name: 'Expand target', exact: true }).click()
  await row('target/two.md').waitFor()
  assert.ok(fs.existsSync(join(root, 'Study.cx/two.md')))
  assert.ok(fs.existsSync(join(root, 'target/one.md')))
  await row('target/one.md').press('Escape')
  await row('target/one.md').click(add)
  await row('target/two.md').click(add)
  await row('target/one.md').press('Delete')
  await button('Delete permanently').click()
  await row('target/two.md').waitFor({ state: 'hidden' })
  assert.ok(!fs.existsSync(join(root, 'target/one.md')))
  assert.ok(fs.existsSync(join(root, 'Study.cx/one.md')))
  const assets = row('Study.cx/assets', right)
  await dragAcross(row('c.md'), assets, right)
  await button('Confirm').click()
  await layout.locator('[role=dialog],[role=alertdialog]').waitFor({ state: 'hidden' })
  if (
    (await right
      .getByRole('treeitem', { name: 'assets', exact: true })
      .getAttribute('aria-expanded')) !== 'true'
  )
    await assets.click()
  await row('Study.cx/assets/c.md', right).waitFor()
  assert.equal(fs.readFileSync(join(root, 'Study.cx/assets/c.md'), 'utf8'), '# c.md')
  assert.ok(fs.existsSync(join(root, 'c.md')))
  await client.detach()
})

test('Selecting after tab navigation excludes the previous active file', async (t) => {
  const { row, tree, ws, add } = await fixture(t)
  await row('a.md').click()
  await row('b.md').click()
  await ws.getByRole('tab', { name: 'a.md', exact: true }).click()
  await tree.getByRole('treeitem', { name: 'a.md', selected: true }).waitFor()
  await row('c.md').click(add)
  assert.equal(await tree.getByRole('treeitem', { name: 'b.md', selected: true }).count(), 0)
})

test('Collapsing a project branch prunes the selection and the header pastes at the root', async (t) => {
  const { row, root, ws, add, menu, button, layout } = await fixture(t)
  fs.writeFileSync(join(root, 'Study.cx/assets/extra.md'), '# From assets')
  await row('Study.cx').click()
  const doc = ws.frameLocator('iframe[data-plugin=canvas][data-surface=page]:visible')
  const tree = doc.getByRole('tree')
  await doc.getByRole('button', { name: 'Maximize window', exact: true }).first().waitFor()
  await tree.getByRole('button', { name: 'Expand assets', exact: true }).click()
  const nested = row('Study.cx/assets/extra.md', tree)
  await nested.click(add)
  await row('Study.cx/one.md', tree).click(add)
  assert.equal(await tree.getByRole('treeitem', { selected: true }).count(), 2)
  await tree.getByRole('button', { name: 'Collapse assets', exact: true }).click()
  assert.equal(await tree.getByRole('treeitem', { selected: true }).count(), 1)
  await tree.getByRole('button', { name: 'Expand assets', exact: true }).click()
  await nested.click({ button: 'right' })
  await menu(doc, 'Copy').click()
  await doc.getByRole('button', { name: 'Folder actions', exact: true }).click()
  await menu(doc, 'Paste here').click()
  await button('Confirm').click()
  await layout.locator('[role=dialog],[role=alertdialog]').waitFor({ state: 'hidden' })
  await row('Study.cx/extra.md', tree).waitFor()
  assert.equal(fs.readFileSync(join(root, 'Study.cx/extra.md'), 'utf8'), '# From assets')
})

test('Read-only folders offer refresh without suggesting creation', async (t) => {
  const { ws, row, root, menu, page } = await fixture(t, { readonly: true })
  await row('target').click()
  const shelf = ws.locator('.shelf:visible')
  await shelf.getByText('Read only', { exact: true }).waitFor()
  assert.equal(await shelf.getByText('New', { exact: true }).count(), 0)
  await shelf.getByRole('button', { name: 'Folder actions' }).click()
  await menu(ws, 'Refresh folder').waitFor()
  for (const action of ['New file', 'New folder', 'Import files'])
    assert(await menu(ws, action).isDisabled())
  await page.keyboard.press('Escape')
  await shelf.getByRole('button', { name: 'Refresh folder' }).click()
  fs.writeFileSync(join(root, 'target/note.md'), '# First note')
  await shelf.getByText('note.md', { exact: true }).first().waitFor()
})

test('Hidden-only folder links to the matching rule without revealing entries', async (t) => {
  const { ws, row, layout } = await fixture(t, { hidden: true })
  await row('target').click()
  const shelf = ws.locator('.shelf:visible')
  await shelf.getByText('All items are hidden by file rules').waitFor()
  assert.equal(await ws.getByText('filtered.txt', { exact: true }).count(), 0)
  await shelf.getByRole('button', { name: 'Go to settings' }).press('Enter')
  await layout.getByLabel('Hidden files').and(layout.locator('input:focus')).waitFor()
})
