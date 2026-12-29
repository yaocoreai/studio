import { newIndex } from '../../plugins/document/src/model.ts'
import test from 'node:test'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

for (const readonly of [false, true]) {
  test('Document links reuse windows and open outside files (readonly=' + readonly + ')', (t) =>
    verifyLinks(t, readonly),
  )
}

async function verifyLinks(t, readonly) {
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
  const project = join(root, 'Book.ax')
  fs.mkdirSync(project)
  const table = [
    '| Name | Value | A | B | C | D | E | F | G | H | I | J |',
    '| --- | ---: |' + ' --- |'.repeat(10),
    '| Sample | 42 |' + ' Data |'.repeat(10),
    '| Second | 43 |' + ' Data |'.repeat(10),
    '| Third | 44 |' + ' Data |'.repeat(10),
  ].join('\n')
  const examples = [
    table,
    '',
    '```js',
    'throw Error("static example")',
    '```',
    '',
    '```tsx live',
    'const broken = ;',
    '```',
    '',
    '```js live',
    "document.getElementById('root').textContent = 'Running JS'",
    '```',
    '',
    '```ts live',
    "import { speed } from './speed'",
    'const value: number = speed',
    "document.getElementById('root').textContent = 'Speed ' + value",
    '```',
    '',
    '```tsx live',
    'export default function Demo(){',
    'const [n,set] = React.useState<number>(1)',
    'return <button onClick={()=>set(n+1)}>Gear {n}</button>}',
    '```',
  ].join('\n')
  for (const directory of [root, project])
    fs.writeFileSync(join(directory, 'speed.ts'), 'export const speed: number = 45')
  fs.writeFileSync(join(root, 'Demo.mdx'), examples)
  const padding = 'paragraph\n\n'.repeat(70)
  const game = createServer((req, res) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    if (req.url === '/game.js') {
      res.setHeader('Content-Type', 'text/javascript')
      return res.end(
        "document.querySelector('button').onclick = e => e.target.textContent = 'Speed 20'",
      )
    }
    res.setHeader('Content-Type', 'text/html')
    res.end('<button>Accelerate</button><script type="module" src="/game.js"></script>')
  })
  await new Promise((resolve) => game.listen(0, '127.0.0.1', resolve))
  t.after(() => game.close())
  const origin = 'http://127.0.0.1:' + game.address().port
  fs.writeFileSync(
    join(project, 'index.mdx'),
    '[chapter](./chapter.markdown#café-1)\n\n<iframe title="game" src="' +
      origin +
      '/?tab=debug" />\n\n' +
      examples,
  )
  fs.writeFileSync(
    join(project, 'chapter.markdown'),
    '# café\n\n' +
      padding +
      '## café\n\n[local](#café)\n\n[web](./page.htm#target)\n\n[out](../outside.md#result)\n\n' +
      padding,
  )
  fs.writeFileSync(
    join(project, 'page.htm'),
    '<script>document.write("UNTRUSTED")</script><div style="height:2000px"></div>' +
      '<a id="target" href="./chapter.markdown#café-1">back</a><div style="height:800px"></div>',
  )
  fs.writeFileSync(
    join(root, 'outside.md'),
    padding + '# Result\n\n' + table + '\n\n[next](./next.html#end)\n\n' + padding,
  )
  fs.writeFileSync(
    join(root, 'next.html'),
    '<div style="height:2000px"></div><h1>End</h1><a href="https://example.invalid/docs">external</a>',
  )
  fs.writeFileSync(
    join(project, 'index.json'),
    JSON.stringify({
      ...newIndex('Study.ax'),
      canvas: {lines:[],nodes: [{ id: 'entry', component: 'Program', x: 10, y: 10, width: 480, height: 320 }]},
    }),
  )
  const original = fs.readFileSync(join(project, 'index.json'), 'utf8')
  const opts = { readonly, base: process.cwd(), root, home: join(root, '.studio') }
  const env = environment(opts)
  const app = await serve(opts, env, 0, true)
  try {
    const browser = await chromium.launch({
      ...(process.env.CHROME_BIN
        ? { executablePath: process.env.CHROME_BIN }
        : { channel: 'chrome' }),
      ignoreDefaultArgs: ['--disable-popup-blocking'],
    })
    try {
      const page = await browser.newPage()
      page.setDefaultTimeout(10000)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(app.url + '/#explorer')
      const layout = page.frameLocator('[data-plugin="layout"]')
      const ws = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]')
      const canvas = ws.frameLocator(
        'iframe[data-plugin="document"][data-surface="page"]:visible',
      )
      const file = 'iframe[data-plugin="files"][data-surface="page"]:visible'
      const windowAt = (i) => canvas.frameLocator(`[data-note="${i}"] ${file}`)
      const follow = async (frame, name, keyboard = false) => {
        const link = frame.getByRole('link', { name, exact: true })
        if (keyboard) await link.press('Enter')
        else {
          await link.scrollIntoViewIfNeeded()
          await visible(link)
          await link.click()
        }
        await layout.getByRole('button', { name: 'Open', exact: true }).last().click()
      }
      const visible = async (locator) => {
        await locator.waitFor()
        const shown = await locator.evaluate(
          (el) =>
            new Promise((resolve) => {
              const observer = new IntersectionObserver(([entry]) => {
                if (entry.isIntersecting) {
                  observer.disconnect()
                  resolve(true)
                }
              })
              observer.observe(el)
              setTimeout(() => {
                observer.disconnect()
                resolve(false)
              }, 2000)
            }),
        )
        assert(shown, 'anchor should scroll into view')
      }
      const verifyTable = async (doc) => {
        const header = doc.getByRole('columnheader', { name: 'Name' })
        const cell = doc.getByRole('cell', { name: 'Sample' })
        await header.waitFor()
        await cell.waitFor()
        const styles = await header.evaluate((el) => {
          const style = getComputedStyle(el)
          return { border: style.borderTopStyle, width: style.borderTopWidth, background: style.backgroundColor }
        })
        assert.equal(styles.border, 'solid')
        assert.equal(styles.width, '1px')
        assert.notEqual(styles.background, 'rgba(0, 0, 0, 0)')
        assert.equal(await cell.evaluate((el) => getComputedStyle(el).borderTopStyle), 'solid')
        const backgrounds = await doc.locator('table tbody tr').evaluateAll((rows) =>
          rows.map((row) => getComputedStyle(row).backgroundColor),
        )
        assert.equal(backgrounds.length, 3)
        assert.equal(backgrounds[0], backgrounds[2])
        assert.notEqual(backgrounds[0], backgrounds[1])
        const scroll = await doc.locator('.document-table-scroll').evaluate((el) => {
          el.scrollLeft = el.scrollWidth
          const result = {
            scrollable: el.scrollWidth > el.clientWidth && el.scrollLeft > 0,
            insidePage: el.getBoundingClientRect().right <= document.documentElement.clientWidth,
            cellWidth: el.querySelector('td').getBoundingClientRect().width,
            fontSize: parseFloat(getComputedStyle(el.querySelector('td')).fontSize),
          }
          el.scrollLeft = 0
          return result
        })
        assert(scroll.scrollable, 'wide table should scroll independently')
        assert(scroll.insidePage, 'table scroll container should fit the page')
        assert(scroll.cellWidth >= scroll.fontSize * 8, 'table cells should retain their minimum width')
      }
      const verifyLive = async (doc) => {
        await verifyTable(doc)
        await doc.locator('pre').filter({ hasText: 'SyntaxError' }).waitFor()
        await doc.locator('pre').filter({ hasText: 'static example' }).waitFor()
        await doc.frameLocator('iframe[title="live:2"]').getByText('Running JS').waitFor()
        await doc.frameLocator('iframe[title="live:3"]').getByText('Speed 45').waitFor()
        const demo = doc.frameLocator('iframe[title="live:4"]')
        await demo.getByText('Gear 1').click()
        await demo.getByText('Gear 2').waitFor()
      }
      for (const name of ['Demo.mdx']) {
        await ws.getByRole('treeitem', { name, exact: true }).locator('.tree-name').click()
        await verifyLive(
          ws
            .frameLocator(file)
            .frameLocator('[data-plugin="document"]')
            .frameLocator('iframe[sandbox~="allow-scripts"]'),
        )
      }
      await ws.getByRole('treeitem', { name: 'Book.ax', exact: true }).locator('.tree-name').click()
      const entry = windowAt(0)
        .frameLocator('[data-plugin="document"]')
        .frameLocator('iframe[sandbox~="allow-scripts"]')
      assert.equal(await entry.locator('body').evaluate(() => window.origin), 'null')
      const button = entry.frameLocator('iframe[title="game"]').locator('button')
      assert.equal(await button.evaluate(() => window.origin), origin)
      await button.click()
      await entry.frameLocator('iframe[title="game"]').getByText('Speed 20').waitFor()
      await verifyLive(entry)
      const sidebar = canvas.locator('.project-side')
      const restore = canvas.getByRole('button', {
        name: 'Restore window',
        exact: true,
      })
      const checkToolbar = async (maximized) => {
        for (const name of [
          'Zoom out',
          /^\d+%$/,
          'Zoom in',
          'Arrange windows',
          'Add element',
        ]) {
          const control = canvas.getByRole('button', { name, exact: true })
          const requiresWrite = name === 'Add element'
          assert.equal(
            await control.isDisabled(),
            maximized || (requiresWrite && readonly),
            String(name),
          )
        }
      }
      await checkToolbar(true)
      const zoom = canvas.getByRole('button', { name: /^\d+%$/ })
      const initialZoom = await zoom.innerText()
      for (const key of ['=', '-', '0']) {
        await restore.press('ControlOrMeta+' + key)
        assert.equal(await zoom.innerText(), initialZoom)
      }
      assert.equal(await sidebar.count(), 0)
      await restore.click()
      await sidebar.waitFor()
      await checkToolbar(false)
      await zoom.press('ControlOrMeta+=')
      await canvas.getByRole('button', { name: '120%', exact: true }).waitFor()
      await zoom.press('ControlOrMeta+-')
      await canvas.getByRole('button', { name: initialZoom, exact: true }).waitFor()
      await canvas.getByRole('button', { name: 'Maximize window', exact: true }).click()
      await sidebar.waitFor({ state: 'hidden' })
      await checkToolbar(true)
      await restore.click()
      await sidebar.waitFor()
      await canvas.getByRole('button', { name: 'Maximize window', exact: true }).waitFor()
      assert.equal(fs.readFileSync(join(project, 'index.json'), 'utf8'), original)
      await follow(entry, 'chapter')
      const chapter = windowAt(1)
      await canvas.locator('.board-world[aria-busy="false"]').waitFor()
      await visible(chapter.locator('#café-1'))
      // Simulate a late layout change above the destination, before the reader interacts.
      await chapter.locator('.markdown-preview').evaluate(el => {
        el.style.overflowAnchor = 'none'
        el.style.paddingTop = '500px'
      })
      await visible(chapter.locator('#café-1'))
      await chapter.getByRole('link', { name: 'local' }).click()
      await visible(chapter.locator('#café'))
      await chapter.getByRole('link', { name: 'web' }).click()
      await layout.getByRole('button', { name: 'Cancel', exact: true }).last().click()
      await layout.getByRole('alertdialog').waitFor({ state: 'hidden' })
      assert.equal(await canvas.locator('[data-note]').count(), 2)
      await follow(chapter, 'web', true)
      const web = windowAt(2).frameLocator('iframe[title="page.htm"]')
      await canvas.locator('.board-world[aria-busy="false"]').waitFor()
      await visible(web.locator('#target'))
      assert.equal(
        await web
          .locator('body')
          .innerText()
          .then((text) => text.includes('UNTRUSTED')),
        false,
      )
      const scroll = chapter.locator('.markdown-preview')
      assert(await scroll.evaluate((el) => el.parentElement.scrollTop > 0))
      await scroll.evaluate((el) => (el.parentElement.scrollTop = 0))
      await follow(web, 'back')
      await canvas.locator('.board-world[aria-busy="false"]').waitFor()
      await visible(chapter.locator('#café-1'))
      assert.equal(await canvas.locator('[data-note]').count(), 3)
      const arrange = canvas.getByRole('button', { name: 'Arrange windows', exact: true })
      assert.equal(await canvas.getByRole('button', { name: 'Fit all' }).count(), 0)
      await arrange.click()
      assert.equal(await canvas.getByRole('menuitem', { name: 'Arrange in grid' }).isDisabled(), readonly)
      await canvas.getByRole('menuitem', { name: 'Fit all' }).click()
      const add = canvas.getByRole('button', { name: 'Add element' })
      assert.equal(await add.isDisabled(), readonly)
      if (!readonly) {
        const positions = () =>
          JSON.parse(fs.readFileSync(join(project, 'index.json'), 'utf8')).canvas.nodes
        const before = positions()
        await ws.getByRole('button', { name: 'Collapse sidebar' }).click()
        const projectFiles = canvas.getByRole('button', { name: 'Project files' })
        if ((await projectFiles.getAttribute('aria-pressed')) === 'true') await projectFiles.click()
        await page.setViewportSize({ width: 490, height: 700 })
        await arrange.click()
        await canvas.getByRole('menuitem', { name: 'Arrange in grid' }).waitFor()
        await canvas.getByRole('menuitem', { name: 'Arrange horizontally' }).waitFor()
        await canvas.getByRole('menuitem', { name: 'Arrange vertically' }).click()
        await canvas.locator('[data-note="0"][style*="left: 16px"]').waitFor()
        await canvas.locator('.board-world[aria-busy="false"]').waitFor()
        const after = positions()
        assert.deepEqual(
          after,
          before.map((n, i) => ({ ...n, x: 16, y: after[i].y })),
        )
        assert.equal(after[0].y, 16)
        for (let i = 1; i < after.length; i++)
          assert.equal(after[i].y, after[i - 1].y + after[i - 1].height + 16)
        const bounds = await canvas.locator('.board-world').boundingBox()
        for (const window of await canvas.locator('[data-note]').all()) {
          const rect = await window.boundingBox()
          assert(rect.x >= bounds.x && rect.y >= bounds.y, JSON.stringify({ rect, bounds }))
          assert(
            rect.x + rect.width <= bounds.x + bounds.width + 1 &&
              rect.y + rect.height <= bounds.y + bounds.height + 1,
          )
        }
        const first = await canvas.locator('[data-note="0"]').boundingBox()
        const second = await canvas.locator('[data-note="1"]').boundingBox()
        await add.click()
        await canvas.getByRole('menuitem', { name: 'Right arrow' }).click()
        await canvas.locator('[data-drawing=right]').waitFor()
        await page.mouse.move(first.x + first.width, first.y + first.height / 2)
        await page.mouse.down()
        await page.mouse.move(second.x + second.width, second.y + second.height / 2, { steps: 4 })
        await page.mouse.up()
        await canvas.locator('[data-line=right] [data-line-body]').waitFor({ state: 'attached' })
        await canvas.locator('.board-world[aria-busy="false"]').waitFor()
        const drawn = canvas.locator('[data-line=right]')
        assert.equal(await drawn.getAttribute('stroke-width'), '1')
        assert.equal(await drawn.getAttribute('stroke'), 'currentColor')
        assert.equal(await drawn.getAttribute('class'), 'text-blue-500')
        // Short connections scale the open arrowhead down to avoid obscuring the line.
        const head = await drawn.locator('path[transform]').evaluate(path => path.getBBox().width)
        assert(head > 0 && head <= 6)
        assert.equal(await drawn.locator('[data-line-body]').getAttribute('stroke-width'), '12')
        const [arrow] = JSON.parse(
          fs.readFileSync(join(project, 'index.json'), 'utf8'),
        ).canvas.lines
        assert.equal(arrow.start.anchor.id, after[0].id)
        assert.equal(arrow.end.anchor.id, after[1].id)
        await arrange.click()
        await canvas.getByRole('menuitem', { name: 'Arrange horizontally' }).click()
        await canvas.locator('[data-note="1"][style*="top: 16px"]').waitFor()
        await canvas.locator('.board-world[aria-busy="false"]').waitFor()
        const target = await canvas.locator('[data-note="1"]').boundingBox()
        assert.equal(await drawn.getAttribute('stroke'), '#A1A1AA')
        const endX = await canvas.locator('[data-line-body]').evaluate(path => path.getPointAtLength(path.getTotalLength()).x)
        assert(Math.abs(bounds.x + endX - target.x) < 2)
        await page.setViewportSize({ width: 1280, height: 720 })
      }
      const chapterWindow = canvas.locator('[data-note="1"]')
      await chapterWindow.getByRole('button', { name: 'Maximize window' }).click()
      await chapterWindow.getByRole('button', { name: 'Restore window' }).waitFor()
      await follow(chapter, 'out')
      const tab = ws.frameLocator(file)
      await visible(tab.locator('#result'))
      await verifyTable(tab)
      if (!readonly) {
        const path = join(root, 'outside.md')
        fs.writeFileSync(path, fs.readFileSync(path, 'utf8').replace('# Result', '# Revised'))
        await tab.locator('h1#revised').waitFor()
        assert.equal(await tab.locator('#result').count(), 0)
      }
      if (readonly) await ws.getByRole('button', { name: 'Collapse sidebar' }).click()
      await page.setViewportSize({ width: 420, height: 680 })
      await verifyTable(tab)
      await follow(tab, 'next')
      await visible(tab.frameLocator('iframe[title="next.html"]').locator('#end'))
      const saved = fs.readFileSync(join(project, 'index.json'), 'utf8')
      if (readonly) assert.equal(saved, original)
      else {
        assert.equal(JSON.parse(saved).canvas.nodes.length, 3)
        assert.doesNotMatch(saved, /navigationId|fragment/)
      }
      const html = tab.frameLocator('iframe[title="next.html"]')
      const context = page.context()
      await context.route('https://example.invalid/**', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<p>mock destination</p>' }),
      )
      await html.getByRole('link', { name: 'external' }).click()
      await layout.getByRole('alertdialog').getByText('https://example.invalid/docs').waitFor()
      assert.equal(context.pages().length, 1)
      // Confirmation must still work after the originating click activation expires.
      await ws.locator('body').evaluate(
        () =>
          new Promise((resolve) => {
            function check() {
              if (navigator.userActivation.isActive) requestAnimationFrame(check)
              else resolve()
            }
            check()
          }),
      )
      const [popup] = await Promise.all([
        context.waitForEvent('page', { timeout: 4000 }),
        layout.getByRole('button', { name: 'Open', exact: true }).last().click(),
      ])
      await popup.getByText('mock destination').waitFor()
      assert.equal(await popup.evaluate(() => window.opener === null && !document.referrer), true)
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  } finally {
    app.server.closeAllConnections()
    app.server.close()
  }
}
