import { grantServer } from '../../packages/services/server-consent.mjs'
import { isolateStorage } from '../fixtures/storage-env.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

test('Explorer opens a Markdown file from two mounted services', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-mount-'))
  const previous = process.env.HOME
  process.env.HOME = temp
  isolateStorage(t)
  t.after(() => {
    process.env.HOME = previous
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const { environment } = await import('../../packages/services/environment.mjs')
  const { serve } = await import('../../packages/server/index.mjs')
  const root = join(temp, 'files')
  fs.mkdirSync(join(root, 'demo.mockftp'), { recursive: true })
  fs.writeFileSync(join(root, 'demo.mockftp/config.json'), '{"version":1}')
  const { prepare } = await import('../../packages/cli/workspace.mjs')
  const workspaceSources = await Promise.all(
    ['mockftp', 'mockgit'].map((id) => {
      const folder = join(temp, id)
      fs.mkdirSync(folder)
      fs.writeFileSync(
        join(folder, id + '.mjs'),
        `export async function mount(){
    return {identity:'${id}',list(path){return ${id === 'mockftp' ? "path==='/'?[{name:'repo.mockgit',dir:true}]:[{name:'config.json',dir:false}]" : "[{name:'demo.md',dir:false},{name:'other.md',dir:false}]"}},
      read(path){return {text:path.endsWith('.json')?'{"version":1}':path.endsWith('other.md')?'# Arrived':'[Visit](./other.md)',revision:'1'}}}
   }`,
      )
      const studio = {
        id,
        apiVersion: 1,
        type: 'plugin',
        permissions: ['read', 'system.native.run'],
        mount: { entry: id + '.mjs', extension: '.' + id, version: 1, config: 'config.json' },
      }
      fs.writeFileSync(
        join(folder, 'package.json'),
        JSON.stringify({ name: id, version: '1.0.0', studio }),
      )
      return prepare({ ...studio, root, folder })
    }),
  )
  for (const source of workspaceSources) grantServer(source)
  const opts = { root, base: process.cwd(), home: join(temp, '.studio'), workspaceSources }
  const app = await serve(opts, environment(opts), 0, true)

  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(async () => {
    await browser.close()
    app.server.close()
    app.server.closeAllConnections()
  })
  const page = await browser.newPage()
  page.setDefaultTimeout(7500)
  await page.goto(app.url + '/#explorer')
  const explorer = page
    .frameLocator('[data-plugin="layout"]')
    .frameLocator('[data-plugin="explorer"][data-surface="page"]')
  const tree = explorer.getByRole('tree').first()
  await tree.getByRole('button', { name: 'Expand demo.mockftp' }).click()
  await tree.getByText('repo.mockgit', { exact: true }).click()
  await tree.getByText('demo.md', { exact: true }).click()
  const viewer = explorer.frameLocator('iframe[data-plugin="files"][data-surface="page"]:visible').last()
  await viewer.getByRole('link', { name: 'Visit' }).click()
  await viewer.getByText('Arrived', { exact: true }).waitFor()
  assert.deepEqual(fs.readdirSync(join(root, 'demo.mockftp')), ['config.json'])
})
