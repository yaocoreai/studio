import { execFileSync } from 'node:child_process'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

test('A third-party folder delegates to the file toolbar with both official containers disabled', async (t) => {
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
  const opts = {
    base: process.cwd(),
    root,
    home: join(temp, '.studio', 'projects', hash(root)),
  }
  const env = environment(opts)
  const cli = (...args) =>
    execFileSync(
      process.execPath,
      [
        '--import',
        new URL('../fixtures/install-terminal.mjs', import.meta.url).href,
        join(opts.base, 'packages/cli/index.mjs'),
        'extension',
        ...args,
        '--local',
      ],
      {
        cwd: root,
        env: { ...process.env, NODE_PATH: join(opts.base, 'node_modules') },
      },
    )

  for (const id of ['canvas', 'multilingual']) env.toggle('plugin', id, false)
  const project = join(root, 'Demo.variants')
  fs.mkdirSync(project)
  fs.writeFileSync(join(project, 'first.md'), '# First variant')
  fs.writeFileSync(join(project, 'second.md'), '# Second variant')
  fs.writeFileSync(join(root, 'Outside.txt'), 'Sibling reached')
  cli('create', 'variant-view')
  fs.cpSync('tests/fixtures/variant-view', join(opts.home, 'plugins', 'variant-view'), {
    recursive: true,
  })
  cli('deploy', 'variant-view', '--yes')
  const app = await serve(opts, env, 0, true)
  t.after(() => {
    app.server.closeAllConnections()
    app.server.close()
  })
  const browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(12000)
  await page.goto(app.url + '/#explorer')
  const ws = page
    .frameLocator('[data-plugin="layout"]')
    .frameLocator('[data-plugin="explorer"][data-surface="page"]')
  await ws
    .getByRole('treeitem', { name: 'Demo.variants', exact: true })
    .locator('.tree-name')
    .click()
  const file = ws
    .frameLocator('iframe[data-plugin="variant-view"]')
    .frameLocator('iframe[data-plugin="files"][data-surface="page"]')
  const selector = file.getByRole('combobox', { name: 'Variant' })
  assert.match(await selector.innerText(), /first.md/)
  const preview = file.frameLocator('iframe[data-plugin="variant-view"]')
  await preview.getByRole('link', { name: 'Open sibling from first.md' }).waitFor()
  await file.getByRole('button', { name: 'Edit', exact: true }).click()
  await preview.getByRole('button', { name: 'Return from variant editor' }).click()
  await selector.click()
  await file.getByRole('option', { name: 'second.md' }).click()
  await file.getByRole('combobox', { name: 'Variant' }).filter({ hasText: 'second.md' }).waitFor()
  await preview.getByRole('link', { name: 'Open sibling from second.md' }).click()
  await ws.getByRole('tab', { name: /Outside\.txt/ }).waitFor()
})
