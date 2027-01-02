import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { registerHooks } from 'node:module'
import { chromium } from 'playwright-core'
import { withHosts } from '../../packages/services/host-profile.mjs'
import { serverProviders } from '../../packages/services/providers.mjs'
import { resourceRouter } from '../../packages/services/resource-router.mjs'
import { main } from '../../packages/cli/main.mjs'
import { base } from '../../packages/services/environment.mjs'

test(
  'npm host profile replaces storage, synchronous protection and identity together',
  { timeout: 120000 },
  async (t) => {
    const old = process.env.HOME
    const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'host-suite-'))
    process.env.HOME = home
    const work = join(home, 'work'),
      global = join(home, '.studio'),
      trust = join(home, '.studio-trust')
    for (const dir of [work, global, trust]) fs.mkdirSync(dir)
    let app, browser, hooks
    function close() {
      app?.server.close()
      app?.server.closeAllConnections()
      app = null
    }
    t.after(async () => {
      hooks?.deregister()
      await browser?.close()
      close()
      process.env.HOME = old
      fs.rmSync(home, { recursive: true, force: true })
    })
    const run = async (cwd, cmd, args, env = {}) =>
      (await promisify(execFile)(cmd, args, { cwd, env: { ...process.env, ...env }, timeout: 30000 }))
        .stdout
    const bin = join(base, 'packages/cli/index.mjs')
    const tty = (cwd, args, env) =>
      run(
        cwd,
        process.execPath,
        ['--import', join(base, 'tests/fixtures/host-terminal.mjs'), bin, ...args],
        env,
      )
    const cli = async (cwd, ...args) =>
      JSON.parse(await run(cwd, process.execPath, [bin, ...args, '--json']))
    const packages = ['grove', 'veil', 'keygate']
    const packed = []
    for (const id of packages)
      packed.push(
        (
          await run(global, 'npm', [
            'pack',
            '--offline',
            '--silent',
            '--ignore-scripts',
            join(base, 'examples/npm', id),
          ])
        ).trim(),
      )
    await run(global, 'npm', [
      'install',
      '--ignore-scripts',
      '--offline',
      '--no-audit',
      ...packed.map((name) => './' + name),
    ])
    const select = ['host', 'use', ...packages.map((id) => 'studio-demo-' + id)]
    await assert.rejects(tty(work, select), /keygate.json/)
    assert.deepEqual(await cli(work, 'host', 'list'), [])
    await run(work, process.execPath, [
      '--import',
      join(base, 'tests/fixtures/host-terminal.mjs'),
      join(global, 'node_modules/studio-demo-keygate/enroll.mjs'),
    ])
    await tty(work, select)
    const list = () => cli(work, 'host', 'list')
    assert.deepEqual(
      (await list()).map((r) => r.id),
      packages,
    )
    await assert.rejects(
      tty(work, ['host', 'remove', 'keygate'], { FIXTURE_RESPONSE: 'wrong' }),
      /Keygate denied/,
    )
    assert.equal((await list()).length, 3)
    await assert.rejects(tty(work, ['host', 'remove', 'grove']), /Missing startup dependency/)
    const store = join(trust, 'hosts', (await list())[2].hash, 'server.mjs')
    const saved = fs.readFileSync(store)
    fs.appendFileSync(store, '\n// changed')
    await assert.rejects(tty(work, ['host', 'remove', 'keygate']), /Host build changed/)
    fs.writeFileSync(store, saved)
    hooks = registerHooks({
      load(url, ctx, next) {
        assert(
          !/\/providers\/(authorization|privacy|local-fs)\.mjs$/.test(url),
          'Shipped provider loaded',
        )
        return next(url, ctx)
      },
    })
    fs.writeFileSync(join(work, 'demo.md'), 'sample@example.org {email:1001}')
    const active = await cli(work, 'list')
    for (const id of packages) assert(active.some((p) => p.id === id))
    for (const id of ['local-fs', 'privacy', 'authorization']) assert(!active.some((p) => p.id === id))
    const verifierStatus=await cli(work,'--safe-mode')
    assert.equal(verifierStatus.id,'keygate')
    assert.equal(verifierStatus.method,'keygate')
    assert.equal(verifierStatus.available,true)
    assert.throws(
      () =>
        withHosts({
          other: { id: 'other', server: { filesystem: 'file' } },
          'local-fs': { id: 'local-fs', server: { filesystem: 'file' } },
          privacy: { id: 'privacy', server: { filters: true } },
          authorization: { id: 'authorization', server: { verifier: true } },
        }),
      /Multiple primary/,
    )
    const bare = await serverProviders(withHosts({}), { root: work, home: global })
    assert.deepEqual([...bare.modules.keys()], ['keygate', 'grove', 'veil'])
    const { files, service } = resourceRouter(bare, { root: work, home: global }, false)
    const protectedFile = await service().read('demo.md')
    assert.equal(protectedFile.via, 'grove')
    assert.equal(protectedFile.text, '[private] [private]')
    assert.throws(() => files.previewFile('demo.md'), /Protected preview/)
    assert.throws(
      () => files.filter('file.beforeExport', 'demo.md', Buffer.from('sample@example.org')),
      /Protected export/,
    )
    assert.throws(
      () => files.filter('file.beforeImport', 'demo.md', 'sample@example.org'),
      /Protected write/,
    )
    await assert.rejects(async () =>
      service().write('demo.md', { revision: protectedFile.revision, text: 'erase' }),
    )
    assert.equal(fs.readFileSync(join(work, 'demo.md'), 'utf8'), 'sample@example.org {email:1001}')
    await service().write('plain.md', { text: 'new' })
    assert.equal(files.read('plain.md').text, 'new')
    const read = (root, name) => cli(root, 'file', 'read', 'studio://file' + join(root, name))
    app = await main([work, '-p', '0', '--no-open'])
    const data = await read(work, 'demo.md')
    assert.equal(data.storage, 'grove')
    assert.equal(data.text, '[private] [private]')
    assert.equal(data.protectedFields, true)
    browser = await chromium.launch({ channel: 'chrome' })
    const page = await browser.newPage()
    page.setDefaultTimeout(16000)
    await page.goto(app.url + '/#explorer')
    const explorer = page
      .frameLocator('[data-plugin=layout]')
      .frameLocator('[data-plugin=explorer][data-surface=page]')
    const response = page
      .waitForResponse(async (res) => {
        if (!res.url().endsWith('/api') || !res.request().postData()?.includes('demo.md')) return false
        const body = await res.text().catch(() => '')
        return (
          body.includes('[private] [private]') &&
          body.includes('grove') &&
          !body.includes('sample@example.org')
        )
      })
      .catch(() => null)
    await explorer.getByRole('tree').first().getByText('demo.md', { exact: true }).click()
    assert(await response, 'Browser must receive filtered provider response')
    await page.goto('about:blank')
    close()
    const { P1_GAME: game, P1_NOTES: notes } = process.env
    if (notes) {
      app = await main([notes, '--readonly', '-p', '0', '--no-open'])
      assert.equal((await read(notes, 'AGENTS.md')).storage, 'grove')
      await page.goto(app.url + '/#explorer')
      await explorer.getByRole('tree').first().waitFor()
      close()
      t.diagnostic('Notes read-only browser and CLI passed')
    }
    if (game) {
      await tty(game, ['trust', '.'])
      app = await main([game, '-p', '0', '--no-open'])
      assert.equal((await read(game, 'package.json')).storage, 'grove')
      const { url } = await cli(game, 'proxy', 'resolve', 'game')
      for (const path of ['debug', 'gallery']) {
        const res = await page.goto(url + path)
        assert.equal(res.status(), 200)
        if (path === 'debug')
          await page
            .locator('#engineFps')
            .filter({ hasText: /[0-9]+.*FPS/ })
            .first()
            .waitFor({ state: 'attached', timeout: 45000 })
        else
          await page
            .locator('img')
            .first()
            .evaluate((img) => img.decode(), undefined, { timeout: 30000 })
        t.diagnostic(path + ' page rendered')
      }
      close()
    }
    hooks.deregister()
    hooks = null
    await tty(work, ['host', 'remove', ...packages])
    assert.deepEqual(await list(), [])
  },
)
