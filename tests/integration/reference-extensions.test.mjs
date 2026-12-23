import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { serve } from '../../packages/server/index.mjs'
import { environment } from '../../packages/services/environment.mjs'
import { discover } from '../../packages/services/control.mjs'
import { hash } from '../../packages/services/files.mjs'

test(
  'Install independent examples, browse virtual pages, check drafts and hand local themes to file',
  { skip: process.platform === 'win32' },
  async (t) => {
    const dir = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-demos-'))
    const previous = process.env.HOME
    process.env.HOME = dir
    t.after(() => {
      process.env.HOME = previous
      fs.rmSync(dir, { force: true, recursive: true })
    })
    const root = join(dir, 'project'),
      home = join(dir, '.studio')
    const theme = join(root, 'demo.shopify/themes/dawn')
    fs.mkdirSync(theme, { recursive: true })
    fs.writeFileSync(join(root, 'demo.shopify/project.json'), '{}')
    fs.mkdirSync(join(root, 'web.sitenera'))
    fs.writeFileSync(join(root, 'web.sitenera/project.json'), '{}')
    const cli = (...args) =>
      execFileSync(
        process.execPath,
        [
          '--import',
          new URL('../fixtures/install-terminal.mjs', import.meta.url).href,
          resolve('packages/cli/index.mjs'),
          ...args,
        ],
        {
          cwd: root,
          env: { ...process.env, NODE_PATH: resolve('node_modules') },
          encoding: 'utf8',
          stdio: 'pipe',
        },
      )
    for (const id of ['sitenera', 'shopify']) {
      fs.cpSync(resolve('examples', id), join(dir, id), { recursive: true })
      cli('extension', 'build', '../' + id)
      cli('extension', 'pack', '../' + id)
      cli('extension', 'install', './' + id + '-1.0.0.tgz', '--yes', '--global')
    }
    cli('extension','list')
    assert.match(cli('extension', 'skill', 'shopify/theme.md'), /preview/)
    const opts = { home, root }
    const app = await serve(opts, environment(opts), 0, true)
    t.after(() => {
      app.server.closeAllConnections()
      app.server.close()
    })
    const client = await discover(root, home, new URL(app.url).port)
    const call = (operation, uri, payload = {}) =>
      client.dispatch({ operation, uri, payload, channel: 'cli' })
    const site = 'studio://sitenera'+root+'/web.sitenera'
    await assert.rejects(call('read', site + '/pages//1001'))
    await assert.rejects(call('read', 'studio://shopify'+root+'/demo.shopify/pages/1/extra'))
    const pages = (await call('list', site)).items[0].uri
    const uri = (await call('list', pages)).items[0].uri
    const before = await call('read', uri)
    await call('write', uri, { text: 'New title', revision: before.revision })
    await assert.rejects(call('write', uri, { text: 'Stale', revision: before.revision }))
    assert.equal((await call('read', uri)).text, 'New title')
    assert.deepEqual(fs.readdirSync(join(root, 'web.sitenera')), ['project.json'])
    const themes = await call('list', 'studio://shopify'+root+'/demo.shopify/themes')
    assert.equal(themes.items[0].uri, 'studio://file' + theme)
    await assert.rejects(
      client.dispatch({
        channel: 'mcp',
        id: 'shopify.preview',
        payload: { project: 'demo.shopify', theme: 'dawn', start: true },
      }),
    )
  },
)
