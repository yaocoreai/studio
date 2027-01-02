import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { environment, base } from '../../packages/services/environment.mjs'
import { serve } from '../../packages/server/index.mjs'
import { prepare } from '../../packages/cli/workspace.mjs'
import { saveLanguage } from '../../packages/services/language.mjs'

test('A third-party manifest overrides language, theme and glyphs in isolated frames and falls back on removal', async (t) => {
  const dir = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-visual-'))
  const root = join(dir, 'work'),
    home = join(dir, '.studio'),
    folder = join(dir, 'visual')
  const before = process.env.HOME
  process.env.HOME = dir
  t.after(() => {
    if (before === undefined) delete process.env.HOME
    else process.env.HOME = before
    fs.rmSync(dir, { recursive: true, force: true })
  })
  for (const d of [root, folder]) fs.mkdirSync(d)
  saveLanguage('en')
  fs.mkdirSync(join(folder, 'assets'))
  fs.copyFileSync('packages/ui/shadcn/geist-sans-latin.woff2', join(folder, 'assets/test.woff2'))
  const slots = [
    { slot: 'ui.fonts', id: 'body', role: 'sans', title: 'Test font', file: 'assets/test.woff2' },
    {
      slot: 'ui.languages',
      id: 'en',
      title: 'English',
      messages: { Settings: 'Preferences test' },
    },
    {
      slot: 'ui.languages',
      id: 'zh-CN',
      title: 'Chinese',
      messages: { Settings: 'Custom locale' },
    },
    {
      slot: 'ui.themes',
      id: 'ocean',
      title: 'Ocean',
      light: { primary: '203 91% 40%' },
      metrics: { radius: 11 },
      recipes: { button: { radius: 7 } },
    },
    {
      slot: 'ui.icons',
      id: 'ink',
      title: 'Ink',
      paths: { settings: 'M1 1L22 22', 'settings-2': 'M1 1L22 22' },
    },
  ]
  fs.writeFileSync(
    join(folder, 'package.json'),
    JSON.stringify({
      name: '@example/visual',
      version: '1.0.0',
      studio: { id: 'visual', type: 'plugin', apiVersion: 1, resources: ['assets/test.woff2'], contributes: { slots } },
    }),
  )
  const provider = await prepare({ id: 'visual', folder, root })
  const packs = []
  for (const [id, row] of [['paper-icons', slots[4]], ['paper-font', slots[0]]]) {
    const source = join(dir, id)
    fs.mkdirSync(source)
    const resources = row.file ? [row.file] : []
    if (row.file) fs.cpSync(join(folder, 'assets'), join(source, 'assets'), { recursive: true })
    fs.writeFileSync(join(source, 'package.json'), JSON.stringify({
      name: '@example/' + id, version: '1.0.0',
      studio: { id, type: 'plugin', apiVersion: 1, resources,
        contributes: { slots: [{ ...row, id, title: id }] } },
    }))
    const pack = await prepare({ id, folder: source, root })
    packs.push(pack)
    t.after(() => pack.disposeBuild())
  }
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    for (const enabled of [true, false]) {
      const opts = { base, home, root, workspaceSources: enabled ? [provider, ...packs] : [] }
      const app = await serve(opts, environment(opts), 0, true)
      const p = await browser.newPage()
      p.setDefaultTimeout(6000)
      try {
        await p.goto(app.url)
        const layout = p.frameLocator('[data-plugin="layout"]')
        const label = enabled ? 'Preferences test' : 'Settings'
        const button = layout.getByRole('button', { name: label, exact: true })
        await button.waitFor()
        if (enabled) {
          await button.click()
          const menu = layout.locator('.settings-menu')
          await menu.getByText('visual', { exact: true }).waitFor()
          for (const [id, title] of [['paper-icons', 'Icon packs'], ['paper-font', 'Font packs']]) {
            assert.equal(await menu.getByText(id, { exact: true }).count(), 0)
            await layout.getByRole('button', { name: title + ' · 1' }).click()
            const row = layout.locator('.preference-row').filter({ hasText: id })
            await row.getByRole('button', { name: 'View details' }).click()
            assert.equal(await layout.locator('.extension-summary h3').innerText(), id)
            await layout.getByRole('button', { name: 'Back · Appearance' }).click()
            await row.waitFor()
          }
          const picker = layout.getByRole('combobox', { name: 'Theme', exact: true })
          await picker.click()
          await layout.getByRole('option', { name: 'Ocean', exact: true }).click()
          await p.locator('html[data-theme-id="visual:ocean"]').waitFor()
          await layout.locator('html[data-theme-id="visual:ocean"]').waitFor()
          assert.equal(
            await layout.locator('html').evaluate((el) => el.style.getPropertyValue('--radius')),
            '11px',
          )
          assert.equal(
            await layout
              .locator('[data-slot="button"]')
              .first()
              .evaluate((el) => getComputedStyle(el).borderRadius),
            '7px',
          )
          await layout.getByRole('combobox', { name: 'Font', exact: true }).click()
          await layout.getByRole('option', { name: 'Test font', exact: true }).click()
          await layout.locator('html[style*="studio-visual-body"]').waitFor()
          await p.reload()
          await p.locator('html[data-theme-id="visual:ocean"]').waitFor()
          await button.waitFor()
          assert.equal(await button.locator('svg path').first().getAttribute('d'), 'M1 1L22 22')
          saveLanguage('zh-CN')
          await p.reload()
          await layout.getByRole('button', { name: 'Custom locale', exact: true }).waitFor()
          saveLanguage('en')
        } else {
          assert(!(await layout.locator('html').getAttribute('style'))?.includes('studio-visual-body'))
          await p.locator('html[data-theme-id="theme-zinc:zinc"]').waitFor()
          assert.notEqual(await button.locator('svg path').first().getAttribute('d'), 'M1 1L22 22')
        }
      } finally {
        await p.close()
        app.server.closeAllConnections()
        app.server.close()
      }
    }
  } finally {
    await browser.close()
    provider.disposeBuild()
  }
})
