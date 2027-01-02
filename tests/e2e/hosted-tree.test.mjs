import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'
import { isolateStorage } from '../fixtures/storage-env.mjs'

test('Workspace renders a nested, paged extension tree without materializing virtual files', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-tree-'))
  const original = process.env.HOME
  process.env.HOME = temp
  isolateStorage(t)
  t.after(() => {
    if (original === undefined) delete process.env.HOME
    else process.env.HOME = original
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const { environment } = await import('../../packages/services/environment.mjs')
  const { serve } = await import('../../packages/server/index.mjs')
  const { hash } = await import('../../packages/services/files.mjs')
  const root = join(temp, 'work')
  const project = join(root, 'Store #1.site')
  fs.mkdirSync(project, { recursive: true })
  fs.writeFileSync(join(root, 'Test #1.txt'), 'fixture')
  fs.writeFileSync(join(project, 'project.json'), '{}')
  const opts = { base: process.cwd(), root, home: join(temp, '.studio') }
  const env = environment(opts)
  const cli = (...args) =>
    execFileSync(process.execPath, ['--import', new URL('../fixtures/install-terminal.mjs',import.meta.url).href, resolve('packages/cli/index.mjs'), 'extension', ...args], {
      cwd: temp,
      env: { ...process.env, NODE_PATH: resolve('node_modules') },
    })
  cli('create', 'vendor', '--standalone')
  const file = join(temp, 'vendor/package.json')
  const string = { type: 'string' }
  const object = (properties) => ({ type: 'object', properties })
  const pkg = JSON.parse(fs.readFileSync(file))
  const meta=pkg.studio
  Object.assign(meta, {
    host: 'host.mjs',
    contributes: {
      slots: [
        {
          slot: 'project.types',
          id: 'store',
          tree: true,
          match: { dir: true, extensions: ['.site'] },
          identify: { allFiles: ['project.json'] },
        },
      ],
    },
    provides: [
      {
        id: 'children',
        command: 'children',
        resourceOperation: 'list',
        expose: ['cli'],
        input: object({ uri: string, cursor: string }),
        output: object({
          items: {
            type: 'array',
            items: object({
              id: string,
              label: string,
              uri: string,
              expandable: { type: 'boolean' },
              openable: { type: 'boolean' },
            }),
          },
          nextCursor: string,
        }),
      },
    ],
  })
  fs.writeFileSync(file, JSON.stringify(pkg))
  fs.writeFileSync(
    join(temp, 'vendor/host.mjs'),
    `
    export async function execute({payload:{uri,cursor}}){
      if(uri==='studio://vendor'+${JSON.stringify(root)}+'/Store%20%231.site')return {items:[{id:'pages',label:'Virtual pages',uri:'studio://vendor/pages',expandable:true,openable:false}]}
      if(uri==='studio://vendor/pages')return cursor?{items:[{id:'two',label:'Second page',uri:'studio://vendor/pages/2'}]}:{items:[{id:'one',label:'First page',uri:'studio://vendor/pages/1'}],nextCursor:'more'}
      throw Error('Unexpected resource')
    }
  `,
  )
  cli('build', 'vendor')
  cli('pack', 'vendor')
  cli('install', './vendor-1.0.0.tgz', '--global', '--yes','-w',root)
  const app = await serve(opts, env, 0, true)
  try {
    const browser = await chromium.launch({ channel: 'chrome' })
    try {
      for (const width of [1280, 640]) {
        const page = await browser.newPage({ viewport: { width, height: 800 } })
        page.setDefaultTimeout(8000)
        await page.addInitScript(() => {
          Object.defineProperty(navigator,'clipboard',{value:{writeText:async value => {window.copied = value}}})
        })
        const errors = []
        page.on('pageerror', (e) => errors.push(e.message))
        await page.goto(app.url + '/#explorer')
        const explorer = page
          .frameLocator('[data-plugin="layout"]')
          .frameLocator('[data-plugin="explorer"][data-surface="page"]')
        if (width < 720) await explorer.getByRole('button', { name: 'Expand sidebar' }).click()
        const tree = explorer.getByRole('tree').first()
        const clipboard = () => tree.evaluate(() => window.copied)
        for (const [name, expected] of [
          ['Test #1.txt','studio://file' + root + '/Test%20%231.txt'],
          ['Store #1.site','studio://vendor' + root + '/Store%20%231.site'],
        ]) {
          await tree.getByText(name,{exact:true}).click({button:'right'})
          await explorer.getByText('Copy address',{exact:true}).hover()
          await explorer.getByText('Copy Studio address',{exact:true}).click()
          assert.equal(await clipboard(), expected)
          await tree.getByText(name,{exact:true}).click({button:'right'})
          await explorer.getByText('Copy AI instructions',{exact:true}).click()
          assert.equal(await clipboard(), expected + '\nstudio extension skill studio')
        }
        const one = tree.getByText('Test #1.txt',{exact:true})
        await one.click({button:'right'})
        await explorer.getByText('Properties',{exact:true}).click()
        await explorer.getByRole('dialog').getByText('studio://file' + root + '/Test%20%231.txt',{exact:true}).waitFor()
        await page.keyboard.press('Escape')
        assert.equal(await tree.getByRole('treeitem',{selected:true}).count(),1)
        await tree.getByText('Store #1.site',{exact:true}).click({modifiers:['Meta']})
        await one.click({button:'right'})
        await explorer.getByText('Copy AI instructions',{exact:true}).click()
        assert.equal(await clipboard(), 'studio://file' + root + '/Test%20%231.txt\nstudio://vendor' + root + '/Store%20%231.site\nstudio extension skill studio')
        await tree.getByRole('button', { name: 'Expand Store #1.site' }).click()
        await tree.getByText('Virtual pages', { exact: true }).click()
        await tree.getByText('First page', { exact: true }).waitFor()
        const first = tree.getByRole('treeitem',{name:'First page',exact:true})
        await first.getByRole('button',{name:'Copy Studio address'}).click()
        assert.equal(await clipboard(), 'studio://vendor/pages/1')
        await first.getByRole('button',{name:'Copy AI instructions'}).click()
        assert.equal(await clipboard(), 'studio://vendor/pages/1\nstudio extension skill studio')
        const more = tree.getByRole('button', { name: 'Load more', exact: true })
        assert.equal(await more.getAttribute('data-variant'), 'outline')
        await more.click()
        await tree.getByText('Second page', { exact: true }).waitFor()
        await tree.getByRole('button', { name: 'Collapse Store #1.site' }).click()
        assert.equal(await tree.getByText('First page', { exact: true }).count(), 0)
        assert.deepEqual(errors, [])
        await page.close()
      }
      assert.deepEqual(fs.readdirSync(project), ['project.json'])
    } finally {
      await browser.close()
    }
  } finally {
    app.server.close()
    app.server.closeAllConnections()
  }
})
