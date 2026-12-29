import { newIndex } from '../../plugins/document/src/model.ts'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

test('Independent board plugins use scoped SDK calls, events and confirmed deletion', async (t) => {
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
  const opts = { base: process.cwd(), root, home: join(root, '.studio') }
  const env = environment(opts)
  const cli = (...args) =>
    execFileSync(
      process.execPath,
      ['--import', new URL('../fixtures/install-terminal.mjs',import.meta.url).href, join(opts.base, 'packages/cli/index.mjs'), 'extension', ...args, '--local'],
      { cwd: root, env: { ...process.env, NODE_PATH: join(opts.base, 'node_modules') } },
    )

  const project = join(root, 'Probe.ax')
  fs.mkdirSync(project)
  fs.writeFileSync(
    join(project, 'index.json'),
    JSON.stringify({
      ...newIndex('Probe.ax'),project:{
      title: 'Probe',
      id: 'test-board',
      entry: './index.mdx',
      status: 'todo'},
    }),
  )
  fs.writeFileSync(join(project, 'index.mdx'), '# Example')
  for (const id of ['board-probe', 'task-reader']) {
    cli('create', id)
    const dir = join(opts.home, 'plugins', id)
    fs.cpSync(join(opts.base, 'tests/fixtures/board-probe'), dir, { recursive: true })
    if (id === 'task-reader') {
      const file = join(dir, 'plugin.json')
      const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
      manifest.id = id
      manifest.permissions = ['project.tasks.read']
      manifest.contributes.slots[0].id = id
      fs.writeFileSync(file, JSON.stringify(manifest))
    }
    execFileSync(process.execPath, [
      join(opts.base, 'node_modules/typescript/bin/tsc'),
      '--noEmit',
      '--project',
      dir,
      '--typeRoots',
      join(opts.base, 'node_modules/@types'),
    ])
    cli('deploy', id, '--yes')
  }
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
      await page.goto(app.url + '/#explorer')
      const layout = page.frameLocator('[data-plugin="layout"]')

      const ws = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]')
      await ws.getByRole('treeitem', { name: 'Probe.ax' }).locator('.tree-name').click()
      const doc = ws.frameLocator('[data-plugin="document"][data-surface="page"]')
      // The tab strip mounts before the initial project view has settled.
      await doc.locator('.board-world[aria-busy="false"]').waitFor()
      await doc.getByRole('tab', { name: 'Board' }).click()
      const probe = doc.frameLocator('[data-plugin="board-probe"]')
      const reader = doc.frameLocator('[data-plugin="task-reader"]')
      const push = async (plugin, name) => {
        await plugin.getByRole('button', { name, exact: true }).click()
        await plugin.locator('output[data-busy="false"]').first().waitFor({ state: 'attached' })
        assert.equal(await plugin.locator('output').getAttribute('data-error'), '')
      }
      const event = async (plugin, key, value) => {
        const expected = JSON.stringify({ [key]: value }).slice(1, -1)
        await plugin.locator('output').filter({ hasText: expected }).waitFor({ state: 'attached' })
      }
      try {
        await event(reader, 'status', 'denied')
        await event(reader, 'project', 'denied')
        await push(reader, 'Check')
        await reader.getByRole('button', { name: 'Restricted' }).waitFor()
        await push(probe, 'Check')
        await event(probe, 'status', 'in-progress')
        await event(probe, 'project', 'in-progress')
        await push(probe, 'Create')
        await event(probe, 'task', 'Draft@todo')
        await event(reader, 'board', '1/0')
        await push(probe, 'Update')
        await event(probe, 'task', 'Review@in-progress')
        await push(probe, 'Complete')
        await event(probe, 'completed', '1')
        await event(reader, 'task', 'Review@done')
        await doc.locator('.lane').last().getByText('Review', { exact: true }).waitFor()
        await push(probe, 'Delete')
        const cancel = layout.getByRole('button', { name: 'Cancel', exact: true })
        await cancel.click()
        await cancel.waitFor({ state: 'hidden' })
        await doc.getByText('Review', { exact: true }).waitFor()
        await push(probe, 'Delete')
        await layout.getByRole('button', { name: 'Delete task', exact: true }).click()
        for (const instance of [probe, reader]) {
          await event(instance, 'task', 'empty')
          await event(instance, 'board', '0/0')
          await event(instance, 'completed', '0')
          assert.equal(await instance.locator('output').getAttribute('data-error'), '')
        }
        await doc.getByRole('button', { name: 'Project settings', exact: true }).click()
        const overlay = layout.frameLocator(
          '[data-plugin="document"][data-surface="overlay"]',
        )
        const status = overlay.getByRole('combobox', { name: 'Status' })
        await status.waitFor()
        assert.equal(await status.innerText(), 'In progress')
        await status.click()
        await overlay.getByRole('option', { name: 'Done', exact: true }).click()
        await overlay.getByRole('button', { name: 'Save project settings' }).click()
        await event(probe, 'status', 'done')
        await event(probe, 'project', 'done')
        await event(reader, 'status', 'denied')
        await push(probe, 'Verify')
        await probe.getByRole('button', { name: 'Verified' }).waitFor()
        cli('disable', 'board-probe')
        await doc
          .locator('[data-plugin="board-probe"]')
          .waitFor({ state: 'detached', timeout: 20000 })
        await event(reader, 'status', 'denied')
        cli('enable', 'board-probe')
        await probe.getByRole('button', { name: 'Check' }).waitFor({ timeout: 20000 })
        assert.equal(await doc.locator('[data-plugin="board-probe"]').count(), 1)
        assert.deepEqual(errors, [])
      } catch (e) {
        console.log(
          'Board',
          await doc
            .locator('body')
            .innerText({ timeout: 1000 })
            .catch(() => '-'),
        )
        for (const f of [probe, reader])
          console.log(
            await f
              .locator('output')
              .evaluate((e) => e.outerHTML, undefined, { timeout: 1000 })
              .catch(() => '-'),
          )
        throw e
      }
    } finally {
      await browser.close()
    }
  } finally {
    app.server.closeAllConnections()
    app.server.close()
  }
})
