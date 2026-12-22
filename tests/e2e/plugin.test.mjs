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
  fs.mkdirSync(join(root, 'Probe.ai/docs'), { recursive: true })
  fs.writeFileSync(
    join(root, 'Probe.ai/studio.json'),
    JSON.stringify({ version: 1, id: 'probe', title: 'Probe', entry: './docs/home.mdx' }),
  )
  for (const suffix of ['', '-zh', '-en'])
    fs.writeFileSync(join(root, 'Probe.ai/docs/home' + suffix + '.mdx'), '# Probe')
  const opts = { base: process.cwd(), root, home: join(root, '.studio'), wid: hash(root) }
  const env = environment(opts)
  env.sync()
  const cli = (...args) =>
    execFileSync(
      process.execPath,
      [join(opts.base, 'packages/cli/index.mjs'), 'plugin', ...args, '--local'],
      { cwd: root, env: { ...process.env, NODE_PATH: join(opts.base, 'node_modules') } },
    )
  cli('create', 'resource-probe')
  const dir = join(opts.home, 'development/plugins/resource-probe')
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
      const page = await browser.newPage()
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
      await privacy.locator('[name=password]').fill('fictional-only')
      await privacy.locator('[name=repeat]').fill('fictional-only')
      await privacy.locator('[type=submit]').first().click()
      await privacy.getByRole('button', { name: 'Lock', exact: true }).waitFor()
      await page.reload()
      const overlay = layout.frameLocator('[data-plugin="privacy"][data-surface="overlay"]')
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
          '[data-plugin="interactive-document"][data-surface="settings"]',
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
        await probe.getByText('Inspect entry').click()
        const expected = following
          ? ['docs/home-en.mdx', true, 'en', 2]
          : ['docs/home.mdx', false, '', 2]
        await status.filter({ hasText: JSON.stringify(expected) }).waitFor()
      }
      assert.equal(fs.readFileSync(join(root, 'Note.ai'), 'utf8'), '# Test\nMessage body')
      assert.equal(fs.readFileSync(join(root, 'ByDefault.md'), 'utf8'), '# Test\nMessage body')
      await page.goto(app.url + '/#workspace')
      const ws = layout.frameLocator('[data-plugin="workspace"][data-surface="page"]')
      await ws.getByRole('button', { name: 'Folder actions', exact: true }).click()
      await ws.getByText('New file', { exact: true }).click()
      const dialog = ws.getByRole('dialog')
      assert.equal(await dialog.locator('form[data-dialog-form]').count(), 1)
      await dialog.getByRole('combobox').first().click()
      await ws.getByRole('option', { name: /Probe note.*\.md.*Default creator/ }).click()
      await dialog.getByRole('textbox', { name: /Name/ }).fill('ViaForm.Custom.MD2')
      await dialog.getByRole('textbox', { name: /Subject/ }).fill('From Workspace')
      await dialog.getByRole('switch', { name: 'Details' }).click()
      await dialog.getByRole('textbox', { name: /Message/ }).fill('Preserved')
      await dialog.getByRole('switch', { name: 'Open after creation' }).click()
      await dialog.getByRole('button', { name: 'Create', exact: true }).click()
      await dialog.waitFor({ state: 'hidden' })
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
