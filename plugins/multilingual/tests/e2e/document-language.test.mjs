import { languagePack } from '../../../../tests/fixtures/language-pack.mjs'
const labels = languagePack('zh-CN').messages
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

test('Localized project entry and explicitly opened base document edit independently', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-create-'))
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
  fs.mkdirSync(join(root,'runtime.cx'))
  fs.cpSync('docs/runtime.mx',join(root,'runtime.cx/Content.mx'),{recursive:true})
  const {newIndex}=await import('../../../../plugins/canvas/src/model.ts')
  const index=newIndex('runtime.cx')
  index.canvas.nodes.push({id:'first',component:'File',props:{src:'./Content.mx'},title:'Runtime',x:0,y:0,width:720,height:660})
  fs.writeFileSync(join(root,'runtime.cx/index.json'),JSON.stringify(index))
  const opts = { base: process.cwd(), root, home: join(root, '.studio') }
  const env = environment(opts)
  const app = await serve(opts, env, 0, true)
  try {
    const browser = await chromium.launch(
      process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
    )
    try {
      const page = await browser.newPage({ viewport: { width: 1900, height: 950 } })
      page.setDefaultTimeout(10000)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(app.url + '/#explorer')
      const layout = page.frameLocator('[data-plugin="layout"]')
      const ws = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]')
      const rendered = (view) =>
        view
          .frameLocator('[data-plugin="mdx"]')
          .frameLocator('iframe.plugin-frame[sandbox~="allow-scripts"]:visible')
      const project = ws.frameLocator(
        'iframe[data-plugin="canvas"][data-surface="page"]:visible',
      )
      const file = 'iframe[data-plugin="files"][data-surface="page"]:visible'
      const windowAt = (i) => project.frameLocator(`[data-note="${i}"] ` + file)
      const firstNewWindow = JSON.parse(fs.readFileSync(join(root, 'runtime.cx/index.json'), 'utf8')).canvas.nodes.length
      const source = join(root, 'runtime.cx/Content.mx/en.mdx')
      const translation = join(root, 'runtime.cx/Content.mx/zh-CN.mdx')
      const original = fs.readFileSync(source, 'utf8')
      const translated = fs.readFileSync(translation, 'utf8')
      await ws
        .getByRole('treeitem', { name: 'runtime.cx', exact: true })
        .locator('.tree-name')
        .click()
      const primary = project.frameLocator('[data-note="0"] iframe[data-plugin="multilingual"]').frameLocator(file)
      await rendered(primary).getByRole('link', { name: 'English', exact: true }).click()
      const secondary = windowAt(firstNewWindow)
      await rendered(secondary)
        .getByRole('heading', { name: 'Studio runtime and verification', exact: true })
        .waitFor()
      await project.locator('.board-world[aria-busy="false"]').waitFor()
      const edit = async (frame, path, marker) => {
        await frame.getByRole('button', { name: labels.Edit, exact: true }).click()
        await frame.locator('.monaco-editor textarea.inputarea, textarea.editor').first().focus()
        await page.keyboard.press('Home')
        const saved = page.waitForResponse(
          (r) =>
            r.url().endsWith('/api') &&
            r.request().postDataJSON()?.op === 'save' &&
            r.request().postDataJSON()?.args?.path === 'runtime.cx/' + path,
        )
        await page.keyboard.insertText(marker)
        assert((await saved).ok())
        await frame.getByRole('button', { name: labels.Preview, exact: true }).click()
      }
      await edit(secondary, 'Content.mx/en.mdx', 'EditedBase')
      assert(fs.readFileSync(source, 'utf8').includes('EditedBase'))
      assert.equal(fs.readFileSync(translation, 'utf8'), translated)
      await edit(primary, 'Content.mx/zh-CN.mdx', 'EditedTranslation')
      assert(fs.readFileSync(translation, 'utf8').includes('EditedTranslation'))
      assert.equal(fs.readFileSync(source, 'utf8').replace('EditedBase', ''), original)
      // A denied directory read during automatic selection affects only that window.
      const nested = join(root, 'runtime.cx/nested')
      fs.mkdirSync(nested)
      fs.writeFileSync(join(nested, 'home.mdx'), '# Default')
      let denied = 0
      await page.route('**/api', (route) => {
        const req = route.request().postDataJSON()
        if (req?.op === 'list' && req.args?.path === 'runtime.cx/nested') {
          denied++
          return route.fulfill({ status: 403, json: { error: 'Local access only' } })
        }
        return route.continue()
      })
      const meta = join(root, 'runtime.cx/index.json')
      fs.writeFileSync(
        meta,
        JSON.stringify({
          ...JSON.parse(fs.readFileSync(meta, 'utf8')),
          canvas:{...JSON.parse(fs.readFileSync(meta,'utf8')).canvas,nodes:JSON.parse(fs.readFileSync(meta,'utf8')).canvas.nodes.map((n,i)=>i?n:{...n,component:'File',props:{src:'./nested/home.mdx'}})},
          project:{...JSON.parse(fs.readFileSync(meta,'utf8')).project},
        }),
      )
      await project.locator('[data-note="0"]').getByRole('button', { name: labels.Retry }).waitFor()
      await secondary.getByRole('button', { name: labels.Edit, exact: true }).waitFor()
      const beforePlacement = denied
      assert(beforePlacement > 0)
      // Unrelated files must not invalidate a failed directory lookup.
      fs.writeFileSync(join(root, 'runtime.cx/unrelated.mdx'), '# Another document')
      await project.getByRole('treeitem', { name: 'unrelated.mdx', exact: true }).waitFor()
      // An explicit file from the project tree must be independent of the broken entry.
      await project
        .getByRole('treeitem', { name: 'unrelated.mdx', exact: true })
        .locator('.tree-name')
        .click()
      await windowAt(firstNewWindow + 1).getByRole('button', { name: labels.Edit, exact: true }).waitFor()
      await project.locator('.board-world[aria-busy="false"]').waitFor()
      await project.locator('[data-note="0"]').getByRole('button', { name: labels.Retry }).waitFor()
      await project.getByRole('button', { name: labels['Arrange windows'], exact: true }).click()
      await project.getByRole('menuitem', { name: labels['Fit all'], exact: true }).click()
      assert.equal(denied, beforePlacement, 'Saving a new window must not retry the denied entry')
      await page.unroute('**/api')
      await project.locator('[data-note="0"]').getByRole('button', { name: labels.Retry }).click()
      await rendered(windowAt(0)).getByRole('heading', { name: 'Default', exact: true }).waitFor()
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  } finally {
    app.server.closeAllConnections()
    app.server.close()
  }
})
