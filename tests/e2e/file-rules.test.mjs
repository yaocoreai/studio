import { languagePack } from '../fixtures/language-pack.mjs'
const en = languagePack('en').messages
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

test('General settings control explorer visibility and Git protection', async (t) => {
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
  fs.mkdirSync(join(root, '.git'))
  fs.mkdirSync(join(root, 'generated'))
  fs.writeFileSync(join(root, '.git/HEAD'), 'example')
  fs.writeFileSync(join(root, 'hidden.txt'), 'example')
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
      const tree = name => ws.getByRole('treeitem', { name, exact: true })
      const choose = async name => {
        await ws.locator('.tree-wrap').click({ button: 'right', position: { x: 4, y: 4 } })
        const [picker] = await Promise.all([
          page.waitForEvent('filechooser'),
          ws.getByRole('menuitem', {name,exact:true}).click(),
        ])
        return picker
      }
      const files = await choose('Import files')
      assert(files.isMultiple())
      await files.setFiles({name:'Imported #1.txt',mimeType:'text/plain',buffer:Buffer.from('fixture')})
      await tree('Imported #1.txt').locator('.tree-name').click({button:'right'})
      const [copy] = await Promise.all([
        page.waitForEvent('download'),
        ws.getByRole('menuitem',{name:'Download',exact:true}).click(),
      ])
      assert.equal(copy.suggestedFilename(),'Imported #1.txt')
      assert.equal(fs.readFileSync(await copy.path(),'utf8'),'fixture')
      const folder = await choose('Import folder')
      assert(await folder.element().evaluate(el=>el.webkitdirectory))
      const source = join(temp, 'Example folder')
      fs.mkdirSync(source)
      fs.writeFileSync(join(source, 'example.txt'), 'test')
      await folder.setFiles(source)
      await tree('Example folder').waitFor()
      assert.equal(fs.readFileSync(join(root,'Example folder','example.txt'),'utf8'),'test')
      await tree('.git').locator('.tree-name').click()
      await tree('HEAD').waitFor()
      await tree('hidden.txt').waitFor()
      await tree('generated').waitFor()
      assert.equal(await layout.locator('html').getAttribute('data-density'), 'regular')
      assert.equal(await layout.getByRole('tab', { name: 'Components' }).count(), 0)
      const button = name => layout.getByRole('button', { name, exact: true })
      await tree('.git').locator('.tree-name').click({ button: 'right' })
      await ws.getByText('Delete', { exact: true }).click()
      await button('Delete permanently').click()
      await layout.getByText(/To unlock “.git”.*File rules.*Deletion protection.*and save/).first().waitFor()
      assert(fs.existsSync(join(root, '.git/HEAD')))
      await page.setViewportSize({ width: 390, height: 640 })
      await button('Go to settings').click()
      const focused = layout.getByLabel('Folders protected from deletion')
      await layout.locator('input:focus').and(focused).waitFor()
      const field = input => input.locator('..')
      const tags = input => field(input).locator('[data-slot=badge]').allTextContents()
      const clear = async input => {
        const count = (await tags(input)).length
        for (let i = 0; i < count; i++) await input.press('Backspace')
      }
      assert.deepEqual(await tags(focused), ['.git'])
      assert(fs.existsSync(join(root, '.git/HEAD')))
      await button('Appearance').click()
      const settingsSearch = layout.getByPlaceholder('Search settings')
      await page.setViewportSize({ width: 1100, height: 480 })
      await settingsSearch.waitFor()
      for (const name of ['Compact interface', 'Show components']) {
        const toggle = layout.getByRole('switch', { name, exact: true })
        assert.equal(await toggle.getAttribute('aria-checked'), 'false')
      }
      const sidebar = layout.locator('.settings-body > aside')
      const menuList = sidebar.locator('nav')
      const searchBounds = await settingsSearch.boundingBox()
      for (const offset of [60, 10000, 0]) {
        const scroll = await menuList.evaluate((el, top) => {
          el.scrollTop = top
          return el.scrollTop
        }, offset)
        if (offset) assert(scroll > 0)
        assert.deepEqual(await settingsSearch.boundingBox(), searchBounds)
        assert((await menuList.boundingBox()).y >= searchBounds.y + searchBounds.height)
      }
      for (const [name, term] of [
        ['Appearance', 'fonts'], ['Workbench', 'authentication'], ['Keyboard shortcuts', 'key sequences'],
        ['Type mappings', 'converting files'], ['File rules', 'indexing exclusions'],
        ['Plugin contracts', 'service providers'], ['Help', 'public APIs'], ['About us', 'project links'],
      ]) {
        await settingsSearch.fill(term)
        const item = menuList.getByRole('button', { name, exact: true })
        await item.click()
        const header = layout.locator('.settings-page-header')
        await header.getByText(term, { exact: false }).waitFor()
        assert.equal(await header.count(), 1)
        const description = await header.locator('div').innerText()
        await page.mouse.move(0, 0)
        await item.hover()
        await layout.getByRole('tooltip').filter({ hasText: description }).waitFor()
        await page.mouse.move(0, 0)
        await settingsSearch.fill('')
      }
      await settingsSearch.fill('GitHub')
      await button('About us').click()
      await settingsSearch.fill('')
      await page.setViewportSize({ width: 390, height: 640 })
      await layout.getByRole('heading', { name: 'Product website' }).waitFor()
      const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version
      await layout.getByText(version, { exact: true }).waitFor()
      await layout.getByRole('heading', { name: 'Version highlights' }).waitFor()
      if (version === '1.0.0-dev.4') await layout.getByText(/Read and edit selected lines/).waitFor()
      if (version === '1.0.0-dev.3') await layout.getByText(/Studio now follows your system language/).waitFor()
      if (version === '1.0.0-dev.2') await layout.getByText(/Studio now starts and finds running instances/).waitFor()
      if (version === '1.0.0-dev.1') await layout.getByText(/Browse and edit .git in the explorer/).waitFor()
      await layout.getByText(en['Thank you for contributing to Studio.']).waitFor()
      for (const [name, url] of [
        ['www.yaocoreai.com/product/studio', 'https://www.yaocoreai.com/product/studio'],
        ['yaocoreai/studio', 'https://github.com/yaocoreai/studio'],
      ]) {
        const link = layout.getByRole('link', { name, exact: true })
        assert.equal(await link.getAttribute('href'), url)
        assert.equal(await link.getAttribute('rel'), 'noopener noreferrer')
        assert(await link.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
        await page.context().route(url, route => route.fulfill({ body: 'Mock page' }))
        const opened = page.waitForEvent('popup')
        await link.click()
        const popup = await opened
        await popup.getByText('Mock page').waitFor()
        assert.equal(popup.url(), url)
        await popup.close()
      }
      await page.setViewportSize({ width: 1280, height: 800 })
      await button('Workbench').click()
      const startPage = layout.getByRole('combobox', { name: 'Start page', exact: true })
      assert.equal(await startPage.count(), 0)
      await settingsSearch.fill('Start page')
      await button('Layout').click()
      await settingsSearch.fill('')
      assert.equal(await startPage.innerText(), 'Welcome')
      await startPage.click()
      await layout.getByRole('option', { name: 'Explorer', exact: true }).click()
      await button('Workbench').click()
      await button('Layout').click()
      assert.equal(await startPage.innerText(), 'Explorer')
      await startPage.click()
      await layout.getByRole('option', { name: 'Welcome', exact: true }).click()
      await button('Workbench').click()
      await layout.getByText('Current folder', { exact: true }).waitFor()
      assert.equal(await layout.getByPlaceholder('Search types or plugins').count(), 0)
      assert.equal(await layout.getByLabel('Read-only folders').count(), 0)
      await layout.getByPlaceholder('Search settings').fill('Hidden folders')
      await button('File rules').click()
      await layout.getByPlaceholder('Search settings').fill('')
      await layout.getByRole('heading', { name: 'File and folder rules', exact: true }).waitFor()
      if (process.env.STUDIO_SETTINGS_SCREENSHOTS)
        await page.screenshot({ path: join(process.env.STUDIO_SETTINGS_SCREENSHOTS, 'file-rules.png') })
      const menu = button('File rules')
      await menu.hover()
      await layout.getByRole('tooltip').filter({hasText: 'File and folder rules'}).waitFor()
      await page.mouse.move(0, 0)
      assert(await menu.locator('span').evaluate(el => el.scrollWidth <= el.clientWidth))
      assert.equal((await menu.boundingBox()).height, (await button('Workbench').boundingBox()).height)
      await page.setViewportSize({ width: 390, height: 640 })
      const rules = layout.locator('fieldset').filter({ hasText: 'File and folder rules' })
      const folders = rules.getByLabel('Read-only folders')
      assert.equal(await folders.inputValue(), '')
      const protectedFolders = rules.getByLabel('Folders protected from deletion')
      assert.deepEqual(await tags(protectedFolders), ['.git'])
      await field(protectedFolders).getByRole('button', { name: 'Remove · .git' }).click()
      await protectedFolders.fill('test')
      await protectedFolders.press('Enter')
      assert.deepEqual(await tags(protectedFolders), ['test'])
      await folders.fill('sample，')
      await folders.evaluate(el => {
        const clipboardData = new DataTransfer()
        clipboardData.setData('text/plain', 'alpha, beta\nmy folder')
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
      })
      assert.deepEqual(await tags(folders), ['sample', 'alpha', 'beta', 'my folder'])
      await field(folders).getByRole('button', { name: 'Remove · beta' }).click()
      assert.deepEqual(await tags(folders), ['sample', 'alpha', 'my folder'])
      await clear(folders)
      await folders.fill('a'.repeat(2049))
      assert(await button('Save').isDisabled())
      await folders.fill('')
      await folders.fill('custom')
      const search = rules.getByLabel('Folders excluded from search')
      const index = rules.getByLabel('Files excluded from automatic indexing')
      assert.deepEqual(await tags(search), ['.git', 'node_modules', '.studio-trash'])
      assert.deepEqual(await tags(index), ['.DS_Store', 'Thumbs.db'])
      await clear(search)
      await clear(index)
      await search.fill('build')
      await index.fill('notes.txt')
      await button('Type mappings').click()
      const mappings = layout.getByRole('region', { name: 'Type mappings' })
      await mappings.getByPlaceholder('Search types or plugins').waitFor()
      assert(await mappings.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      await button('File rules').click()
      assert.deepEqual(await tags(index), ['notes.txt'])
      assert(await rules.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      await rules.getByRole('button', { name: 'Restore defaults' }).click()
      assert.deepEqual(await tags(index), ['.DS_Store', 'Thumbs.db'])
      assert.equal(await folders.inputValue(), '')
      assert.deepEqual(await tags(protectedFolders), ['.git'])
      const deletion = rules.getByLabel('Files protected from deletion')
      assert.equal(await deletion.inputValue(), '')
      await deletion.fill('keep.txt')
      await clear(search)
      await search.fill('vendor')
      await clear(index)
      await clear(protectedFolders)
      await rules.getByRole('alert').waitFor()
      await protectedFolders.fill('backups')
      await rules.getByLabel('Hidden files').fill('hidden.txt')
      await rules.getByLabel('Hidden folders').fill('GENERATED')
      await rules.getByLabel('Read-only files').fill('bad/name')
      assert(await rules.getByRole('button', { name: 'Save' }).isDisabled())
      await rules.getByLabel('Read-only files').fill('HEAD')
      const save = rules.getByRole('button', { name: 'Save' })
      assert(await save.evaluate(button => button.classList.contains('bg-primary')))
      await save.click()
      await tree('hidden.txt').waitFor({ state: 'detached' })
      await page.setViewportSize({ width: 1280, height: 800 })
      await tree('generated').waitFor({ state: 'detached' })
      await page.reload()
      await tree('.git').waitFor()
      assert.equal(await tree('hidden.txt').count(), 0)
      assert.equal(await tree('generated').count(), 0)
      const saved = JSON.parse(fs.readFileSync(join(opts.home, 'config.json'))).fileRules
      assert.equal(saved.deletionFiles, 'keep.txt')
      assert.equal(saved.deletionDirectories, 'backups')
      assert.equal(saved.directories, '')
      assert.equal(saved.searchDirectories, 'vendor')
      assert.equal(saved.indexFiles, '')
      await tree('.git').locator('.tree-name').click({ button: 'right' })
      await ws.getByText('Delete', { exact: true }).click()
      await button('Delete permanently').click()
      await button('Go to settings').click()
      await layout.locator('input:focus').and(rules.getByLabel('Read-only files')).waitFor()
      assert.deepEqual(await tags(rules.getByLabel('Read-only files')), ['HEAD'])
      assert(fs.existsSync(join(root, '.git/HEAD')))
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  } finally {
    app.server.closeAllConnections()
    app.server.close()
  }
})
