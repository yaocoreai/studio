import { utils, write } from 'xlsx'
import { createHmac } from 'node:crypto'
import { zipSync, strToU8, unzipSync } from 'fflate'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

test('Office previews stay local until confirmed in the Files view', async (t) => {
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
  const root = join(temp, 'work')
  fs.mkdirSync(root)
  const browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  try {
    const source = await browser.newPage()
    await source.setContent('<p>Converted sample</p>')
    const pdf = await source.pdf()
    await source.setContent('<p>Studio conversion test</p>')
    const testPDF = await source.pdf()
    await source.close()
    const wordNS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
    const relNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
    const document = zipSync({
      '_rels/.rels': strToU8(
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${relNS}/officeDocument" Target="word/document.xml"/></Relationships>`,
      ),
      'word/_rels/document.xml.rels': strToU8(
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${relNS}/header" Target="header1.xml"/><Relationship Id="rId2" Type="${relNS}/hyperlink" TargetMode="External" Target="https://example.invalid/"/></Relationships>`,
      ),
      'word/header1.xml': strToU8(
        `<w:hdr xmlns:w="${wordNS}"><w:p><w:r><w:t>Header sample</w:t></w:r></w:p></w:hdr>`,
      ),
      'word/document.xml': strToU8(
        `<w:document xmlns:w="${wordNS}" xmlns:r="${relNS}"><w:body><w:p><w:r><w:t>Local sample</w:t></w:r></w:p><w:p><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:hyperlink r:id="rId2"><w:r><w:t>Second page</w:t></w:r></w:hyperlink></w:p><w:sectPr><w:headerReference w:type="default" r:id="rId1"/><w:pgSz w:w="12240" w:h="15840"/></w:sectPr></w:body></w:document>`,
      ),
    })
    fs.writeFileSync(join(root, 'Sample.docx'), document)
    fs.writeFileSync(
      join(root, 'Slides.pptx'),
      zipSync({
        'ppt/slides/slide1.xml': strToU8(
          '<sld><bg><srgbClr val="102030"/></bg><sp><spPr><xfrm><off x="0" y="0"/><ext cx="12192000" cy="6858000"/></xfrm></spPr><p><r><rPr sz="2400"><srgbClr val="FFFFFF"/></rPr><t>Slide sample</t></r></p></sp></sld>',
        ),
      }),
    )
    const book = utils.book_new()
    const data = utils.aoa_to_sheet([[1729, 0.25], ['Merged']])
    data.B1.z = '0%'
    data['!merges'] = [utils.decode_range('A2:B2')]
    utils.sheet_add_aoa(data, [['Beyond limits']], { origin: 'DZ10000' })
    utils.book_append_sheet(book, data, 'Sales')
    utils.book_append_sheet(book, utils.aoa_to_sheet([['Other sheet']]), 'Notes')
    fs.writeFileSync(join(root, 'Table.xlsx'), write(book, { type: 'buffer', bookType: 'xlsx' }))
    const jwt = 'fictional-sample-secret'
    let tests = 0
    let wrongPDF = true
    let calls = 0
    const origin = 'https://office.example.invalid'
    const send = globalThis.fetch
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      if (!String(url).startsWith(origin)) return send(url, options)
      assert.equal(url, origin + '/converter/from-file')
      const form = await new Request(url, options).formData()
      const [header, payload, signature] = form.get('token').split('.')
      assert.equal(
        createHmac('sha256', jwt)
          .update(header + '.' + payload)
          .digest('base64url'),
        signature,
      )
      const bytes = new Uint8Array(await form.get('file').arrayBuffer())
      const content = new TextDecoder().decode(unzipSync(bytes)['word/document.xml'])
      if (content.includes('Studio conversion test')) {
        tests++
        assert(!content.includes('Local sample'))
        return new Response(wrongPDF ? pdf : testPDF)
      } else {
        calls++
        assert.deepEqual(bytes, document)
      }
      return new Response(pdf, { headers: { 'Content-Type': 'application/octet-stream' } })
    })
    const opts = { base: process.cwd(), root, home: join(root, '.studio') }
    const env = environment(opts)
    const folder = join(opts.home, 'cache', hash(opts.root))
    fs.mkdirSync(folder, { recursive: true })
    const file = { name: 'Sample.docx', path: 'Sample.docx', ext: '.docx', dir: false }
    fs.writeFileSync(
      join(folder, 'state.json'),
      JSON.stringify({
        tabs: [
          file,
          ...['Slides.pptx', 'Table.xlsx'].map((name) => ({
            path: name,
            name,
            ext: name.slice(-5),
            dir: false,
          })),
        ],
        active: file.path,
        sidebar: false,
      }),
    )
    const app = await serve(opts, env, 0, true)
    try {
      const page = await browser.newPage()
      page.setDefaultTimeout(10000)
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (text) => {
              window.copiedFixture = text
            },
          },
        })
      })
      await page.goto(app.url + '/#explorer')
      const layout = page.frameLocator('[data-plugin="layout"]')
      const ws = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]')
      const view = ws.frameLocator('iframe[data-plugin="files"][data-surface="page"]:visible')
      const toolbar = view.locator('.bar')
      const status = view.locator('footer')
      const word = view.frameLocator('iframe[title=DOCX]')
      const local = word.getByText('Local sample', { exact: true })
      await local.waitFor()
      await word.getByText('Header sample').first().waitFor()
      await word.getByText('Second page').waitFor()
      assert.equal(await word.locator('section.docx').count(), 2)
      assert.equal(await word.locator('a[href]').count(), 0)
      const office = view.getByRole('button', { name: 'ONLYOFFICE', exact: true })
      assert.equal(await office.count(), 0)
      const size = () =>
        view.locator('iframe[title=DOCX]').evaluate((el) => parseFloat(getComputedStyle(el).zoom))
      const initial = await size()
      await toolbar.getByRole('button', { name: 'Zoom in', exact: true }).click()
      await status.getByText('125%', { exact: true }).waitFor()
      assert((await size()) > initial)
      await ws.getByText('Slides.pptx', { exact: true }).first().click()
      const slide = view.getByText('Slide sample', { exact: true })
      await slide.waitFor()
      await status.getByText('100%', { exact: true }).waitFor()
      const before = await slide.evaluate((el) => el.getBoundingClientRect().height)
      await toolbar.getByRole('button', { name: 'Zoom in', exact: true }).click()
      await status.getByText('125%', { exact: true }).waitFor()
      assert((await slide.evaluate((el) => el.getBoundingClientRect().height)) > before)
      await ws.getByText('Table.xlsx', { exact: true }).first().click()
      await view.getByRole('cell', { name: '1729' }).waitFor()
      await view.getByRole('columnheader', { name: 'A', exact: true }).waitFor()
      await view.getByRole('cell', { name: '25%' }).waitFor()
      assert.equal(await view.locator('[data-cell=B2]').count(), 0)
      assert((await view.getByRole('cell').count()) < 1500)
      const grid = view.getByRole('table')
      await view.locator('[data-cell=A1]').click()
      await view.locator('[data-cell=B1]').click({ modifiers: ['Shift'] })
      await status.getByText('A1–B1', { exact: true }).waitFor()
      await status.getByText('1729', { exact: true }).waitFor()
      assert.equal(await view.getByRole('tablist').count(), 0)
      await toolbar.getByRole('button', { name: 'Copy', exact: true }).click()
      assert.equal(await grid.evaluate(() => window.copiedFixture), '1729\t25%')
      await grid.evaluate(() => { window.copiedFixture = '' })
      await grid.press('Control+c')
      assert.equal(await grid.evaluate(() => window.copiedFixture), '1729\t25%')
      const handle = view
        .getByRole('columnheader', { name: 'A', exact: true })
        .getByRole('separator')
      const start = await handle.boundingBox()
      await page.mouse.move(start.x + 4, start.y + 4)
      await page.mouse.down()
      await page.mouse.move(start.x + 44, start.y + 4)
      await page.mouse.up()
      assert((await handle.boundingBox()).x > start.x + 30)
      await grid.evaluate((el) => el.scrollTo(el.scrollWidth, el.scrollHeight))
      await view.getByText('Beyond limits').waitFor()
      await page.setViewportSize({ width: 600, height: 740 })
      const worksheet = toolbar.getByRole('combobox', { name: 'Worksheet' })
      await worksheet.click()
      await view.getByRole('option', { name: 'Notes' }).click()
      await view.getByRole('cell', { name: 'Other sheet' }).waitFor()
      await status.getByText('A1', { exact: true }).waitFor()
      await status.getByText('Other sheet', { exact: true }).waitFor()
      assert(await grid.evaluate((el) => el.previousElementSibling.matches('.bar') &&
        el.nextElementSibling.matches('footer')))
      await page.setViewportSize({ width: 1280, height: 720 })
      await ws.getByText('Sample.docx', { exact: true }).first().click()
      await local.waitFor()
      await layout.getByRole('button', { name: 'Settings', exact: true }).click()
      await layout.getByText('Privacy', { exact: true }).last().click()
      const privacy = layout.frameLocator('[data-plugin="privacy"][data-surface="settings"]')
      await privacy.locator('[name=password]').fill('fictional-only')
      await privacy.locator('[name=repeat]').fill('fictional-only')
      await privacy.locator('[type=submit]').first().press('Enter')
      await privacy.getByRole('button', { name: 'Lock', exact: true }).waitFor()
      const overlay = layout.frameLocator('[data-plugin="privacy"][data-surface="overlay"]')
      const allow = overlay.getByRole('button', { name: 'Allow', exact: true })
      await layout.getByText('Files', { exact: true }).last().click()
      const panel = layout.frameLocator('[data-plugin="files"][data-surface="settings"]')
      const input = panel.getByPlaceholder('https://office.example.com/converter/from-file')
      await input.waitFor()
      const password = panel.locator('input[type=password]')
      await input.fill(origin)
      await password.fill(jwt)
      const probe = panel.getByRole('button', { name: 'Test connection', exact: true })
      await probe.press('Enter')
      await panel.getByText(/Test failed/).waitFor()
      wrongPDF = false
      await probe.press('Enter')
      const success = panel.getByText('Direct upload and PDF conversion succeeded.')
      await success.waitFor()
      assert.equal(tests, 2)
      const configPath = join(temp, '.studio', 'office-preview.json')
      assert(!fs.existsSync(configPath))
      await panel.getByRole('button', { name: 'Save', exact: true }).press('Enter')
      await allow.click()
      await panel.getByText('Saved', { exact: true }).waitFor()
      await panel.getByRole('switch', { name: 'Remove saved JWT secret' }).waitFor()
      assert.equal(await password.inputValue(), '')
      const config = fs.readFileSync(configPath, 'utf8')
      assert(!config.includes(jwt))
      assert(JSON.parse(config).encrypted)
      await probe.press('Enter')
      await overlay.getByRole('button', { name: 'Cancel', exact: true }).click()
      await panel.getByText('Access denied', { exact: true }).waitFor()
      assert.equal(tests, 2)
      await probe.press('Enter')
      await allow.click()
      await success.waitFor()
      assert.equal(tests, 3)
      await page.setViewportSize({ width: 580, height: 760 })
      await probe.scrollIntoViewIfNeeded()
      assert(
        await input.evaluate(
          (el) =>
            el.ownerDocument.body.scrollWidth <= el.ownerDocument.documentElement.clientWidth + 1,
        ),
      )
      await page.setViewportSize({ width: 1280, height: 720 })
      await page.reload()
      await office.click()
      await view.getByText(origin + '/converter/from-file', { exact: true }).waitFor()
      await view.getByRole('button', { name: 'Cancel', exact: true }).click()
      assert.equal(calls, 0)
      await office.click()
      await view.getByRole('button', { name: 'Send for conversion' }).click()
      await allow.click()
      await view.getByText('Converted sample').waitFor()
      assert.equal(calls, 1)
      await view.getByRole('button', { name: 'Local preview' }).click()
      await local.waitFor()
    } finally {
      app.server.closeAllConnections()
      app.server.close()
    }
  } finally {
    await browser.close()
  }
})
