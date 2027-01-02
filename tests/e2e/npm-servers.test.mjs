import { registerHooks } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright-core'
import { main } from '../../packages/cli/main.mjs'
import { environment, base } from '../../packages/services/environment.mjs'
import { workspace } from '../../packages/cli/workspace.mjs'
test(
  'npm workers replace proxy and preview without React in the project',
  { timeout: 90000 },
  async (t) => {
    const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'npm-workers-'))
    const before = process.env.HOME
    process.env.HOME = temp
    const root = join(temp, 'work'),
      home = join(temp, '.studio')
    fs.mkdirSync(root)
    let app, browser
    const upstream = createServer((req, res) => res.end('harbor-' + req.url))
    upstream.on('upgrade', (req, s) => {
      const key = createHash('sha1')
        .update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
        .digest('base64')
      s.on('error', () => {}).write(
        'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: ' +
          key +
          '\r\n\r\n',
      )
      s.end(Buffer.from([129, 2, 87, 83]))
    })
    upstream.listen(0, '127.0.0.1')
    await once(upstream, 'listening')
    const opts = { root, base, home }
    t.after(async () => {
      await browser?.close()
      app?.server.close()
      app?.server.closeAllConnections()
      upstream.close()
      upstream.closeAllConnections()
      process.env.HOME = before
      fs.rmSync(temp, { recursive: true, force: true })
    })
    const run = async (cmd, ...args) =>
      (await promisify(execFile)(cmd, args, { cwd: root, timeout: 20000 })).stdout
    const cli = (...args) =>
      run(process.execPath, join(base, 'packages/cli/index.mjs'), ...args, '--json').then(
        JSON.parse,
      )
    const save = (name, data) => fs.writeFileSync(join(root, name), data)
    const plugins = ['harbor', 'lantern']
    save(
      'package.json',
      JSON.stringify({
        name: 'fixture',
        private: true,
        studio: {
          plugins: plugins.map((x) => 'studio-demo-' + x),
          config: {
            harbor: { routes: { game: 'http://127.0.0.1:' + upstream.address().port } },
            lantern: { service: 'game' },
          },
        },
      }),
    )
    const archives = []
    for (const name of plugins)
      archives.push(
        join(
          temp,
          JSON.parse(
            await run(
              'npm',
              'pack',
              join(base, 'examples/npm', name),
              '--json',
              '--ignore-scripts',
              '--pack-destination',
              temp,
            ),
          )[0].filename,
        ),
      )
    await run('npm', 'install', '--ignore-scripts', '--offline', '--no-audit', ...archives)
    assert(!fs.existsSync(join(root, 'node_modules/react')))
    assert.equal((await workspace(opts)).filter((x) => x.row).length, 0)
    const approve = () =>
      run(
        process.execPath,
        '--import',
        join(base, 'tests/fixtures/server-terminal.mjs'),
        '--input-type=module',
        '-e',
        'import {workspace} from ' +
          JSON.stringify(join(base, 'packages/cli/workspace.mjs')) +
          ';const rows=await workspace({root:process.cwd()});for(const p of rows)p.disposeBuild?.();if(rows.filter(p=>p.row).length!==2)process.exitCode=1',
      )
    const choice = process.env.CHOICE
    try {
      process.env.CHOICE = '2'
      await approve()
      assert.equal((await workspace(opts)).filter((p) => p.row).length, 0)
      process.env.CHOICE = '1'
      await approve()
    } finally {
      if (choice === undefined) delete process.env.CHOICE
      else process.env.CHOICE = choice
    }
    const entry = join(root, 'node_modules/studio-demo-harbor/server.mjs')
    const original = fs.readFileSync(entry)
    fs.appendFileSync(entry, '\nthrow Error("changed build")')
    const changed = await workspace(opts)
    assert.deepEqual(
      changed.filter((p) => p.row).map((p) => p.id),
      ['lantern'],
    )
    for (const p of changed) p.disposeBuild?.()
    fs.writeFileSync(entry, original)
    opts.workspaceSources = await workspace(opts)
    assert.deepEqual(
      opts.workspaceSources
        .filter((x) => x.row)
        .map((x) => x.id)
        .sort(),
      plugins,
    )
    const env = environment(opts)
    for (const id of ['proxy', 'web-preview']) env.toggle('plugin', id, false)
    save(
      'view.ts',
      'export async function mount(el:HTMLElement){el.textContent=await (await fetch("/data")).text();const ws=new WebSocket(location.origin.replace("http:","ws:")+"/ws");ws.onmessage=e=>el.append(e.data)}',
    )
    save('demo.widget', 'export function mount(el){el.textContent="Mounted without React"}')
    save('index.html', '<b>Lantern HTML</b><script type="module" src="./start.ts"></script>')
    save(
      'start.ts',
      'import {title} from "./caption";document.querySelector("b").textContent+=title',
    )
    save('caption.ts', 'export const title:string=" with project TS"')
    for (const p of opts.workspaceSources) p.disposeBuild?.()
    const guard = registerHooks({
      resolve(name, ctx, next) {
        if (/\/dist\/providers\/(proxy|web-preview)\.mjs$/.test(name))
          throw Error('Official implementation imported: ' + name)
        return next(name, ctx)
      },
    })
    t.after(() => guard.deregister())
    app = await main([root, '-p', '0', '--no-open'])
    for (const [contract, id] of [
      ['service.resolve', 'harbor'],
      ['service.lease', 'harbor'],
      ['web.preview', 'lantern'],
    ]) {
      const result = JSON.stringify(await cli('contract', 'providers', contract))
      assert(result.includes(id), result)
      assert(!result.includes(id === 'lantern' ? 'web-preview' : '"proxy"'), result)
    }
    const status = await cli('proxy', 'status')
    assert.equal(status.routes, 1)
    assert.notEqual(status.pid, process.pid)
    const resolved = await cli('proxy', 'resolve', 'game')
    assert.equal(await (await fetch(new URL('/direct', resolved.url))).text(), 'harbor-/direct')
    const list = await cli('proxy', 'list')
    assert.match(JSON.stringify(list), /game/)
    const preview = await cli('preview', 'resolve', 'view.ts')
    assert(preview.url, JSON.stringify(preview))
    browser = await chromium.launch({ channel: 'chrome' })
    const page = await browser.newPage()
    page.setDefaultTimeout(6000)
    page.on('pageerror', (e) => console.error(e.message))
    await page.goto(preview.url)
    await page.getByText('harbor-/dataWS').waitFor()
    await page.goto((await cli('preview', 'resolve', 'index.html')).url)
    await page.getByText('Lantern HTML with project TS').waitFor()
    await page.goto(app.url + '/#explorer')
    const explorer = page
      .frameLocator('[data-plugin="layout"]')
      .frameLocator('[data-plugin="explorer"][data-surface="page"]')
    await explorer.getByRole('tree').first().getByText('demo.widget', { exact: true }).click()
    await explorer
      .frameLocator('iframe[data-plugin=lantern]')
      .last()
      .frameLocator('iframe')
      .getByText('Mounted without React')
      .waitFor()
    await explorer
      .frameLocator('iframe[data-plugin=lantern]')
      .last()
      .locator('iframe[data-services~=game]')
      .waitFor()
    await cli('proxy', 'remove', 'game')
    assert.deepEqual(await cli('proxy', 'list'), [])
    await cli('proxy', 'add', 'game', 'http://127.0.0.1:' + upstream.address().port)
    assert.equal((await cli('proxy', 'status')).routes, 1)
    await run(process.execPath, join(base, 'packages/cli/index.mjs'), 'trust', 'revoke', '.')
    assert.equal((await workspace(opts)).filter((x) => x.row).length, 0)
    assert.deepEqual(fs.readdirSync(join(home, 'trust', 'servers')), [])
  },
)
