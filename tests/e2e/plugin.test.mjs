import { newIndex } from '../../plugins/document/src/model.ts'
import { submitResource } from '../fixtures/submit-resource.mjs'
import { execFileSync } from 'node:child_process'
import { isolateStorage } from '../fixtures/storage-env.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

test('Standalone SDK consumer creates, edits and converts through the real browser host', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-create-'))
  const before = process.env.HOME
  process.env.HOME = temp
  isolateStorage(t)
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
  fs.mkdirSync(join(root, 'Probe.ax/docs'), { recursive: true })
  fs.writeFileSync(
    join(root, 'Probe.ax/index.json'),
    JSON.stringify({ ...newIndex('Probe.ax'), project:{ id:'probe',title:'Probe',entry:'./docs/home.mdx'} }),
  )
  for (const suffix of ['', '-zh', '-en'])
    fs.writeFileSync(join(root, 'Probe.ax/docs/home' + suffix + '.mdx'), '# Probe')
  const opts = { base: process.cwd(), root, home: join(root, '.studio') }
  const env = environment(opts)
  const cli = (...args) =>
    execFileSync(
      process.execPath,
      ['--import', new URL('../fixtures/install-terminal.mjs',import.meta.url).href, join(opts.base, 'packages/cli/index.mjs'), 'extension', ...args, '--local'],
      { cwd: root, env: { ...process.env, NODE_PATH: join(opts.base, 'node_modules') } },
    )
  cli('create', 'resource-probe')
  const dir = join(opts.home, 'plugins/resource-probe')
  fs.cpSync(join(opts.base, 'tests/fixtures/resource-probe'), dir, { recursive: true })
  execFileSync(process.execPath, [
    join(opts.base, 'node_modules/typescript/bin/tsc'),
    '--noEmit',
    '--project',
    dir,
    '--typeRoots',
    join(opts.base, 'node_modules/@types'),
  ])
  cli('deploy', 'resource-probe', '--yes')
  const app = await serve(opts, env, 0, true)
  try {
    const browser = await chromium.launch(
      process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
    )
    try {
      const page = await browser.newPage({locale:'en-US'})
      page.setDefaultTimeout(10000)
      const errors = []
      page.on('pageerror', (e) => {
        console.log(e.message)
        errors.push(e.message)
      })
      await page.goto(app.url + '/#dashboard')
      const layout = page.frameLocator('[data-plugin="layout"]')
      const probe = layout
        .frameLocator('[data-plugin="dashboard"][data-surface="page"]')
        .frameLocator('[data-plugin="resource-probe"]')
      const settings = async () => {
        await layout.getByRole('button', { name: 'Settings', exact: true }).click()
        await layout.getByRole('button', { name: 'Type mappings', exact: true }).click()
        const region = layout.getByRole('region', { name: 'Type mappings', exact: true })
        await region.getByPlaceholder('Search types or plugins').fill('.md')
        return region
          .getByText('.md', { exact: true })
          .locator('../..')
          .filter({ hasText: 'Resource creation' })
      }
      await layout.getByRole('button', { name: 'Settings', exact: true }).click()
      await layout.getByText('Privacy', { exact: true }).last().click()
      const privacy = layout.frameLocator('[data-plugin="privacy"][data-surface="settings"]')
      await privacy.locator('[name=password]').fill('Fictional Vault 2026')
      await privacy.locator('[type=submit]').first().press('Enter')
      await privacy.getByRole('button', { name: 'Lock', exact: true }).waitFor()
      await page.reload()
      const overlay = layout.frameLocator('[data-plugin="privacy"][data-surface="overlay"]')
      // A ready third-party frame receives only its own state, even on a partial update.
      const grant = probe.getByText('Grant probe')
      await grant.waitFor()
      await grant.evaluate(() => {
        window.scopedUpdates = []
        window.addEventListener('message', event => {
          if (event.source !== window.top || event.data?.type !== 'state-update') return
          window.scopedUpdates.push(Object.keys(event.data.state))
        })
      })
      await layout.locator('body').evaluate(() => {
        window.top.postMessage({ type: 'persist', kind: 'state', key: 'layout.example', value: true },
          'http://127.0.0.1:' + location.port)
      })
      await grant.evaluate(() => {
        window.top.postMessage({ type: 'persist', kind: 'state', key: 'resource-probe.example', value: true },
          'http://127.0.0.1:' + location.port)
      })
      const probeFrame = await (await grant.elementHandle()).ownerFrame()
      await probeFrame.waitForFunction(() => window.scopedUpdates.some(keys => keys.includes('resource-probe.example')))
      const keys = await grant.evaluate(() => window.scopedUpdates.flat())
      assert.ok(keys.every(key => key === 'keybindings' || key.startsWith('resource-probe.')))
      await probe.getByText('Grant probe').click()
      await overlay.getByRole('button', { name: 'Cancel', exact: true }).click()
      await probe.getByText('Cancelled').waitFor()
      await probe.getByText('Grant probe').click()
      for (const scope of ['encrypt', 'decrypt']) {
        await overlay
          .getByText('· ' + scope, { exact: false })
          .first()
          .waitFor()
        await overlay.getByRole('button', { name: 'Allow', exact: true }).click()
      }
      await probe.getByText('Authorized').waitFor()
      const row = await settings()
      await row.getByRole('combobox').click()
      await layout.getByRole('option', { name: /Probe note/ }).click()
      await row.getByText(/User default/).waitFor()
      await page.reload()
      await probe.getByRole('textbox', { name: /Subject/ }).fill('Test')
      assert.equal(await probe.locator('textarea').count(), 0)
      await probe.getByRole('switch').click()
      await probe.locator('textarea').fill('Message body')
      await probe.getByText('Run probe').click()
      const status = probe.locator('output')
      await status.filter({ hasNotText: /Ready|Running/ }).waitFor()
      assert.equal(await status.innerText(), 'Verified')
      for (const following of [false, true]) {
        await layout.getByRole('button', { name: 'Settings', exact: true }).click()
        await layout.getByText('Documents', { exact: true }).last().click()
        const panel = layout.frameLocator(
          '[data-plugin="document"][data-surface="settings"]',
        )
        const toggle = panel.getByRole('switch', { name: 'Follow interface language' })
        assert.equal(await toggle.isChecked(), !following)
        // The settings iframe starts at 1px until the host applies its measured height.
        const frame = await (await toggle.elementHandle()).ownerFrame()
        await frame.waitForFunction(() => window.innerHeight > 1 && document.fonts.status === 'loaded')
        await toggle.scrollIntoViewIfNeeded()
        const saved = page.waitForResponse((response) => {
          if (!response.url().endsWith('/api') || response.request().method() !== 'POST') return false
          const { op, args } = response.request().postDataJSON()
          return op === 'config' && args.key === 'followDocumentLanguage' && args.value === following
        })
        await toggle.click()
        assert((await saved).ok())
        await page.reload()
        // A parent frame may still scroll during reload. Activate the focused
        // button directly so a layout shift cannot redirect a pointer click.
        await probe.getByRole('textbox', {name:/Subject/}).waitFor()
        await status.filter({hasText:'Ready'}).waitFor()
        await probe.getByRole('button', { name: 'Inspect entry', exact: true }).press('Enter')
        const expected = following
          ? ['docs/home-en.mdx', true, 'en', 2]
          : ['docs/home.mdx', false, '', 2]
        await status.filter({ hasNotText: /^(Ready|Inspecting)$/ }).waitFor()
        assert.equal(await status.innerText(), JSON.stringify(expected))
      }
      assert.equal(fs.readFileSync(join(root, 'Note.ax'), 'utf8'), '# Test\nMessage body')
      assert.equal(fs.readFileSync(join(root, 'ByDefault.md'), 'utf8'), '# Test\nMessage body')
      await page.goto(app.url + '/#explorer')
      const ws = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]')
      // Wait for the new Explorer surface to finish its first file listing before opening a menu.
      await ws.getByRole('treeitem', {name: 'ByDefault.md', exact: true}).waitFor()
      await ws.getByRole('button', { name: 'Folder actions', exact: true }).press('Enter')
      await ws.getByText('New file', { exact: true }).click()
      const dialog = ws.getByRole('dialog')
      assert.equal(await dialog.locator('form[data-dialog-form]').count(), 1)
      await dialog.getByRole('combobox').first().click()
      await ws.getByRole('option', { name: /Probe note.*\.md.*Default creator/ }).click()
      const filename = dialog.getByRole('textbox', { name: /Name/ })
      await filename.fill('Invalid:Name')
      assert(await dialog.getByRole('button', { name: 'Create', exact: true }).isDisabled())
      await filename.fill('ViaForm.Custom.MD2')
      await dialog.getByRole('textbox', { name: /Subject/ }).fill('From Workspace')
      await dialog.getByRole('switch', { name: 'Details' }).click()
      await dialog.getByRole('textbox', { name: /Message/ }).fill('Preserved')
      await dialog.getByRole('switch', { name: 'Open after creation' }).click()
      await submitResource(page, dialog, 'ViaForm.Custom.MD2')
      assert.equal(
        fs.readFileSync(join(root, 'ViaForm.Custom.MD2'), 'utf8'),
        '# From Workspace\nPreserved',
      )
      await page.goto(app.url + '/#dashboard')
      cli('disable', 'resource-probe')
      await page.reload()
      const stale = await settings()
      await stale.getByText(/Unavailable.*resource-probe.*Markdown/).waitFor()
      assert.equal(await layout.locator('iframe[data-plugin="resource-probe"]').count(), 0)
      cli('enable', 'resource-probe')
      await page.reload()
      const restored = await settings()
      await restored.getByText(/User default/).waitFor()
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  } finally {
    app.server.closeAllConnections()
    app.server.close()
  }
})
