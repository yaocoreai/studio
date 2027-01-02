import { newIndex } from '../../plugins/canvas/src/model.ts'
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
  fs.mkdirSync(join(root, 'Probe.cx/docs'), { recursive: true })
  fs.writeFileSync(
    join(root, 'Probe.cx/index.json'),
    JSON.stringify({ ...newIndex('Probe.cx'), project:{ id:'probe',title:'Probe'} }),
  )
  for (const suffix of ['', '-zh', '-en'])
    fs.writeFileSync(join(root, 'Probe.cx/docs/home' + suffix + '.mdx'), '# Probe')
  const opts = { base: process.cwd(), root, home: join(temp,'.studio','projects',hash(root)) }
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
  assert(!fs.existsSync(join(temp,'.studio/privacy/vault/vault.json')))
  // A removed bundled plugin still has a catalog entry in the disposable environment.
  await env.manage('plugin', 'uninstall', 'sitenera')
  assert(env.inspect().some(row => row.id === 'sitenera' && row.removed))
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
      const jump = async (id, result = 'opened') => {
        await probe.getByRole('button', { name: 'Settings for ' + id }).click()
        await probe.locator('output').filter({ hasText: id + ' ' + result }).waitFor()
      }
      const menu = layout.locator('.settings-menu')
      const heading = layout.locator('.extension-summary h3')
      const closeSettings = async () => {
        await page.keyboard.press('Escape')
        await menu.waitFor({ state: 'hidden' })
      }
      await jump('missing-plugin', 'rejected')
      await jump('sitenera', 'rejected')
      assert.equal(await menu.count(), 0)
      for (const [id, title, section] of [
        ['language-de', 'Deutsch', 'Language packs'], ['theme-zinc', 'Zinc', 'Theme packs'],
      ]) {
        await jump(id)
        assert.equal(await heading.innerText(), title)
        assert.equal(await menu.locator('[aria-pressed=true]').innerText(), 'Appearance')
        assert.equal(await menu.getByText(title, { exact: true }).count(), 0)
        await layout.getByRole('button', { name: 'Back · Appearance' }).click()
        await layout.getByRole('button', { name: new RegExp(section), expanded: true }).waitFor()
        await closeSettings()
      }
      await jump('resource-probe')
      assert.equal(await heading.innerText(), 'Resource Probe')
      await layout.getByPlaceholder('Search settings').fill('Resource Probe')
      await closeSettings()
      await jump('resource-contract')
      assert.equal(await heading.innerText(), 'Resource actions')
      assert.equal(await layout.getByPlaceholder('Search settings').inputValue(), '')
      assert.equal(await menu.locator('[aria-pressed=true]').innerText(), 'Plugin contracts')
      assert.equal(await menu.getByText('Resource actions', { exact: true }).count(), 0)
      const toggle = layout.locator('.extension-summary').getByRole('switch')
      await toggle.click()
      await layout.locator('.extension-summary [role=switch][aria-checked=false]').waitFor()
      await closeSettings()
      await jump('missing-plugin', 'rejected')
      await jump('resource-contract')
      assert.equal(await heading.innerText(), 'Resource actions')
      assert.equal(await toggle.getAttribute('aria-checked'), 'false')
      await toggle.click()
      await layout.locator('.extension-summary [role=switch][aria-checked=true]').waitFor()
      await layout.getByRole('button', { name: 'Back · Plugin contracts' }).click()
      await layout.getByRole('heading', { name: 'Contract plugins' }).waitFor()
      await closeSettings()
      await layout.getByRole('button', { name: 'Settings', exact: true }).click()
      await layout.getByText('Privacy', { exact: true }).last().click()
      const privacy = layout.frameLocator('[data-plugin="privacy"][data-surface="settings"]')
      await privacy.locator('[name=password]').fill('Separate privacy vault 2026')
      await privacy.locator('[name=repeat]').fill('Separate privacy vault 2026')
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
      await probe.getByRole('button', { name: 'Inspect canvas', exact: true }).click()
      await status.filter({hasText:'Probe'}).waitFor()
      assert.equal(fs.readFileSync(join(root, 'Note.cx'), 'utf8'), '# Test\nMessage body')
      assert.equal(fs.readFileSync(join(root, 'ByDefault.md'), 'utf8'), '# Test\nMessage body')
      await page.goto(app.url + '/#explorer')
      const ws = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]')
      // Wait for the new Explorer surface to finish its first file listing before opening a menu.
      await ws.getByRole('treeitem', {name: 'ByDefault.md', exact: true}).waitFor()
      await ws.getByRole('button', { name: 'New', exact: true }).press('Enter')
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
