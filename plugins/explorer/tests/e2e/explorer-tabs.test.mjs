import { languagePack } from '../../../../tests/fixtures/language-pack.mjs'
const labels = languagePack('zh-CN').messages
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

test('Restoring many tabs scrolls only the tab list and keeps the file in view', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-tabs-'))
  const before = process.env.HOME
  process.env.HOME = temp
  t.after(() => {
    if (before === undefined) delete process.env.HOME
    else process.env.HOME = before
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const { environment } = await import('../../../../packages/services/environment.mjs')
  const { serve } = await import('../../../../packages/server/index.mjs')
  const { hash } = await import('../../../../packages/services/files.mjs')
  const { saveLanguage } = await import('../../../../packages/services/language.mjs')
  saveLanguage('zh-CN')
  const root = join(temp, 'work')
  fs.mkdirSync(root)
  const opts = { base: process.cwd(), root, home: join(temp, '.studio') }
  const tabs = Array.from({ length: 22 }, (_, i) => {
    const name = 'Long example document number ' + i + '.md'
    fs.writeFileSync(join(root, name), '# Visible document ' + i)
    return { name, path: name, ext: '.md', dir: false }
  })
  const folder = join(opts.home, 'cache', hash(opts.root))
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(
    join(folder, 'state.json'),
    JSON.stringify({ tabs, active: tabs.at(-1).path, sidebar: true }),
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
  await page.goto(app.url + '/#explorer')
  const ws = page
    .frameLocator('[data-plugin="layout"]')
    .frameLocator('[data-plugin="explorer"][data-surface="page"]')
  const view = ws.frameLocator('iframe[data-plugin="files"][data-surface="page"]:visible')
  const check = async (index) => {
    const heading = view.getByRole('heading', { name: 'Visible document ' + index, exact: true })
    await heading.waitFor()
    const metrics = await ws.locator('.explorer').evaluate((el) => {
      const tabs = el.querySelector('.tabs')
      const active = tabs.querySelector('[data-active=true]').getBoundingClientRect()
      const bounds = tabs.getBoundingClientRect()
      return {
        scroll: el.scrollLeft,
        overflow: el.scrollWidth - el.clientWidth,
        tabScroll: tabs.scrollLeft,
        active: active.left >= bounds.left - 1 && active.right <= bounds.right + 1,
      }
    })
    assert(metrics.scroll === 0 && metrics.overflow <= 1 && metrics.active, JSON.stringify(metrics))
    if (index > 0) assert(metrics.tabScroll > 0)
    const box = await heading.boundingBox()
    assert(box.width > 0 && box.x >= 0 && box.x < page.viewportSize().width, JSON.stringify(box))
  }
  await check(21)
  assert((await ws.locator('aside.side').boundingBox()).x >= 0)
  const chooseMode = async (name) => {
    await ws.getByRole('button', { name: labels['Tab actions'], exact: true }).click()
    const modes = ws.getByRole('menuitemcheckbox')
    await modes.first().waitFor()
    assert.deepEqual(await modes.allTextContents(), [
      labels['Tab mode'],
      labels['Difference mode'],
      labels['Canvas mode'],
    ])
    const selected = ws.getByRole('menuitemcheckbox', { checked: true })
    assert.equal(await selected.count(), 1)
    const row = await selected.boundingBox()
    const tick = await selected.locator('svg').boundingBox()
    assert(tick.x > row.x + row.width / 2 && row.x + row.width - tick.x - tick.width <= 12)
    await ws.getByRole('menuitemcheckbox', { name, exact: true }).click()
  }
  assert.equal(
    await ws.getByRole('button', { name: labels['Canvas mode'], exact: true }).count(),
    0,
  )
  await chooseMode(labels['Canvas mode'])
  const board = ws.locator('[data-file-canvas]')
  const cardHeading = (i) =>
    board
      .locator('[data-card="' + tabs[i].path + '"]')
      .frameLocator('iframe[data-plugin="files"]')
      .getByRole('heading', { name: 'Visible document ' + i, exact: true })
  const checkToolbar = async () => {
    const fit = board.getByRole('button', { name: labels['Fit all files'], exact: true })
    await fit.hover()
    const clearance = await fit.evaluate((button) => {
      const bounds = button.closest('[role=toolbar]').getBoundingClientRect()
      const rect = button.getBoundingClientRect()
      return Math.min(rect.top - bounds.top, bounds.bottom - rect.bottom)
    })
    assert(clearance >= 3, 'The toolbar clips the pressed button outline')
    assert.equal(await board.getByRole('button', { name: labels['Sync scrolling'] }).count(), 0)
  }
  await checkToolbar()
  await board.locator('[data-card]').nth(21).waitFor({ state: 'attached' })
  await cardHeading(21).waitFor()
  assert((await board.locator('[data-card] iframe[data-plugin=files]').count()) < 22)
  await ws.getByRole('tab', { name: tabs[16].name, exact: true }).click()
  await cardHeading(16).waitFor()
  await chooseMode(labels['Tab mode'])
  await check(16)
  await ws.getByRole('tab', { name: tabs[21].name, exact: true }).click()
  await check(21)
  await page.setViewportSize({ width: 475, height: 620 })
  await page.reload()
  await check(21)
  await ws.getByRole('tab', { name: tabs[0].name, exact: true }).click()
  await check(0)
  await chooseMode(labels['Canvas mode'])
  await board.locator('[data-card]').first().waitFor()
  await checkToolbar()
  await chooseMode(labels['Tab mode'])
  await check(0)
  // Quick open keeps one active result when switching between pointer and keyboard.
  await page.keyboard.press('ControlOrMeta+p')
  const quick = page
    .frameLocator('[data-plugin="layout"]')
    .frameLocator('[data-plugin="explorer"][data-surface="overlay"]:not([aria-hidden="true"])')
  const input = quick.getByRole('combobox')
  await input.fill('Long example')
  const options = quick.getByRole('option')
  await options.nth(21).waitFor()
  assert.equal(await options.first().locator('small').count(), 0)
  await options.nth(1).hover()
  await options
    .nth(1)
    .and(quick.getByRole('option', { selected: true }))
    .waitFor()
  await input.press('ArrowUp')
  await input.press('ArrowUp')
  await options
    .last()
    .and(quick.getByRole('option', { selected: true }))
    .waitFor()
  assert.equal(await quick.getByRole('option', { selected: true }).count(), 1)
  const list = quick.getByRole('listbox')
  assert(await list.evaluate((el) => el.scrollTop > 0 && el.scrollWidth <= el.clientWidth))
  await input.press('Escape')
  await input.waitFor({ state: 'hidden' })
  await page.keyboard.press('ControlOrMeta+Shift+p')
  const palette = page.frameLocator('[data-plugin="layout"]').getByRole('listbox')
  await palette.getByRole('option').first().waitFor()
  assert(await palette.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await page.keyboard.press('Escape')
  await palette.waitFor({ state: 'hidden' })
  // Closing an unrelated active tab must not replace either explicitly chosen side.
  await chooseMode(labels['Difference mode'])
  const comparison = ws.frameLocator('[data-difference] iframe[data-plugin=files]')
  const left = comparison.getByRole('combobox', { name: labels['Left file'] })
  const right = comparison.getByRole('combobox', { name: labels['Right file'] })
  await left.filter({ hasText: tabs[0].name }).waitFor()
  await left.click()
  await comparison.getByRole('option', { name: tabs[2].name, exact: true }).click()
  await left.filter({ hasText: tabs[2].name }).waitFor()
  await ws.getByRole('tab', { name: tabs[0].name, exact: true }).hover()
  await ws.getByRole('button', { name: labels['Close '] + tabs[0].name, exact: true }).click()
  await ws.getByRole('tab', { name: tabs[0].name, exact: true }).waitFor({ state: 'detached' })
  await ws.getByRole('button', { name: labels['Tab actions'], exact: true }).click()
  const otherTabs = ws.getByRole('menuitem', { name: labels['Close other tabs'], exact: true })
  assert.equal(await left.textContent(), tabs[2].name)
  assert.equal(await right.textContent(), tabs[1].name)
  assert.equal(await otherTabs.count(), 0)
  await page.keyboard.press('Escape')
  await ws.getByRole('menuitemcheckbox').first().waitFor({ state: 'hidden' })
  await left.waitFor()
  await chooseMode(labels['Tab mode'])
  await check(21)
  assert.deepEqual(errors, [])
})

test('Returning to tab mode selects an open file or shows the explorer root', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-return-tabs-'))
  const previous = process.env.HOME
  process.env.HOME = temp
  t.after(() => {
    if (previous === undefined) delete process.env.HOME
    else process.env.HOME = previous
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const { environment } = await import('../../../../packages/services/environment.mjs')
  const { serve } = await import('../../../../packages/server/index.mjs')
  const { hash } = await import('../../../../packages/services/files.mjs')
  const { saveLanguage } = await import('../../../../packages/services/language.mjs')
  saveLanguage('zh-CN')
  const browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  t.after(() => browser.close())
  for (const mode of ['canvas', 'difference', 'empty']) {
    const root = join(temp, mode)
    fs.mkdirSync(join(root, 'folder'), { recursive: true })
    fs.mkdirSync(join(root, 'demo.cx'))
    const directory = { name: 'folder', path: 'folder', dir: true, ext: '' }
    const project = { name: 'demo.cx', path: 'demo.cx', dir: true, ext: '.cx' }
    const files = ['first.md', 'folder/last.md'].map((path) => {
      const name = path.split('/').at(-1)
      fs.writeFileSync(join(root, path), '# ' + name)
      return { name, path, ext: '.md', dir: false }
    })
    const opts = { base: process.cwd(), root, home: join(temp, '.studio') }
    const folder = join(opts.home, 'cache', hash(opts.root))
    fs.mkdirSync(folder, { recursive: true })
    fs.writeFileSync(
      join(folder, 'state.json'),
      JSON.stringify({
        explorerMode: mode === 'empty' ? 'canvas' : mode,
        active: 'closed.md',
        tabs: mode === 'empty' ? [] : [
          files[0],
          ...(mode === 'canvas' ? [project] : []),
          directory,
          files[1],
        ],
        expanded: ['folder'],
      }),
    )
    const app = await serve(opts, environment(opts), 0, true)
    const page = await browser.newPage()
    page.setDefaultTimeout(10000)
    try {
      await page.goto(app.url + '/#explorer')
      const ws = page
        .frameLocator('[data-plugin="layout"]')
        .frameLocator('[data-plugin="explorer"][data-surface="page"]')
      const choose = async (name) => {
        await ws.getByRole('button', { name: labels['Tab actions'], exact: true }).click()
        await ws.getByRole('menuitemcheckbox', { name: labels[name], exact: true }).click()
      }
      const strip = ws.locator('.tabbar .tabs')
      const selected = (name) => strip.getByRole('tab', { name, selected: true, exact: true })
      if (mode !== 'empty') {
        await ws.locator(mode === 'canvas' ? '[data-file-canvas]' : '[data-difference]').waitFor()
        await ws.getByRole('treeitem', { name: 'last.md', exact: true }).waitFor()
        assert.equal(await ws.getByRole('treeitem', { selected: true }).count(), 0)
        assert.equal(await strip.getByRole('tab', { selected: true }).count(), 0)
        await choose('Tab mode')
        await selected('last.md').waitFor()
        await ws.getByRole('treeitem', { name: 'last.md', selected: true }).waitFor()
        await choose(mode === 'canvas' ? 'Canvas mode' : 'Difference mode')
        const surface = ws.locator(mode === 'canvas' ? '[data-file-canvas]' : '[data-difference]')
        await surface.waitFor()
        await strip.getByRole('tab', { name: 'last.md' }).hover()
        await strip.getByRole('button', { name: labels['Close '] + 'last.md', exact: true }).click()
        if (mode === 'difference') {
          await selected('first.md').waitFor()
          await ws.getByRole('treeitem', { name: 'first.md', selected: true }).waitFor()
          await page.reload()
          await selected('first.md').waitFor()
          await ws.getByRole('button', { name: labels['Tab actions'], exact: true }).click()
          const diff = ws.getByRole('menuitemcheckbox', { name: labels['Difference mode'] })
          await diff.waitFor()
          assert.equal(await diff.isDisabled(), true)
          await page.keyboard.press('Escape')
          await diff.waitFor({ state: 'hidden' })
          await strip.getByRole('tab', { name: 'folder', exact: true }).hover()
          await strip.getByRole('button', { name: labels['Close '] + 'folder', exact: true }).click()
        } else {
          await surface.waitFor()
        }
        await strip.getByRole('tab', { name: 'first.md' }).hover()
        await strip
          .getByRole('button', { name: labels['Close '] + 'first.md', exact: true })
          .click()
        if (mode === 'canvas') {
          await selected('folder').waitFor()
          await page.reload()
          await selected('folder').waitFor()
          for (const name of ['folder', 'demo.cx']) {
            await ws.getByRole('button', { name: labels['Tab actions'], exact: true }).click()
            const canvas = ws.getByRole('menuitemcheckbox', { name: labels['Canvas mode'] })
            await canvas.waitFor()
            assert.equal(await canvas.isDisabled(), true)
            await page.keyboard.press('Escape')
            await canvas.waitFor({ state: 'hidden' })
            await strip.getByRole('tab', { name, exact: true }).hover()
            await strip.getByRole('button', { name: labels['Close '] + name, exact: true }).click()
          }
        }
      }
      await selected(labels.Explorer).waitFor()
      await ws.locator('.shelf [data-tree-path="first.md"]').waitFor()
      assert.equal(await strip.getByRole('tab').count(), 1)
      await page.reload()
      await selected(labels.Explorer).waitFor()
      await ws.locator('.shelf [data-tree-path="first.md"]').waitFor()
      assert.equal(await ws.getByRole('treeitem', { selected: true }).count(), 0)
    } finally {
      await page.close()
      app.server.closeAllConnections()
      app.server.close()
    }
  }
})

test('Explorer opens files and refreshes changed folders without listing unrelated branches', async t => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-branches-'))
  const before = process.env.HOME
  process.env.HOME = temp
  t.after(() => {
    if (before === undefined) delete process.env.HOME
    else process.env.HOME = before
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const { environment } = await import('../../../../packages/services/environment.mjs')
  const { serve } = await import('../../../../packages/server/index.mjs')
  const { hash } = await import('../../../../packages/services/files.mjs')
  const root = join(temp, 'work')
  const opts = { base: process.cwd(), root, home: join(temp, '.studio') }
  for (const dir of ['other', 'target']) {
    fs.mkdirSync(join(root, dir), { recursive: true })
    fs.writeFileSync(join(root, dir, dir + '.md'), '# Example')
  }
  const cache = join(opts.home, 'cache', hash(root))
  fs.mkdirSync(cache, { recursive: true })
  fs.writeFileSync(join(cache, 'state.json'), JSON.stringify({ expanded: ['other'], sidebar: true }))
  const app = await serve(opts, environment(opts), 0, true)
  t.after(() => {
    app.server.closeAllConnections()
    app.server.close()
  })
  const browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  const listings = []
  let normalizations = 0
  page.on('request', request => {
    if (!request.url().endsWith('/api') || request.method() !== 'POST') return
    const body = request.postDataJSON()
    if (body?.op === 'list') listings.push(body.args.path)
    if (body?.op === 'execute' && body.args.command === 'normalize') normalizations++
  })
  await page.goto(app.url + '/#explorer')
  const ws = page.frameLocator('[data-plugin="layout"]').frameLocator('[data-plugin="explorer"][data-surface="page"]')
  const tree = ws.getByRole('tree')
  await tree.locator('[data-tree-path="other/other.md"]').waitFor()
  assert.ok(listings.includes('other'))
  // Keep the control branch untouched. A delayed watch notification for a file
  // created inside it would legitimately refresh that branch during the assertion.
  fs.writeFileSync(join(root, 'ready.md'), '# Ready')
  await tree.locator('[data-tree-path="ready.md"]').waitFor()
  listings.length = 0
  await tree.locator('[data-tree-path="target"]').click()
  await ws.locator('.shelf [data-tree-path="target/target.md"]').click()
  await ws.frameLocator('iframe[data-plugin="files"]:visible').getByRole('heading', { name: 'Example' }).waitFor()
  assert.equal(normalizations, 0)
  fs.writeFileSync(join(root, 'target', 'added.md'), '# Added\r\n')
  await tree.locator('[data-tree-path="target/added.md"]').waitFor()
  assert.ok(listings.includes('target'))
  assert.ok(!listings.includes('other'), JSON.stringify(listings))
  await tree.locator('[data-tree-path="target/added.md"]').click()
  await ws.frameLocator('iframe[data-plugin="files"]:visible').getByRole('heading', { name: 'Added' }).waitFor()
  assert.ok(normalizations > 0)
  const retained = await ws.locator('iframe[data-plugin="files"]:visible').elementHandle()
  await tree.locator('[data-tree-path="other"]').click()
  await ws.locator('.shelf [data-tree-path="other/other.md"]').waitFor()
  await ws.getByRole('tab', { name: 'added.md' }).click()
  await retained.waitForElementState('visible')
  // An unchanged row must still use the current selection and tab list.
  await tree.locator('[data-tree-path="other/other.md"]').click()
  await ws.getByRole('tab', { name: 'other.md', selected: true }).waitFor()
  await ws.getByRole('tab', { name: 'added.md' }).waitFor()
  await ws.getByRole('tab', { name: 'target.md' }).waitFor()
})
