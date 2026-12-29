import { isolateStorage } from '../fixtures/storage-env.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

for (const standalone of [false, true])
  test(
    standalone
      ? 'UX works with Documents disabled'
      : 'UX and AX open independent windows and boards',
    async (t) => {
      const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'ux-browser-'))
      const before = process.env.HOME
      process.env.HOME = temp
      isolateStorage(t)
      t.after(() => {
        process.env.HOME = before
        fs.rmSync(temp, { recursive: true, force: true })
      })
      const root = join(temp, 'work')
      const project = join(root, 'Example.ux')
      fs.mkdirSync(root, { recursive: true })
      const file = join(project, 'index.json')
      assert.ok(!fs.existsSync(join(root, '.studio')))
      fs.cpSync('examples/multilingual.ax', join(root, 'Other.ax'), { recursive: true })
      fs.cpSync('examples/forma.ux', join(root, 'Forma.ux'), { recursive: true })
      // Keep pointer targets in the test viewport regardless of the example's saved layout.
      const fixture = join(root, 'Forma.ux/index.json')
      const layout = JSON.parse(fs.readFileSync(fixture, 'utf8'))
      for (const [i, node] of layout.canvas.nodes.entries()) {
        if (i >= 1 && i <= 5) Object.assign(node, { x: 32 + (i - 1) * 440, y: 32 })
      }
      if (standalone) layout.canvas.lines = []
      const expectedLines = layout.canvas.lines.length
      fs.writeFileSync(fixture, JSON.stringify(layout))
      const { environment } = await import('../../packages/services/environment.mjs')
      const { serve } = await import('../../packages/server/index.mjs')
      const opts = { base: process.cwd(), root, home: join(root, '.studio') }
      const env = environment(opts)
      if (standalone) {
        env.toggle('plugin', 'document', false)
        assert.equal(env.inspect().find((p) => p.id === 'document').active, false)
      }
      const app = await serve(opts, env, 0, true)
      t.after(() => {
        app.server.closeAllConnections()
        app.server.close()
      })
      const browser = await chromium.launch(
        process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
      )
      t.after(() => browser.close())
      const page = await browser.newPage({
        locale: 'en-US',
        viewport: { width: 1650, height: 900 },
      })
      page.setDefaultTimeout(15000)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(app.url + '/#explorer')
      const shell = page.frameLocator('[data-plugin="layout"]')
      const overlay = shell.frameLocator('[data-plugin="ux"][data-surface="overlay"]')
      const ws = page
        .frameLocator('[data-plugin="layout"]')
        .frameLocator('[data-plugin="explorer"][data-surface="page"]')
      await ws.getByRole('button', { name: 'Folder actions', exact: true }).click()
      await ws.getByText('New file', { exact: true }).click()
      const dialog = ws.getByRole('dialog')
      await dialog.getByRole('combobox', { name: 'File type' }).click()
      await ws.getByRole('option', { name: /UX · .ux/ }).click()
      await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Example')
      await dialog.getByRole('button', { name: 'Create', exact: true }).click()
      await dialog.waitFor({ state: 'hidden' })
      const ux = ws.frameLocator('[data-plugin="ux"][data-surface="page"]:visible')
      const win = ux.locator('[data-note="0"]')
      const fileView = win.frameLocator('[data-plugin="files"]')
      const button = (name) => ux.getByRole('button', { name, exact: true })
      const tab = (name) => ux.getByRole('tab', { name, exact: true })
      await ux.locator('[data-note="1"]').getByRole('button', { name: 'Play from here' }).waitFor()
      await fileView.getByRole('button', { name: 'Edit', exact: true }).waitFor()
      if (standalone)
        await fileView
          .frameLocator('[data-plugin="ux"]')
          .frameLocator('iframe.plugin-frame[sandbox~="allow-scripts"]:visible')
          .getByRole('heading', { name: 'UX', exact: true })
          .waitFor({ timeout: 45000 })
      const grip = win.locator('[data-resize]')
      await grip.waitFor()
      const bounds = await grip.boundingBox()
      const saveFor = (name) =>
        page.waitForResponse(
          (r) =>
            r.url().endsWith('/api') &&
            r.request().postDataJSON()?.op === 'save' &&
            r.request().postDataJSON()?.args?.path === 'Example.ux/' + name,
        )
      const resized = saveFor('index.json')
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
      await page.mouse.down()
      await page.mouse.move(bounds.x + 64, bounds.y + 60, { steps: 6 })
      await page.mouse.up()
      assert.ok((await resized).ok())
      assert.ok(JSON.parse(fs.readFileSync(file)).canvas.nodes[0].width > 520)
      await fileView.getByRole('button', { name: 'Edit', exact: true }).click()
      await fileView.locator('.monaco-editor textarea.inputarea, textarea.editor').first().focus()
      const edited = saveFor('theme.mdx')
      await page.keyboard.press('Home')
      await page.keyboard.insertText('Review ')
      assert.ok((await edited).ok())
      assert.match(fs.readFileSync(join(project, 'theme.mdx'), 'utf8'), /Review /)
      await fileView.getByRole('button', { name: 'Preview', exact: true }).click()
      await button('Maximize window').click()
      await button('Restore window').click()
      await win.getByRole('button', { name: 'Remove from canvas' }).waitFor()
      assert.equal(await button('Preview').count(), 0)
      assert.equal(await button('Fit all').count(), 0)
      await button('Arrange windows').click()
      await ux.getByRole('menuitem', { name: 'Fit all' }).click()
      const beforeBoard = JSON.parse(fs.readFileSync(file))
      assert.deepEqual(fs.readdirSync(project).sort(), ['index.json', 'index.mdx', 'theme.mdx'])
      await tab('Board').click()
      await ux.getByPlaceholder('Task title').fill('Review')
      await button('Add task').click()
      const task = ux.locator('.task').filter({ hasText: 'Review' })
      await task.waitFor()
      await task.dragTo(ux.locator('.lane').nth(1))
      await ux.locator('.lane').nth(1).getByText('Review').waitFor()
      assert.equal(JSON.parse(fs.readFileSync(file)).board.cards[0].column, 'in-progress')
      assert.deepEqual(JSON.parse(fs.readFileSync(file)).canvas, beforeBoard.canvas)
      assert.deepEqual(JSON.parse(fs.readFileSync(file)).project, beforeBoard.project)
      await tab('Canvas').click()
      await win.waitFor()
      await button('Folder actions').click()
      await ux.getByRole('menuitem', { name: 'New page' }).click()
      await shell.getByRole('textbox', { name: 'File name' }).fill('review')
      await shell.getByRole('button', { name: 'Create', exact: true }).click()
      for (const name of ['index.mdx', 'theme.mdx', 'index.json']) {
        await ux
          .getByRole('treeitem', { name, exact: true })
          .locator('.tree-name')
          .click({ button: 'right' })
        for (const action of ['Delete', 'Cut'])
          assert(await ux.getByRole('menuitem', { name: action, exact: true }).isDisabled())
        await page.keyboard.press('Escape')
      }
      await ux
        .getByRole('treeitem', { name: 'review.mdx', exact: true })
        .locator('.tree-name')
        .click({ button: 'right' })
      await ux.getByRole('menuitem', { name: 'Properties', exact: true }).click()
      await overlay.getByRole('dialog').waitFor()
      assert.equal(await ux.getByRole('dialog').count(), 0)
      await page.keyboard.press('Escape')
      await overlay.getByRole('dialog').waitFor({ state: 'hidden' })
      const created = ux.locator('[data-note="2"]')
      await created.getByText('No page image', { exact: true }).waitFor()
      await created.getByRole('button', { name: 'Page version' }).click()
      if (standalone) {
        const review = join(project, 'review.mdx')
        const latest = fs.readFileSync(review, 'utf8') + '\nConcurrent edit\n'
        await page.route(
          '**/upload?*',
          async (route) => {
            fs.writeFileSync(review, latest)
            await route.continue()
          },
          { times: 1 },
        )
        const failed = page.waitForEvent('filechooser')
        await ux.getByRole('menuitem', { name: 'Import new version' }).click()
        await (await failed).setFiles('examples/forma.ux/asset/home.png')
        for (let i = 0; i < 100; i++) {
          if (
            fs.readFileSync(review, 'utf8') === latest &&
            fs.readdirSync(join(project, 'asset')).length === 0 &&
            (await created.getByRole('button', { name: 'Edit', exact: true }).isEnabled())
          )
            break
          await page.waitForTimeout(100)
        }
        assert.equal(fs.readFileSync(review, 'utf8'), latest)
        assert.deepEqual(fs.readdirSync(join(project, 'asset')), [])
        await created.getByRole('button', { name: 'Page version' }).click()
      }
      const chooser = page.waitForEvent('filechooser')
      await ux.getByRole('menuitem', { name: 'Import new version' }).click()
      await (await chooser).setFiles('examples/forma.ux/asset/home.png')
      await created.locator('img[alt="review.mdx"]').waitFor()
      assert.equal(fs.readdirSync(join(project, 'asset')).length, 1)
      const fits = async () =>
        created.evaluate((el) => {
          const image = el.querySelector('img')
          const parent = image?.parentElement?.parentElement
          return (
            !!image?.naturalWidth &&
            Math.abs(parent.clientHeight - image.offsetHeight) <= 2 &&
            Math.abs(
              (image.clientWidth * image.naturalHeight) / image.naturalWidth - image.clientHeight,
            ) < 1
          )
        })
      const waitFit = async () => {
        for (let i = 0; i < 50; i++) {
          if (await fits()) return
          await new Promise((resolve) => setTimeout(resolve, 100))
        }
        assert.fail('The image must fit the window without clipping')
      }
      await waitFit()
      if (standalone) {
        const imagePath = join(project, 'asset', fs.readdirSync(join(project, 'asset'))[0])
        const playHere = created.getByRole('button', { name: 'Play from here' })
        fs.writeFileSync(imagePath, 'invalid image')
        await created.getByText('Cannot read image', { exact: true }).waitFor()
        assert(await playHere.isDisabled())
        fs.copyFileSync('examples/forma.ux/asset/home.png', imagePath)
        await created.locator('img').waitFor()
        await waitFit()
        assert(await playHere.isEnabled())
      }
      const chrome = async (window, body) => {
        const metrics = (el) => {
          const css = getComputedStyle(el)
          return [
            el.offsetHeight,
            css.fontWeight,
            css.fontSize,
            css.paddingLeft,
            css.borderTopWidth,
            css.backgroundColor,
          ]
        }
        await window.locator('header .window-grip').waitFor()
        return Promise.all([
          window.locator('header .window-grip').evaluate(metrics),
          body.locator('.bar > b').first().evaluate(metrics),
          body.locator('footer').first().evaluate(metrics),
        ])
      }
      const pageChrome = await chrome(created, created)
      assert.deepEqual(pageChrome, await chrome(win, fileView))
      await created.locator('footer').getByText('MDX', { exact: true }).waitFor()
      assert.equal(await created.locator('iframe').count(), 0)
      await created.getByRole('button', { name: 'Edit', exact: true }).click()
      const editor = created.frameLocator('[data-plugin="files"]')
      await editor.locator('.monaco-editor textarea.inputarea, textarea.editor').first().focus()
      assert.equal(await ux.getByRole('dialog').count(), 0)
      const savedPage = saveFor('review.mdx')
      await page.keyboard.press('Home')
      await page.keyboard.insertText('Updated ')
      assert.ok((await savedPage).ok())
      assert.match(fs.readFileSync(join(project, 'review.mdx'), 'utf8'), /Updated /)
      const preview = editor.getByRole('button', { name: 'Preview', exact: true })
      await editor.locator('button[aria-label="Preview"]:enabled').waitFor()
      if (standalone) {
        // Convert the editor's CSS pixels to the scaled canvas viewport.
        const frameBounds = await created.locator('iframe').boundingBox()
        const center = await preview.evaluate((button) => {
          const rect = button.getBoundingClientRect()
          return {
            x: (rect.left + rect.width / 2) / innerWidth,
            y: (rect.top + rect.height / 2) / innerHeight,
          }
        })
        await page.mouse.click(
          frameBounds.x + center.x * frameBounds.width,
          frameBounds.y + center.y * frameBounds.height,
        )
      } else await preview.press('Enter')
      await created.locator('img[alt="review.mdx"]').waitFor()
      assert.equal(await created.locator('iframe').count(), 0)
      await waitFit()
      const firstHeight = (await created.boundingBox()).height
      await created.getByRole('button', { name: 'Page version' }).click()
      const secondChooser = page.waitForEvent('filechooser')
      await ux.getByRole('menuitem', { name: 'Import new version' }).click()
      await (await secondChooser).setFiles('examples/forma.ux/asset/sheet.png')
      await created.getByText('v2', { exact: true }).waitFor()
      await waitFit()
      assert((await created.boundingBox()).height < firstHeight)
      await ux.locator('.board-world[aria-busy="false"]').waitFor()
      await ux
        .getByRole('treeitem', { name: 'review.mdx', exact: true })
        .locator('.tree-name')
        .click({ button: 'right' })
      await ux.getByRole('menuitem', { name: 'Rename', exact: true }).click()
      await shell.getByRole('textbox', { name: 'File name' }).fill('details')
      await shell.getByRole('button', { name: 'Rename', exact: true }).click()
      await created.locator('img[alt="details.mdx"]').waitFor()
      assert.equal(JSON.parse(fs.readFileSync(file)).canvas.nodes[2].props.src, './details.mdx')
      await ux.locator('.board-world[aria-busy="false"]').waitFor()
      if (!standalone) {
        await ws
          .getByRole('treeitem', { name: 'Other.ax', exact: true })
          .locator('.tree-name')
          .click()
        await ws
          .frameLocator('[data-plugin="document"][data-surface="page"]:visible')
          .locator('.board-world')
          .waitFor()
      }
      if (!standalone) {
        const ax = ws.frameLocator('[data-plugin="document"][data-surface="page"]:visible')
        await ax.getByRole('button', { name: 'Restore window' }).click()
        const axWindow = ax.locator('[data-note]:visible').first()
        assert.deepEqual(
          pageChrome,
          await chrome(axWindow, axWindow.frameLocator('[data-plugin="files"]')),
        )
        await ax.getByRole('button', { name: 'Folder actions' }).click()
        await ax.getByRole('menuitem', { name: 'Add language version' }).click()
        await ax.getByRole('combobox', { name: 'Language', exact: true }).click()
        await ax.getByRole('option', { name: 'Japanese', exact: true }).click()
        await ax.getByRole('button', { name: 'Create', exact: true }).click()
        await ax.getByRole('treeitem', { name: 'index-ja.mdx' }).waitFor()
        assert.equal(
          fs.readFileSync(join(root, 'Other.ax/index-ja.mdx'), 'utf8'),
          fs.readFileSync(join(root, 'Other.ax/index.mdx'), 'utf8'),
        )
      }
      await ws
        .getByRole('treeitem', { name: 'Forma.ux', exact: true })
        .locator('.tree-name')
        .click()
      const home = ux.locator('[data-ux-page="index.mdx"]')
      await home.locator('img').waitFor()
      const frame = ux.locator('[data-note="1"]')
      assert.equal(await frame.getByRole('button', { name: 'Maximize window' }).count(), 0)
      await ux
        .getByRole('treeitem', { name: 'lamp.mdx', exact: true })
        .locator('.tree-name')
        .click({ button: 'right' })
      await ux.getByRole('menuitem', { name: 'Delete', exact: true }).click()
      await page
        .frameLocator('[data-plugin="layout"]')
        .locator('.toast')
        .filter({ hasText: /Remove references first.*index.mdx/ })
        .waitFor()
      assert(fs.existsSync(join(root, 'Forma.ux/lamp.mdx')))
      const checkLines = async () => {
        assert.equal(await ux.locator('[data-line]').count(), expectedLines)
        assert.equal(await ux.locator('[data-line-body]').count(), expectedLines)
        if (expectedLines) {
          const arrow = ux.locator('[data-line="right"]').first()
          assert.equal(await arrow.getAttribute('stroke'), '#A1A1AA')
          assert.equal(await arrow.getAttribute('stroke-width'), '1')
          assert.equal(
            await arrow.locator('path[transform]').getAttribute('d'),
            'M-6 -3 L0 0 L-6 3',
          )
          assert.equal(await arrow.locator('[data-line-body]').getAttribute('stroke-width'), '12')
        }
      }
      await checkLines()
      const shop = home.getByRole('button', { name: 'Shop the lamp' })
      assert.equal(await shop.innerText(), '')
      await frame.getByRole('button', { name: 'Show hotspots' }).click()
      assert.equal(await shop.innerText(), 'lamp.mdx')
      await frame.getByRole('button', { name: 'Hide hotspots' }).click()
      assert.deepEqual(await ux.getByRole('tab').allInnerTexts(), ['Canvas', 'Board', 'Play'])
      const homeBefore = await home.boundingBox()
      await tab('Play').click()
      const player = ux.locator('[data-player="index.mdx"]')
      await player.getByRole('button', { name: 'Shop the lamp' }).waitFor()
      assert.equal(await player.getAttribute('data-version'), 'v3')
      assert.equal(await ux.locator('.board-world').count(), 0)
      assert.equal(await player.getByRole('button', { name: 'Shop the lamp' }).innerText(), '')
      await button('Show hotspots').click()
      await player.evaluate((el) => {
        el.style.maxHeight = '300px'
        el.scrollTop = 120
      })
      const scroll = await player.evaluate((el) => el.scrollTop)
      assert(scroll > 0)
      await player.getByRole('button', { name: 'Shop the lamp' }).evaluate((el) => el.click())
      await ux.locator('[data-player="lamp.mdx"]').waitFor()
      await button('Back').click()
      await player.waitFor()
      assert.equal(await player.evaluate((el) => el.scrollTop), scroll)
      await player.evaluate((el) => el.style.removeProperty('max-height'))
      await button('Full screen').click()
      await button('Exit full screen').click()
      await tab('Canvas').click()
      await home.locator('img').waitFor()
      const returned = await home.boundingBox()
      assert.equal(returned.x, homeBefore.x)
      assert.equal(returned.width, homeBefore.width)
      assert.equal(await frame.getByRole('button', { name: 'Page version' }).innerText(), 'v3')
      await checkLines()
      await frame.getByRole('button', { name: 'Page version' }).click()
      await ux.getByRole('menuitemcheckbox', { name: 'v1', exact: true }).click()
      await home.getByRole('button', { name: 'Tangerine card' }).waitFor()
      await checkLines()
      await frame.getByRole('button', { name: 'Draw hotspot' }).click()
      const image = await home.locator('img').boundingBox()
      await page.mouse.move(image.x + image.width * 0.2, image.y + image.height * 0.4)
      await page.mouse.down()
      await page.mouse.move(image.x + image.width * 0.32, image.y + image.height * 0.5, {
        steps: 3,
      })
      await page.mouse.up()
      const modal = overlay.getByRole('dialog')
      assert.equal(await ux.getByRole('dialog').count(), 0)
      await modal.getByText(/Overlapping hotspot.*lamp.mdx/).waitFor()
      await modal.getByRole('button', { name: 'Save', exact: true }).click()
      await modal.waitFor({ state: 'hidden' })
      const { parsePage } = await import('../../plugins/ux/src/page.ts')
      const doc = parsePage(fs.readFileSync(join(root, 'Forma.ux/index.mdx'), 'utf8'))
      assert.deepEqual(
        doc.versions.map((v) => v.hotspots.length),
        [5, 3, 3],
      )
      await frame.getByRole('button', { name: 'Show hotspots' }).click()
      await checkLines()
      const added = home.locator('[data-hotspot="4"]')
      await added.click()
      if (standalone) {
        const sourcePath = join(root, 'Forma.ux/index.mdx')
        const before = fs.readFileSync(sourcePath, 'utf8')
        fs.writeFileSync(sourcePath, before + '\nConcurrent revision\n')
        await modal.getByText('File changed. Try again.', { exact: true }).waitFor()
        assert(await modal.getByRole('button', { name: 'Delete', exact: true }).isDisabled())
        assert(await modal.getByRole('button', { name: 'Save', exact: true }).isDisabled())
        await modal.getByRole('button', { name: 'Cancel', exact: true }).click()
        await modal.waitFor({ state: 'hidden' })
        await added.click()
      }
      await modal.getByRole('button', { name: 'Delete', exact: true }).click()
      await modal.waitFor({ state: 'hidden' })
      await added.waitFor({ state: 'detached' })
      await checkLines()
      assert.equal(
        parsePage(fs.readFileSync(join(root, 'Forma.ux/index.mdx'), 'utf8')).versions[0].hotspots
          .length,
        4,
      )
      await frame.getByRole('button', { name: 'Hide hotspots' }).click()
      const jumpTarget = ux.locator('[data-ux-page="lamp.mdx"]')
      const beforeJump = await jumpTarget.evaluate((el) => el.getBoundingClientRect().left)
      await home.getByRole('button', { name: 'Tangerine card' }).click()
      await jumpTarget.evaluate(
        (el, left) =>
          new Promise((resolve, reject) => {
            const until = performance.now() + 3000
            function moved() {
              if (Math.abs(el.getBoundingClientRect().left - left) > 1) resolve(true)
              else if (performance.now() > until) reject(Error('Target page did not move'))
              else requestAnimationFrame(moved)
            }
            moved()
          }),
        beforeJump,
      )
      await ux.locator('[data-ux-page="lamp.mdx"]').waitFor()
      await frame.getByRole('button', { name: 'Play from here' }).click()
      await player.getByRole('button', { name: 'Tangerine card' }).waitFor()
      assert.equal(await player.getAttribute('data-version'), 'v1')
      await button('Restart from home').click()
      await player.getByRole('button', { name: 'Shop the lamp' }).waitFor()
      assert.equal(await player.getAttribute('data-version'), 'v3')
      for (const [label, destination] of [
        ['Shop the lamp', 'lamp'],
        ['Add to bag', 'bag'],
        ['Checkout', 'checkout'],
        ['Place order', 'receipt'],
        ['Back to shop', 'index'],
        ['Open empty bag', 'empty'],
      ]) {
        await ux.locator('[data-player]').getByRole('button', { name: label, exact: true }).click()
        await ux.locator('[data-player="' + destination + '.mdx"] img').waitFor()
      }
      assert.deepEqual(errors, [])
    },
  )
