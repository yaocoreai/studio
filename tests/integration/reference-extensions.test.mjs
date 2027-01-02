import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { promisify } from 'node:util'
import { execFileSync, execFile } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { workspace } from '../../packages/cli/workspace.mjs'
import { serve } from '../../packages/server/index.mjs'
import { environment } from '../../packages/services/environment.mjs'
import { discover } from '../../packages/services/control.mjs'

test(
  'Install Shopify, browse read-only virtual pages and hand local themes to the file provider',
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
    fs.cpSync(resolve('examples/plugins/shopify'), join(dir, 'shopify'), { recursive: true })
    cli('extension', 'build', '../shopify')
    cli('extension', 'pack', '../shopify')
    fs.writeFileSync(join(root,'package.json'),JSON.stringify({
      name:'example',private:true,studio:{plugins:['studio-example-shopify']},
    }))
    execFileSync('npm',['install','--offline','--ignore-scripts','--no-audit','./shopify-1.0.0.tgz'],{cwd:root})
    const opts = { home, root }
    assert.equal((await workspace(opts)).filter(p=>p.row).length,0)
    execFileSync(process.execPath,['--import',resolve('tests/fixtures/server-terminal.mjs'),
      '--input-type=module','-e',`import {workspace} from ${JSON.stringify(resolve('packages/cli/workspace.mjs'))}
        for (const p of await workspace({root:process.cwd()})) p.disposeBuild?.()`],{cwd:root})
    opts.workspaceSources = await workspace(opts)
    assert.equal(opts.workspaceSources.find(p=>p.row)?.id,'shopify')
    t.after(()=>{for(const p of opts.workspaceSources) p.disposeBuild?.()})
    const app = await serve(opts, environment(opts), 0, true)
    t.after(() => {
      app.server.closeAllConnections()
      app.server.close()
    })
    const {stdout} = await promisify(execFile)(process.execPath, [
      resolve('packages/cli/index.mjs'),'extension','skill','shopify/theme.md','--port',new URL(app.url).port,
    ],{cwd:root})
    assert.match(stdout,/preview/)
    const client = await discover(root, home, new URL(app.url).port)
    const call = (operation, uri, payload = {}) =>
      client.dispatch({ operation, uri, payload, channel: 'cli' })
    const site = 'studio://shopify' + root + '/demo.shopify'
    await assert.rejects(call('read', site + '/pages//1'))
    await assert.rejects(call('read', site + '/pages/1/extra'))
    const pages = (await call('list', site)).items.find(item => item.id === 'pages').uri
    const uri = (await call('list', pages)).items[0].uri
    const before = await call('read', uri)
    assert.equal(before.text, 'Sample pages')
    await assert.rejects(call('write', uri, { text: 'New title', revision: before.revision }))
    assert.deepEqual(await call('read', uri), before)
    assert.deepEqual(fs.readdirSync(join(root, 'demo.shopify')).sort(), ['project.json', 'themes'])
    const themes = await call('list', site + '/themes')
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
