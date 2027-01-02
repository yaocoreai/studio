import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

test('Documentation projects resolve language, headings and direct local links', async (t) => {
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
  fs.cpSync('docs', root, { recursive: true })
  fs.mkdirSync(join(root,'sample.cx'))
  const {newIndex}=await import('../../plugins/canvas/src/model.ts')
  const index=newIndex('sample.cx')
  index.canvas.nodes.push({id:'note',title:'Notes.mx',component:'File',props:{src:'./Notes.mx'},x:32,y:32,width:680,height:480})
  fs.writeFileSync(join(root,'sample.cx/index.json'),JSON.stringify(index))
  for (const folder of ['Manual.mx', 'sample.cx/Notes.mx']) {
    fs.mkdirSync(join(root,folder))
    fs.writeFileSync(join(root,folder,'de.md'), '# German edition')
    fs.writeFileSync(join(root,folder,'en.md'), '# English edition')
  }
  fs.writeFileSync(
    join(root, 'links.md'),
    '| Pages |\n| --- |\n| [Overview](./guide.mx/en.mdx) |\n| [Outside](../other.md) |',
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
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(app.url + '/#explorer')
      const layout = page.frameLocator('[data-plugin="layout"]')
      const ws = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]')
      const rendered = (view) =>
        view
          .frameLocator('[data-plugin="mdx"]')
          .frameLocator('iframe.plugin-frame[sandbox~="allow-scripts"]:visible')
      const project = ws.frameLocator('iframe[data-plugin="multilingual"][data-surface="page"]:visible')
      const file = 'iframe[data-plugin="files"][data-surface="page"]:visible'
      const inner = rendered(project.frameLocator(file))
      for (const [slug, title] of [
        ['features', 'Using Studio'],
        ['runtime', 'Studio runtime and verification'],
        ['security', 'Permissions and trust'],
        ['guide', 'Studio user and developer guide'],
      ]) {
        await ws
          .getByRole('treeitem', { name: slug + '.mx', exact: true })
          .locator('.tree-name')
          .click()
        await project.frameLocator(file).getByRole('combobox',{name:'Language',exact:true}).waitFor()
        await inner.getByRole('heading', { name: title, exact: true }).first().waitFor()
        assert.equal(await project.locator('.bar').count(),0)
      }
      await inner.getByRole('link', { name: 'Package a plugin' }).click()
      assert(
        Math.abs(
          await inner
            .locator('h3[id="build-and-package"]')
            .evaluate((el) => el.getBoundingClientRect().top),
        ) < 2,
      )
      await inner.getByRole('link', { name: 'files and privacy' }).click()
      const heading = rendered(ws.frameLocator(file)).locator('h2[id="privacy"]')
      await heading.waitFor()
      await heading
        .evaluate(
          (el) =>
            new Promise((resolve) => {
              const observer = new IntersectionObserver((entries) => {
                if (entries[0].isIntersecting) {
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
        .then((visible) => assert(visible, 'target section should be visible'))
      const links = ws
        .getByRole('treeitem', { name: 'links.md', exact: true })
        .locator('.tree-name')
      await links.click()
      const markdown = ws.frameLocator(file)
      await markdown.getByRole('link', { name: 'Outside' }).click()
      await layout.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
      await markdown.getByRole('link', { name: 'Overview' }).click()
      await rendered(ws.frameLocator(file))
        .getByRole('heading', {
          name: 'Studio user and developer guide',
          exact: true,
        })
        .first()
        .waitFor()
      await ws.getByRole('treeitem',{name:'sample.cx',exact:true}).locator('.tree-name').click()
      const canvas=ws.frameLocator('iframe[data-plugin="canvas"][data-surface="page"]:visible')
      const note=canvas.frameLocator('[data-note="0"] iframe[data-plugin="multilingual"]').frameLocator(file)
      await note.getByText('English edition').first().waitFor()
      await canvas.getByRole('button',{name:'Maximize window',exact:true}).first().click()
      await canvas.getByRole('button',{name:'Restore window',exact:true}).click()
      await ws.getByRole('treeitem',{name:'Manual.mx',exact:true}).locator('.tree-name').click()
      const reader=project.frameLocator(file)
      await reader.getByText('English edition').first().waitFor()
      await reader.getByRole('combobox',{name:'Language'}).click()
      await reader.getByRole('option',{name:/Deutsch/}).click()
      await reader.getByText('German edition').first().waitFor()
      await page.reload()
      await reader.getByText('German edition').first().waitFor()
      await reader.getByRole('combobox',{name:'Language'}).click()
      await reader.getByRole('option',{name:/Use interface language/}).click()
      await reader.getByText('English edition').first().waitFor()
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  } finally {
    app.server.closeAllConnections()
    app.server.close()
  }
})

test('MX delegates MDX to the file viewer with Canvas disabled', async (t) => {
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
  fs.cpSync('docs', root, { recursive: true })
  const opts = { base: process.cwd(), root, home: join(temp,'.studio','projects',hash(root)) }
  const env = environment(opts)
  env.toggle('plugin','canvas',false)
  const app = await serve(opts,env,0,true)
  t.after(()=>{app.server.closeAllConnections();app.server.close()})
  const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath:process.env.CHROME_BIN} : {channel:'chrome'})
  t.after(()=>browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(12000)
  await page.goto(app.url+'/#explorer')
  const ws = page.frameLocator('[data-plugin="layout"]').frameLocator('[data-plugin="explorer"][data-surface="page"]')
  await ws.getByRole('treeitem',{name:'runtime.mx',exact:true}).locator('.tree-name').click()
  const file = ws.frameLocator('iframe[data-plugin="multilingual"]').frameLocator('iframe[data-plugin="files"][data-surface="page"]')
  await file.getByRole('combobox',{name:'Language'}).waitFor()
  await file.frameLocator('[data-plugin="mdx"]').frameLocator('iframe.plugin-frame[sandbox~="allow-scripts"]:visible')
    .getByRole('heading',{name:'Studio runtime and verification',exact:true}).waitFor()
})
