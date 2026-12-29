import { submitResource } from '../fixtures/submit-resource.mjs'
import chineseLabels from '../../languages/zh-CN/messages.json' with { type: 'json' }
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

test('Verify viewer modes, mapping changes during save, project creation and mind maps', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-create-'))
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
  fs.writeFileSync(join(root, 'Sample.unlisted'), 'Original')
  fs.writeFileSync(join(root, 'Binary.unlisted'), Buffer.from([0, 1, 2]))
  fs.mkdirSync(join(root, 'Bundle.ax'))
  fs.writeFileSync(join(root, 'Bundle.ax', 'index.mdx'), '# Bundle')
  fs.writeFileSync(join(root, 'Bundle.ax', 'Child.unlisted'), 'Before')
  fs.writeFileSync(join(root, 'Unopened.md'), '# Unopened')
  fs.writeFileSync(join(root, 'Other.md'), '# Other')
  fs.writeFileSync(join(root, 'Doc.md'), '# Example')
  fs.writeFileSync(join(root,'Large.txt'),'hello world\r\n'.repeat(335000))
  fs.writeFileSync(join(root, 'Alpha.txt'), 'Test\nNext')
  fs.writeFileSync(join(root, 'Test.html'), '<p>Test</p>')
  fs.writeFileSync(
    join(root, 'Image.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>',
  )
  const opts = { base: process.cwd(), root, home: join(root, '.studio') }
  const env = environment(opts)
  const app = await serve(opts, env, 0, true)
  try {
    const browser = await chromium.launch(
      process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
    )
    try {
      const page = await browser.newPage()
      page.setDefaultTimeout(10000)
      const waitForState = (key, matches) =>
        page.waitForResponse((response) => {
          if (!response.url().endsWith('/api') || !response.ok()) return false
          const { op, args } = response.request().postDataJSON() ?? {}
          return op === 'state' && args.key === key && matches(args.value)
        })
      await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}}))
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(app.url + '/#explorer')
      const layout = page.frameLocator('[data-plugin="layout"]')
      const ws = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]')
      const view = ws.frameLocator('iframe[data-plugin="files"][data-surface="page"]:visible')
      const editorScripts = []
      const trackEditor = request => {
        if (new URL(request.url()).pathname === '/monaco/monaco.js') editorScripts.push(request.url())
      }
      page.on('request', trackEditor)
      await ws.locator('[data-tree-path="Large.txt"].tree-name').click()
      await view.getByLabel('Text segment').evaluate(el=>{
        const text=el.firstChild
        getSelection().setBaseAndExtent(text,13,text,16)
      })
      await view.locator('footer').getByRole('button',{name:'Copy AI instructions'}).click()
      assert.equal(await view.locator('footer').evaluate(()=>window.copied),'studio://file'+root+'/Large.txt#L2C2-L2C5\nstudio extension skill studio')
      page.off('request', trackEditor)
      assert.equal(editorScripts.length, 0, 'A read-only segment should not load Monaco')
      await ws.getByRole('button',{name:'Close Large.txt',exact:true}).click()
      const bundle = ws.locator('[data-tree-path="Bundle.ax"].tree-name')
      await bundle.waitFor()
      assert.equal(await ws.getByRole('treeitem', { name: 'Bundle.ax', exact: true }).getAttribute('aria-expanded'), null)
      await bundle.click({ button: 'right' })
      await ws.getByText('Copy AI instructions',{exact:true}).click()
      assert.equal(await bundle.evaluate(()=>window.copied),'studio://document'+root+'/Bundle.ax\nstudio extension skill studio')
      await bundle.click({button:'right'})
      await ws.getByText('New page',{exact:true}).click()
      const overlay = layout.frameLocator('iframe[data-plugin="document"][data-surface="overlay"]')
      await overlay.getByRole('textbox',{name:'Name'}).fill('Example')
      await overlay.getByRole('button',{name:'Create',exact:true}).click()
      await overlay.getByRole('dialog').waitFor({state:'hidden'})
      assert.equal(fs.readFileSync(join(root,'Bundle.ax','Example.mdx'),'utf8'),'# Example\n')
      await bundle.click({button:'right'})
      await ws.getByText('Open as folder', { exact: true }).click()
      await ws.locator('.shelf').getByText('index.mdx', { exact: true }).waitFor()
      assert.equal(await ws.locator('[role="tree"] [data-tree-path="Bundle.ax/index.mdx"]').count(), 0)
      const basic = ws.getByRole('textbox', { name: 'Text content' })
      const saveBasic = ws.getByRole('button', { name: 'Save', exact: true })
      await ws.locator('.shelf').getByText('Child.unlisted', { exact: true }).click()
      await basic.fill('Child draft')
      await ws.getByRole('tab', { name: /Child.unlisted.*•/ }).waitFor()
      assert.equal(await ws.getByRole('tab', { name: 'Bundle.ax', exact: true }).count(), 1)
      await ws.getByRole('button', { name: 'Close Bundle.ax', exact: true }).click()
      await ws.getByRole('tab', { name: /Bundle.ax/ }).waitFor({ state: 'hidden' })
      await ws.getByRole('tab', { name: /Child.unlisted.*•/ }).waitFor()
      await saveBasic.click()
      await ws.getByRole('tab', { name: 'Child.unlisted', exact: true }).waitFor()
      assert.equal(fs.readFileSync(join(root, 'Bundle.ax', 'Child.unlisted'), 'utf8'), 'Child draft')
      await ws.getByRole('button', { name: 'Close Child.unlisted', exact: true }).click()
      await ws.getByRole('tab', { name: /Child.unlisted/ }).waitFor({state:'hidden'})
      await ws.locator('[data-tree-path="Binary.unlisted"].tree-name').click()
      await ws.getByText('Binary file', { exact: true }).waitFor()
      await ws.locator('[data-tree-path="Sample.unlisted"].tree-name').click()
      await basic.waitFor()
      fs.writeFileSync(join(root, 'Sample.unlisted'), 'Changed externally')
      await basic.evaluate(async (el) => {
        const deadline = performance.now() + 8000
        while (el.value !== 'Changed externally') {
          if (performance.now() > deadline) throw Error('File refresh timed out')
          await new Promise(requestAnimationFrame)
        }
      })
      await basic.fill('Saved by explorer')
      const savedBasic = page.waitForResponse((response) =>
        response.url().endsWith('/api') && response.request().postDataJSON()?.op === 'save',
      )
      await ws.getByRole('button', { name: 'Save', exact: true }).click()
      assert((await savedBasic).ok())
      assert.equal(fs.readFileSync(join(root, 'Sample.unlisted'), 'utf8'), 'Saved by explorer')
      assert.equal(await basic.inputValue(), 'Saved by explorer')
      await ws.getByRole('tab', { name: 'Sample.unlisted', exact: true }).waitFor()
      await basic.fill('Do not overwrite')
      fs.writeFileSync(join(root, 'Sample.unlisted'), 'New external version')
      const conflict = page.waitForResponse((response) =>
        response.url().endsWith('/api') && response.request().postDataJSON()?.op === 'save',
      )
      await saveBasic.click()
      assert(!(await conflict).ok())
      assert.equal(await basic.inputValue(), 'Do not overwrite')
      assert.equal(fs.readFileSync(join(root, 'Sample.unlisted'), 'utf8'), 'New external version')
      await ws.getByRole('button', { name: 'Close Sample.unlisted', exact: true }).click()
      const discarded = waitForState('tabs', tabs => Array.isArray(tabs) &&
        tabs.some(tab=>tab.path==='Binary.unlisted') && !tabs.some(tab=>tab.path==='Sample.unlisted'))
      await layout.getByRole('button', { name: 'Discard and close', exact: true }).click()
      await discarded
      await layout.getByRole('alertdialog').waitFor({state:'hidden'})
      await ws.getByRole('tab', { name: /Sample.unlisted/ }).waitFor({state:'hidden'})
      await ws.getByRole('tab', {name:'Binary.unlisted',exact:true,selected:true}).waitFor()
      await ws.getByRole('button', { name: 'Close Binary.unlisted', exact: true }).click()
      await ws.getByRole('tab', { name: /Binary.unlisted/ }).waitFor({state:'hidden'})
      const alpha = ws.locator('[data-tree-path="Alpha.txt"].tree-name')
      await alpha.press('Space')
      const peek = ws.getByRole('dialog')
      await peek.getByRole('button', { name: 'Next file' }).click()
      await peek.getByRole('button', { name: 'Previous file' }).click()
      await peek.getByRole('button', { name: 'Close', exact: true }).click()
      assert.equal(await ws.getByRole('tab', { name: 'Alpha.txt' }).count(), 0)
      for (const name of ['Alpha.txt', 'Image.svg', 'Test.html', 'Other.md', 'Doc.md']) {
        const file = ws.getByRole('treeitem', { name, exact: true }).locator('.tree-name')
        await file.click({ button: 'right' })
        await ws.getByText('Copy address', { exact: true }).waitFor()
        assert.ok(await ws.getByText('Open with', { exact: true }).count() <= 1)
        await page.keyboard.press('Escape')
        await file.click()
        await view.getByText(name, { exact: true }).first().waitFor()
        if (name === 'Alpha.txt') {
          const status = view.locator('footer')
          await status.getByRole('button',{name:'Copy AI instructions'}).click()
          assert.equal(await status.evaluate(()=>window.copied),'studio://file'+root+'/Alpha.txt\nstudio extension skill studio')
          await view.locator('.monaco-editor .view-lines, textarea.editor').first().click()
          await page.keyboard.press('ControlOrMeta+A')
          await view.getByRole('button',{name:'Copy selection AI instructions'}).click()
          assert.equal(await status.evaluate(()=>window.copied),'studio://file'+root+'/Alpha.txt#L1-L2\nstudio extension skill studio')
          await view.locator('.monaco-editor .view-lines, textarea.editor').first().click()
          await page.keyboard.press('ControlOrMeta+A')
          await page.keyboard.press('ArrowLeft')
          await page.keyboard.press('ArrowRight')
          await page.keyboard.press('Shift+ArrowRight')
          await status.getByText(/L1:2/).waitFor()
          await status.getByRole('button',{name:'Copy AI instructions'}).click()
          assert.equal(await status.evaluate(()=>window.copied),'studio://file'+root+'/Alpha.txt#L1C2-L1C3\nstudio extension skill studio')
          const tab = await ws.locator('.tabbar .tab').first().boundingBox()
          const title = await view.locator('.bar > b').first().boundingBox()
          assert.equal(title.x, tab.x)
        }
        const first = name === 'Alpha.txt' ? 'Preview' : 'Edit'
        const other = first === 'Edit' ? 'Preview' : 'Edit'
        const mode = (label) => view.getByRole('button', { name: label, exact: true })
        await mode(first).click()
        await mode(other).waitFor()
        assert.equal(await mode(first).count(), 0)
        assert.equal(await mode('Open with').count(), 0)
        await mode(other).click()
        await mode(first).waitFor()
      }
      const checkSelection = async (count) => {
        const tabs = ws.locator('.tabbar .tabs')
        assert.equal(await tabs.locator('[data-active=true]').count(), count)
        assert.equal(await tabs.getByRole('tab', { selected: true }).count(), count)
      }
      const checkTreeSelection = async (count) => {
        const tree = ws.getByRole('tree')
        await tree.getByRole('treeitem', { name: 'Doc.md', exact: true }).waitFor()
        assert.equal(await tree.locator('[data-selected=true]').count(), count)
        assert.equal(await tree.getByRole('treeitem', { selected: true }).count(), count)
      }
      const chooseMode = async (name) => {
        await ws.getByRole('button', { name: 'Tab actions', exact: true }).click()
        await ws.getByRole('menuitemcheckbox', { name, exact: true }).click()
      }
      assert.equal(await ws.getByRole('button', { name: 'Canvas mode', exact: true }).count(), 0)
      await chooseMode('Canvas mode')
      const canvas = ws.locator('[data-file-canvas]')
      await canvas.locator('[data-card]').nth(4).waitFor()
      await checkSelection(0)
      await checkTreeSelection(0)
      assert.equal(await canvas.locator('[data-card]').count(), 5)
      assert.equal(await canvas.getByText('Highlight differences').count(), 0)
      const header = canvas.locator('[data-card="Doc.md"] .window-grip')
      const card = canvas.locator('[data-card="Doc.md"]')
      const editor = card.frameLocator('iframe[data-plugin=files]')
      await editor.getByRole('heading', { name: 'Example', exact: true }).waitFor()
      await header.waitFor()
      const world = canvas.locator('.board-world')
      const checkCentered = async () => {
        await canvas.getByRole('button', { name: '100%' }).waitFor()
        const offset = await world.evaluate((el) => {
          const area = el.getBoundingClientRect()
          const rects = Array.from(el.querySelectorAll('[data-card]'), (node) =>
            node.getBoundingClientRect(),
          )
          return ['x', 'y'].map((axis) => {
            const dimension = axis === 'x' ? 'width' : 'height'
            const min = Math.min(...rects.map((r) => r[axis]))
            const max = Math.max(...rects.map((r) => r[axis] + r[dimension]))
            return (min + max) / 2 - area[axis] - area[dimension] / 2
          })
        })
        assert(
          offset.every((d) => Math.abs(d) < 1),
          JSON.stringify(offset),
        )
      }
      await checkCentered()
      const originalWindow = await card.boundingBox()
      await card.getByRole('button', { name: 'Maximize window' }).click()
      await card.getByRole('button', { name: 'Restore window' }).waitFor()
      assert.equal((await card.boundingBox()).width, (await world.boundingBox()).width)
      assert.equal(await canvas.locator('[data-card]:visible').count(), 1)
      await card.getByRole('button', { name: 'Restore window' }).click()
      assert.deepEqual(await card.boundingBox(), originalWindow)
      const start = await header.boundingBox()
      await page.mouse.move(start.x + 10, start.y + 10)
      await page.mouse.down()
      await page.mouse.move(start.x + 50, start.y + 30, { steps: 4 })
      await page.mouse.up()
      assert((await header.boundingBox()).x > start.x + 30)
      const persistedCanvas = waitForState(
        'explorerCanvas',
        (value) => value.view.z === 0.75 && value.windows.some((row) => row.path === 'Doc.md'),
      )
      await canvas.getByRole('button', { name: 'Zoom out on canvas' }).click()
      await persistedCanvas
      const moved = await card.boundingBox()
      await page.reload()
      await canvas.getByRole('button', { name: '75%' }).waitFor()
      await editor.getByRole('heading', { name: 'Example', exact: true }).waitFor()
      assert.deepEqual(await card.boundingBox(), moved)
      await chooseMode('Tab mode')
      await chooseMode('Canvas mode')
      await editor.getByRole('heading', { name: 'Example', exact: true }).waitFor()
      await checkCentered()
      assert.equal((await card.boundingBox()).width, originalWindow.width)
      await canvas.getByRole('button', { name: 'Arrange files' }).click()
      await canvas.getByRole('button', { name: 'Fit all files' }).click()
      await canvas.getByRole('button', { name: /^\d+%$/ }).click()
      await world.dispatchEvent('wheel', { deltaY: -100, clientX: 300, clientY: 200 })
      await canvas.getByRole('button', { name: '122%' }).click()
      await ws.locator('[data-tree-path="Unopened.md"].tree-name').dragTo(world, {
        targetPosition: { x: 8, y: 8 },
      })
      const dropped = canvas.locator('[data-card="Unopened.md"]')
      await dropped.waitFor()
      const bounds = await world.boundingBox()
      assert(Math.abs((await dropped.boundingBox()).x - bounds.x - 8) < 2)
      await dropped.getByRole('button', { name: 'Close tab' }).click()
      await dropped.waitFor({ state: 'detached' })
      assert.equal(await ws.getByRole('tab', { name: 'Unopened.md' }).count(), 0)
      await canvas.getByRole('button', { name: 'Add element' }).click()
      await ws.getByRole('menuitem', { name: 'Note', exact: true }).click()
      const note = canvas.locator('[data-note]')
      await note.getByRole('textbox').fill('Compare headings')
      await chooseMode('Tab mode')
      await chooseMode('Canvas mode')
      assert.equal(await note.getByRole('textbox').inputValue(), 'Compare headings')
      await note.getByRole('button', { name: 'Maximize window' }).click()
      await note.getByRole('button', { name: 'Restore window' }).click()
      const stateFile = join(opts.home, 'cache', hash(opts.root), 'state.json')
      assert(!fs.readFileSync(stateFile, 'utf8').includes('Compare headings'))
      await note.getByRole('textbox').fill('')
      await note.getByRole('button', { name: 'Remove note' }).click()
      await note.waitFor({ state: 'detached' })
      await page.setViewportSize({ width: 475, height: 580 })
      assert(await canvas.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      await ws.getByRole('button', { name: 'Collapse sidebar' }).click()
      await chooseMode('Difference mode')
      const frame = ws.frameLocator('[data-difference] iframe[data-plugin=files]')
      const pair = frame.locator('[data-difference-mode]')
      const left = pair.getByRole('combobox', { name: 'Left file' })
      const right = pair.getByRole('combobox', { name: 'Right file' })
      const diff = pair.getByRole('button', { name: 'Highlight differences' })
      const checkAlignment = async () => {
        const [picker, highlight] = await Promise.all([left.boundingBox(), diff.boundingBox()])
        assert(Math.abs(picker.x - highlight.x) < 1, 'Align highlight with the left file picker')
      }
      await diff.waitFor()
      await checkSelection(0)
      await checkAlignment()
      assert(await pair.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      assert.match(await left.textContent(), /Doc.md/)
      assert.match(await right.textContent(), /Other.md/)
      const swap = pair.getByRole('button', { name: 'Swap sides' })
      const savedPair = waitForState(
        'differencePair',
        (value) => value.left === 'Other.md' && value.right === 'Doc.md',
      )
      await swap.click()
      await savedPair
      await page.reload()
      await left.filter({ hasText: 'Other.md' }).waitFor()
      await pair.locator('pre').first().filter({ hasText: 'Other' }).waitFor()
      assert.match(await right.textContent(), /Doc.md/)
      await swap.click()
      await left.filter({ hasText: 'Doc.md' }).waitFor()
      await page.setViewportSize({ width: 1280, height: 820 })
      await diff.click()
      await pair.locator('.monaco-diff-editor').waitFor()
      await checkAlignment()
      await diff.click()
      await right.click()
      await frame.getByRole('option', { name: 'Alpha.txt' }).waitFor()
      assert.equal(await frame.getByRole('option').count(), 4)
      assert.equal(await frame.getByRole('option', { name: 'Unopened.md' }).count(), 0)
      assert.equal(await frame.getByRole('option', { name: 'Doc.md' }).count(), 0)
      await frame.getByRole('option', { name: 'Alpha.txt' }).click()
      await pair.getByRole('button', { name: 'Sync scrolling' }).click()
      assert.equal(await diff.count(), 0)
      fs.writeFileSync(join(root,'Large.txt'),'hello world\r\n'.repeat(335000))
  fs.writeFileSync(join(root, 'Alpha.txt'), 'Long text\n'.repeat(200))
      fs.writeFileSync(join(root, 'Doc.md'), '# Long document\n'.repeat(150))
      const panes = pair.locator('[data-compare-text]')
      await panes.filter({ hasText: 'Long text' }).waitFor()
      await panes.filter({ hasText: 'Long document' }).waitFor()
      await panes.first().evaluate((el) => {
        el.scrollTop = 300
      })
      await panes.nth(1).evaluate(
        (el) =>
          new Promise((resolve, reject) => {
            const limit = Date.now() + 3000
            function check() {
              if (el.scrollTop > 0) resolve(true)
              else if (Date.now() > limit) reject(Error('Not synchronized'))
              else requestAnimationFrame(check)
            }
            check()
          }),
      )
      await ws.getByRole('button', { name: 'Expand sidebar' }).click()
      await checkTreeSelection(0)
      await chooseMode('Tab mode')
      await checkSelection(1)
      await checkTreeSelection(1)
      await view.getByRole('button', { name: 'Compare files' }).click()
      await view.getByText('Compare previous version', { exact: true }).click()
      await view.locator('.monaco-diff-editor').waitFor()
      await view.getByRole('button', { name: 'Close', exact: true }).click()
      fs.writeFileSync(join(root, 'Doc.md'), '# Example')
      await view.getByRole('heading', { name: 'Example', exact: true }).waitFor()
      const mapMarkdown = async (reset = false) => {
        await layout.getByRole('button', { name: 'Settings', exact: true }).click()
        await layout.getByRole('button', { name: 'Type mappings', exact: true }).click()
        const mappings = layout.getByRole('region', { name: 'Type mappings' })
        await mappings.getByPlaceholder('Search types or plugins').fill('.md')
        const select = mappings.getByRole('combobox', { name: /^\.md · .*Resource viewer$/ })
        const row = select.locator('../..')
        if (reset) {
          await row.getByRole('button', { name: 'Reset', exact: true }).click()
          await select.getByText(/System default/).waitFor()
        } else {
          await select.click()
          await layout.getByRole('option', { name: /Text editor/ }).click()
          await row.getByText(/User default/).waitFor()
        }
        await page.keyboard.press('Escape')
        await mappings.waitFor({ state: 'hidden' })
      }
      const modeButton = (name) => view.getByRole('button', { name, exact: true })
      await mapMarkdown()
      await modeButton('Preview').waitFor()
      await page.reload()
      await modeButton('Preview').waitFor()
      let release
      const hold = new Promise((resolve) => {
        release = resolve
      })
      const save = page.waitForRequest(
        (req) => req.url().endsWith('/api') && req.postDataJSON()?.op === 'save',
      )
      await page.route('**/api', async (route) => {
        if (route.request().postDataJSON()?.op === 'save') await hold
        await route.continue()
      })
      try {
        await view.locator('.monaco-editor .view-lines, textarea.editor').first().click()
        await page.keyboard.type('draft')
        await save
        await chooseMode('Canvas mode')
        await editor
          .locator('.monaco-editor .view-lines')
          .filter({ hasText: 'draft' })
          .first()
          .waitFor()
        await chooseMode('Tab mode')
        assert(await modeButton('Preview').isDisabled())
        await mapMarkdown(true)
        assert(await modeButton('Preview').isDisabled())
      } finally {
        release()
      }
      await modeButton('Edit').waitFor()
      await page.unroute('**/api')
      assert(fs.readFileSync(join(root, 'Doc.md'), 'utf8').includes('draft'))
      await ws.getByRole('button', { name: 'Folder actions', exact: true }).click()
      assert.equal(await ws.getByText('Create resource', { exact: true }).count(), 0)
      await ws.getByText('New project', {exact:true}).click()
      const createProject = ws.getByRole('dialog')
      await createProject.locator('input:focus').waitFor()
      assert.notEqual(await createProject.getByRole('combobox').innerText(), 'Any file')
      await createProject.getByRole('button',{name:'Cancel',exact:true}).click()
      await ws.getByRole('button', { name: 'Folder actions', exact: true }).click()
      await ws.getByText('New file', { exact: true }).click()
      const dialog = ws.getByRole('dialog')
      await dialog.locator('input:focus').waitFor()
      assert.equal(await dialog.getByRole('combobox').innerText(), 'Any file')
      await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('example.custom')
      await dialog.getByRole('switch').click()
      await dialog.getByRole('button', { name: 'Create', exact: true }).click()
      await dialog.waitFor({ state: 'hidden' })
      assert.equal(fs.readFileSync(join(root, 'example.custom'), 'utf8'), '')
      await ws.getByRole('button', { name: 'Folder actions', exact: true }).click()
      await ws.getByText('New file', { exact: true }).click()
      const fileType = dialog.getByRole('combobox', { name: 'File type' })
      await fileType.click()
      await ws.getByRole('option', { name: /Interactive documents/ }).click()
      await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Study')
      assert.equal(await dialog.getByRole('textbox', { name: /Title/ }).count(), 0)
      assert.equal(await dialog.getByText(/index.json/).count(), 0)
      await page.setViewportSize({ width: 475, height: 510 })
      assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      const nameField = dialog.getByRole('textbox', { name: 'Name', exact: true })
      await nameField.fill('Example.custom')
      assert(await dialog.getByRole('button', { name: 'Create', exact: true }).isDisabled())
      await dialog.getByRole('button', { name: 'Use any file' }).click()
      assert.equal(await nameField.inputValue(), 'Example.custom')
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      assert(!fs.existsSync(join(root, 'Study.ax')))
      await page.setViewportSize({ width: 1280, height: 820 })
      await ws.getByRole('button', { name: 'Folder actions', exact: true }).click()
      await ws.getByText('New file', { exact: true }).click()
      await fileType.click()
      await ws.getByRole('option', { name: /Interactive documents/ }).click()
      await nameField.fill('Study')
      assert.equal(await dialog.getByRole('combobox', { name: 'Status' }).count(), 0)
      assert.equal(await dialog.getByRole('textbox', { name: 'Tags' }).count(), 0)
      await dialog.getByRole('button', { name: 'Create', exact: true }).click()
      const doc = ws.frameLocator(
        'iframe[data-plugin="document"][data-surface="page"]:visible',
      )
      const settings = doc.getByRole('button', { name: 'Project settings', exact: true })
      const embedded = doc.frameLocator('iframe[data-plugin="files"][data-surface="page"]:visible')
      const edit = embedded.getByRole('button', { name: 'Edit', exact: true })
      const preview = embedded.getByRole('button', { name: 'Preview', exact: true })
      const switcher = embedded.getByRole('button', { name: 'Open with', exact: true })
      await edit.waitFor({timeout:30000})
      assert.equal(await switcher.count(), 0)
      assert.equal(await preview.count(), 0)
      await edit.click()
      await preview.waitFor()
      assert.equal(await edit.count(), 0)
      assert.equal(await switcher.count(), 0)
      await preview.click()
      await edit.waitFor()
      const translation = join(root, 'Study.ax/index-en.mdx')
      fs.writeFileSync(translation, '# English')
      await embedded.getByText('index-en.mdx', { exact: true }).first().waitFor()
      const toggleLanguage = async (expected) => {
        await layout.getByRole('button', { name: 'Settings', exact: true }).click()
        await layout.getByText('Documents', { exact: true }).last().click()
        const panel = layout.frameLocator(
          '[data-plugin="document"][data-surface="settings"]',
        )
        const toggle = panel.getByRole('switch', { name: 'Follow interface language' })
        assert.equal(await toggle.isChecked(), expected)
        const settingsFrame = await (await toggle.elementHandle()).ownerFrame()
        await settingsFrame.waitForFunction(() => window.innerHeight > 1 && document.fonts.status === 'loaded')
        await toggle.scrollIntoViewIfNeeded()
        await toggle.click()
        await panel.locator('[role="switch"][aria-checked="'+String(!expected)+'"]').and(toggle).waitFor()
        await layout.getByRole('button', { name: 'Close', exact: true }).last().click()
      }
      const baseDocument = fs.readFileSync(join(root, 'Study.ax/index.mdx'), 'utf8')
      await edit.click()
      await embedded.locator('.monaco-editor .view-lines, textarea.editor').first().click()
      const chinese = join(root, 'Study.ax/index-zh.mdx')
      fs.writeFileSync(chinese, '# Chinese')
      const switchLocale = async (toChinese) => {
        const button = (name) => layout.getByRole('button', { name, exact: true })
        await button(toChinese ? 'Settings' : chineseLabels['Settings']).click()
        await button(toChinese ? 'Appearance' : chineseLabels['Appearance']).click()
        await layout
          .getByRole('combobox', { name: toChinese ? /Language/ : chineseLabels.Language })
          .click()
        await layout
          .getByRole('option', {
            name: toChinese ? chineseLabels['Simplified Chinese'] : 'English',
          })
          .click()
        await button(toChinese ? chineseLabels['Close'] : 'Close')
          .last()
          .click()
      }
      let finishSave
      const pending = new Promise((resolve) => {
        finishSave = resolve
      })
      const savingTranslation = page.waitForRequest(
        (req) => req.url().endsWith('/api') && req.postDataJSON()?.op === 'save',
      )
      await page.route('**/api', async (route) => {
        if (route.request().postDataJSON()?.op === 'save') await pending
        await route.continue()
      })
      const shown = (name) => embedded.getByText(name, { exact: true }).first().waitFor()
      try {
        await page.keyboard.type('localized')
        await savingTranslation
        await switchLocale(true)
        await shown('index-en.mdx')
      } finally {
        finishSave()
      }
      await shown('index-zh.mdx')
      await page.unroute('**/api')
      assert.match(fs.readFileSync(translation, 'utf8'), /localized/)
      assert.equal(fs.readFileSync(chinese, 'utf8'), '# Chinese')
      assert.equal(fs.readFileSync(join(root, 'Study.ax/index.mdx'), 'utf8'), baseDocument)
      const exact = join(root, 'Study.ax/index-zh-CN.mdx')
      fs.writeFileSync(exact, '# Exact')
      await shown('index-zh-CN.mdx')
      fs.unlinkSync(exact)
      await shown('index-zh.mdx')
      fs.unlinkSync(chinese)
      await shown('index.mdx')
      await switchLocale(false)
      await shown('index-en.mdx')
      await toggleLanguage(true)
      await embedded.getByText('index.mdx', { exact: true }).first().waitFor()
      await toggleLanguage(false)
      await embedded.getByText('index-en.mdx', { exact: true }).first().waitFor()
      fs.renameSync(translation, join(root, 'Study.ax/index-de.mdx'))
      await embedded.getByText('index.mdx', { exact: true }).first().waitFor()
      const previewToggle = doc.locator('.content-nav').getByRole('button', { name: 'Preview', exact: true })
      assert.equal(await previewToggle.count(), 0)
      await settings.waitFor()
      await doc.getByRole('tab', { name: 'Board' }).click()
      await doc.getByPlaceholder('Task title').waitFor()
      assert.equal(await previewToggle.count(), 0)
      const fileTabs = await ws.locator('.tabbar .tabs').boundingBox()
      const contentTabs = await doc.locator('.content-nav .topnav').boundingBox()
      assert.equal(fileTabs.x, contentTabs.x)
      assert.equal(await doc.getByText('Workflow', { exact: true }).count(), 0)
      assert.equal(await doc.getByText('Board status', { exact: true }).count(), 0)
      await doc.getByPlaceholder('Task title').fill('Check report')
      await doc.getByRole('button', { name: 'Add task' }).click()
      await doc.getByText('Check report', { exact: true }).waitFor()
      const boardData = JSON.parse(
        fs.readFileSync(join(root, 'Study.ax/index.json'), 'utf8'),
      ).board
      assert.equal(boardData.cards[0].column, 'todo')
      assert.equal(boardData.columns.length, 3)
      assert(!Object.hasOwn(boardData, 'workflow') && !Object.hasOwn(boardData, 'status'))
      assert.deepEqual(await doc.locator('.lane h3').allInnerTexts(), [
        'To do',
        'In progress',
        'Done',
      ])
      await settings.click()
      const panel = layout
        .frameLocator('iframe[data-plugin="document"][data-surface="overlay"]')
        .getByRole('dialog')
      const status = panel.getByRole('combobox', { name: 'Status' })
      await status.waitFor()
      assert.equal(await panel.getByRole('textbox', { name: 'Tags' }).count(), 0)
      await panel.getByRole('textbox', { name: /Title/ }).fill('draft')
      const readProject = () =>
        JSON.parse(fs.readFileSync(join(root, 'Study.ax/index.json'), 'utf8')).project
      const original = readProject()
      assert.equal(original.status, 'todo')
      assert.equal(await status.innerText(), 'To do')
      assert(!Object.hasOwn(original, 'tags'))
      await panel.getByRole('button', { name: 'Cancel' }).click()
      await panel.waitFor({ state: 'hidden' })
      assert.deepEqual(readProject(), original)
      const unrecognized = { ...original, status: 'unrecognized' }
      fs.writeFileSync(join(root, 'Study.ax/index.json'), JSON.stringify({...JSON.parse(fs.readFileSync(join(root,'Study.ax/index.json'))), project:unrecognized}))
      await settings.click()
      await panel.getByText('Unrecognized project status. Select a status before saving.').waitFor()
      await panel.getByRole('textbox', { name: /Title/ }).fill('Draft title')
      assert(await panel.getByRole('button', { name: 'Save project settings' }).isDisabled())
      assert.deepEqual(readProject(), unrecognized)
      await status.click()
      const options = layout
        .frameLocator('iframe[data-plugin="document"][data-surface="overlay"]')
        .getByRole('option')
      await options.first().waitFor()
      assert.deepEqual(await options.allInnerTexts(), ['To do', 'In progress', 'Done'])
      await options.last().click()
      await panel.getByRole('textbox', { name: /Title/ }).fill('Store')
      await panel.locator('input[type=file]').setInputFiles({
        name: 'cover.png',
        mimeType: 'image/png',
        buffer: await page.screenshot({ clip: { x: 0, y: 0, width: 32, height: 32 } }),
      })
      await panel
        .locator('button')
        .filter({ hasText: /Reset cover/i })
        .waitFor()
      await page.setViewportSize({ width: 475, height: 510 })
      assert(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      await panel.getByRole('button', { name: 'Save project settings' }).click()
      await panel.waitFor({ state: 'hidden' })
      const saved = readProject()
      assert.equal(saved.status, 'done')
      assert(!Object.hasOwn(saved, 'tags'))
      assert.equal(saved.title, 'Store')
      assert.equal(saved.id, original.id)
      assert.match(saved.cover, /^data:image\/webp/)
      await page.setViewportSize({ width: 1280, height: 820 })
      await ws.getByRole('button', { name: 'Folder actions', exact: true }).click()
      await ws.getByText('Open', { exact: true }).click()
      await ws.getByRole('tab', { name: 'Grid view' }).click()
      const projectCard = ws.locator('.resource.project').filter({ hasText: 'Store' })
      await projectCard.getByText('Done', { exact: true }).waitFor()
      await ws.getByRole('button', { name: 'Folder actions', exact: true }).click()
      await ws.getByText('New file', { exact: true }).click()
      await fileType.click()
      await ws.getByRole('option', { name: /Mind map/i }).click()
      await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Northern')
      assert.equal(await dialog.getByRole('button', { name: 'Meeting', exact: true }).count(), 0)
      assert(!fs.existsSync(join(root, 'Northern.mindmap')))
      await submitResource(page, dialog, 'Northern.mindmap')
      await view.getByRole('button', { name: 'Northern', exact: true }).waitFor()
      const map = JSON.parse(fs.readFileSync(join(root, 'Northern.mindmap/map.json')))
      assert.equal(map.title, 'Northern')
      assert.deepEqual(map.children, [])
      assert(map.id)
      assert.equal(map.line, 'curve')
      const mapMode = (await modeButton('Preview').count()) ? 'Preview' : 'Edit'
      await modeButton(mapMode).click()
      await modeButton(mapMode === 'Preview' ? 'Edit' : 'Preview').waitFor()
      assert.equal(await modeButton(mapMode).count(), 0)
      assert.equal(await modeButton('Open with').count(), 0)
      await layout.getByRole('button', { name: 'Settings', exact: true }).click()
      await layout.getByRole('button', { name: 'Type mappings', exact: true }).click()
      const region = layout.getByRole('region', { name: 'Type mappings', exact: true })
      await region.getByText('All files', { exact: true }).waitFor()
      await region.getByText('All folders', { exact: true }).waitFor()
      await region.getByPlaceholder('Search types or plugins').fill('.mindmap')
      await region.getByText('.mindmap', { exact: true }).nth(2).waitFor()
      assert.equal(await region.getByText('.mindmap', { exact: true }).count(), 3)
      await page.setViewportSize({ width: 560, height: 760 })
      assert(await region.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  } finally {
    app.server.closeAllConnections()
    app.server.close()
  }
})
