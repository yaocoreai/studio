import { createProduct } from '../../examples/independent/create.mjs'
import { chromium } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { once } from 'node:events'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import test from 'node:test'
import assert from 'node:assert/strict'

test('Signed releases use the packaged runtime, verified explorer and a private URI receiver', async (t) => {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-release-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const env = {
    HOME: root,
    PATH: process.env.PATH,
    TMPDIR: root,
    NODE_PATH: process.env.STUDIO_PUBLIC_DEPS || resolve('node_modules'),
  }
  const kit = process.env.STUDIO_PUBLIC_KIT || resolve('.')
  if (process.env.STUDIO_PUBLIC_KIT) {
    assert(process.env.STUDIO_PUBLIC_DEPS)
    assert.deepEqual(JSON.parse(fs.readFileSync(join(kit, 'dist/catalog.json'))), {})
    for (const path of ['plugins', 'presets', 'dist/plugins', 'dist/providers', 'skills/official'])
      assert(!fs.existsSync(join(kit, path)), path)
  }
  // Reproduce the installed npm inputs, without links to the build machine.
  const modules = process.env.STUDIO_PUBLIC_MODULES || resolve('node_modules')
  const inputModules = join(root, 'node_modules')
  const stage = (name, from = modules) => {
    const input = join(from, name)
    const dest = join(inputModules, name)
    if (fs.existsSync(dest)) return
    fs.cpSync(input, dest, {
      recursive: true,
      filter: (p) => !p.startsWith(join(input, 'node_modules')),
    })
    const pkg = JSON.parse(fs.readFileSync(join(input, 'package.json')))
    for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
      const nested = join(input, 'node_modules', dep)
      if (fs.existsSync(nested)) stage(dep, join(input, 'node_modules'))
      else if (fs.existsSync(join(modules, dep))) stage(dep)
    }
  }
  for (const name of ['esbuild', '@mdx-js/mdx', 'react', 'react-dom']) stage(name)
  const cli = (...args) =>
    execFileSync(process.execPath, [join(kit, 'packages/cli/index.mjs'), ...args], {
      cwd: root,
      env,
      encoding: 'utf8',
      input: '',
    })
  const keys = generateKeyPairSync('ed25519')
  fs.writeFileSync(
    join(root, 'private.pem'),
    keys.privateKey.export({ type: 'pkcs8', format: 'pem' }),
  )
  fs.writeFileSync(join(root, 'public.pem'), keys.publicKey.export({ type: 'spki', format: 'pem' }))
  const uri = 'studio://shell/add//%23?tag=b&tag=a#part'
  createProduct(root, cli)
  const manifest = join(root, 'distribution.json')
  const product = JSON.parse(fs.readFileSync(manifest))
  fs.writeFileSync(manifest, JSON.stringify({ ...product, toolchain: 'on-demand' }))
  assert.throws(() => cli('extension', 'build', 'backend'), /signed distribution/)
  assert.throws(() => cli('distribution', 'build', 'distribution.json'), /signed product/)
  cli('distribution', 'build', 'distribution.json', '--sign-key', 'private.pem')
  fs.renameSync(inputModules, join(root, 'retired-inputs'))
  cli('distribution', 'verify', 'release', '--public-key', 'public.pem')
  const installed = JSON.parse(
    cli(
      'distribution',
      'install',
      'release',
      '--output',
      'installed',
      '--public-key',
      'public.pem',
      '--json',
    ),
  )
  const runtime = join(installed.source, 'runtime')
  assert.equal(fs.existsSync(join(runtime, 'node_modules/react')), false)
  const tools = (...args) => execFileSync(join(runtime, 'node'), [
    join(runtime, 'packages/cli/index.mjs'), 'extension', 'toolchain', ...args, '--json',
  ], { cwd: root, env: { ...env, PATH: '' }, encoding: 'utf8', stdio: 'pipe' })
  assert.equal(JSON.parse(tools('--dry-run')).status, 'missing')
  assert.throws(() => tools(), /Install Node.js 24/)
  const offline = (command) =>
    execFileSync(
      join(runtime, 'node'),
      [
        join(runtime, 'packages/cli/index.mjs'),
        'distribution',
        'command',
        'installed',
        'backend',
        command,
        '--public-key',
        'public.pem',
      ],
      { cwd: root, env, stdio: 'pipe' },
    )
  assert.throws(() => offline('activate'), /Unknown server command/)
  assert.throws(() => offline('diagnose'), /Use a local terminal/)
  assert(!fs.existsSync(join(runtime, 'dist/plugins')))
  assert.deepEqual(fs.readdirSync(join(runtime, 'dist/providers')).sort(), [
    'backend.mjs',
    'shell',
    'shell.mjs',
  ])
  assert(!fs.existsSync(join(runtime, 'dist/providers/shell/node_modules/three')))
  const explorer = join(root, 'work')
  fs.mkdirSync(explorer)
  for (const name of ['react', 'react-dom', 'scheduler', 'three'])
    fs.cpSync(join(modules, name), join(explorer, 'node_modules', name), { recursive: true })
  fs.mkdirSync(join(explorer, 'Model.cx'))
  for (const file of ['index.mdx', 'Scene.tsx'])
    fs.copyFileSync(resolve('examples/independent', file), join(explorer, 'Model.cx', file))
  fs.writeFileSync(join(explorer, 'doc.txt'), 'test data')
  fs.writeFileSync(join(explorer, 'task.md'), '- [ ] Review')
  fs.writeFileSync(join(explorer, 'secret.private'), 'fictional-hidden')
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    let firstHome
    for (const args of [
      [],
      ['--uri', 'studio://file' + explorer + '/doc.txt'],
      ['-w', join(explorer, 'doc.txt')],
      ['-w', explorer, '--readonly'],
      ['-w', explorer],
    ]) {
      const one = args[1]?.endsWith('/doc.txt')
      const server = spawn(
        join(runtime, 'node'),
        [
          join(runtime, 'packages/cli/index.mjs'),
          'distribution',
          'run',
          'installed',
          '--public-key',
          'public.pem',
          '--no-open',
          ...(one ? [] : ['--uri', uri]),
          ...args,
        ],
        {
          cwd: root,
          env: { HOME: root, TMPDIR: root, PATH: '' },
          stdio: ['ignore', 'pipe', 'inherit'],
          // Keep the signed server alive through all browser and CLI checks in this scenario.
          timeout: 120000,
        },
      )
      const done = once(server, 'exit')
      try {
        let url
        for await (const line of createInterface({ input: server.stdout }))
          if (line.startsWith('http://')) {
            url = line
            break
          }
        assert.ok(url)
        const token = (await (await fetch(url)).text()).match(/name="studio" content="([^"]+)"/)[1]
        const state = (
          await (
            await fetch(url + '/api', {
              method: 'POST',
              headers: { origin: url, 'x-studio': token },
              body: JSON.stringify({ op: 'bootstrap', args: {} }),
            })
          ).json()
        ).value
        assert.deepEqual(
          state.plugins.map((p) => p.id),
          ['welcome', 'shell', 'backend'],
        )
        assert.equal(state.plugins[0].contributions[0].slot, 'vendor.page')
        const port = new URL(url).port
        assert.deepEqual(
          JSON.parse(cli('extension', 'list', '-p', port, '--json')).map((p) => p.id),
          ['welcome', 'shell', 'backend'],
        )
        assert.deepEqual(state.plugins[1].portable.includeHidden, ['.vendor.json'])
        if (one) {
          assert.equal(state.root, explorer)
          assert.equal(state.initialResource.path, join(explorer,'doc.txt'))
          assert.equal(JSON.parse(cli('file', 'read', 'studio://file' + explorer + '/task.md', '-p', port, '--json')).text,'- [ ] Review')
          continue
        }
        assert.match(cli('extension','skill','studio','-p',port), /studio open/)
        assert.equal(
          cli('extension', 'skill', 'shell/model.md', '-p', port),
          'Open Model.cx/index.mdx',
        )
        assert.equal(state.root, args.length ? explorer : '')
        assert(!JSON.stringify(state).includes(uri))
        if (firstHome) assert.equal(state.home, firstHome)
        firstHome = state.home
        assert.equal(
          JSON.parse(cli('extension', 'call', 'shell', 'summary', '-p', new URL(url).port, '--json')),
          'from backend',
        )
        assert.throws(
          () => cli('extension', 'call', 'backend', 'lookup', '-p', new URL(url).port),
          /PERMISSION_DENIED/,
        )
        const page = await browser.newPage()
        page.setDefaultTimeout(6000)
        await page.goto(url)
        await page
          .frameLocator('[data-plugin="shell"]')
          .getByText(uri, { exact: true })
          .waitFor({ timeout: 7000 })
        await page
          .frameLocator('[data-plugin="shell"]')
          .frameLocator('iframe[srcdoc]')
          .getByText('Welcome', { exact: true })
          .waitFor()
        await page
          .frameLocator('[data-plugin="shell"]')
          .getByText('Connected · shell', { exact: true })
          .waitFor()
        const sender = page.frameLocator('[data-plugin="shell"]')
        const reader = sender.frameLocator('[data-plugin="backend"]')
        await reader.getByText('Fictional preview', { exact: true }).waitFor()
        await sender.getByText('Send message', { exact: true }).click()
        await reader.getByText('Private channel', { exact: true }).waitFor()
        const help = page
          .frameLocator('[data-plugin="shell"]')
          .getByText('Keyboard help', { exact: true })
        await page
          .frameLocator('[data-plugin="shell"]')
          .getByText('Field notes', { exact: true })
          .click()
        await page.keyboard.press('F4')
        await help.waitFor()
        await page.keyboard.press('F4')
        await help.waitFor({ state: 'hidden' })
        assert.match(await page.title(), /Sample & <Tools>$/)
        assert.equal(await page.locator('link[rel=icon]').getAttribute('href'), 'data:,')
        if (args.length) {
          const opened = JSON.parse(
            cli('open', 'doc.txt', '--json', '-w', explorer, '-p', new URL(url).port),
          )
          assert.equal(opened.status, 'ok')
          await page
            .frameLocator('[data-plugin="shell"]')
            .getByText('doc.txt', { exact: true })
            .waitFor({ timeout: 5000 })
        }
        if (args.length) {
          const port = new URL(url).port
          const target = 'studio://file' + explorer + '/doc.txt'
          const read = JSON.parse(cli('file', 'read', target, '-p', port, '--json'))
          assert.equal(read.text, 'test data')
          const redacted = JSON.parse(
            cli('file', 'read', 'studio://file' + explorer + '/secret.private', '-p', port, '--json'),
          )
          assert.equal(redacted.text, '[redacted]')
          assert.equal(redacted.editableText, false)
          assert(!JSON.stringify(redacted).includes('fictional-hidden'))
          const shell = page.frameLocator('[data-plugin="shell"]')
          await shell.getByLabel('Folder URI').fill('studio://file' + explorer)
          await shell.getByText('Browse', { exact: true }).click()
          await shell.getByText('Model.cx', { exact: true }).click()
          await shell.getByText('index.mdx', { exact: true }).click()
          const model = shell.frameLocator('iframe[title="Model preview"]')
          const pixel = () =>
            model.locator('canvas').evaluate((el) => {
              const gl = el.getContext('webgl2')
              const value = new Uint8Array(4)
              gl.readPixels(120, 60, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, value)
              return [...value]
            })
          await model.getByRole('heading', { name: /Model r[0-9]+/ }).waitFor()
          await model.locator('canvas[width="240"]').waitFor()
          assert.deepEqual(await pixel(), [0, 0, 255, 255])
          await model.getByText('Switch material').click()
          await model
            .locator('canvas')
            .evaluate(
              () =>
                new Promise((resolve) =>
                  requestAnimationFrame(() => requestAnimationFrame(resolve)),
                ),
            )
          assert.deepEqual(await pixel(), [255, 0, 0, 255])
          await shell.getByLabel('Folder URI').fill('studio://file' + explorer)
          await shell.getByText('Browse', { exact: true }).click()
          await shell.getByText('secret.private', { exact: true }).click()
          await shell.locator('textarea').waitFor()
          assert.equal(await shell.getByLabel('Document').inputValue(), '[redacted]')
          await shell.getByText('task.md', { exact: true }).click()
          const task = shell
            .getByText('- [ ] Review', { exact: true })
            .and(shell.getByRole('button'))
          await task.waitFor()
          if (!args.includes('--readonly')) {
            await task.click()
            await shell.getByText('Save', { exact: true }).click()
            await shell.getByText('Saved', { exact: true }).waitFor()
            assert.equal(fs.readFileSync(join(explorer, 'task.md'), 'utf8'), '- [x] Review')
            await page.close()
            const change = (action) => cli('extension', action, 'welcome', '-p', port)
            const active = () => JSON.parse(cli('extension', 'info', 'welcome', '-p', port, '--json')).active
            change('disable')
            assert.equal(active(), false)
            change('enable')
            assert.equal(active(), true)
            change('uninstall')
            assert.throws(active)
            change('enable')
            assert.equal(active(), true)
            continue
          }
          assert.throws(
            () => cli('extension', 'disable', 'welcome', '-p', port),
            /PERMISSION_DENIED/,
          )
          assert.equal(await task.isDisabled(), true)
          assert.throws(
            () => cli('file', 'write', target, '-p', port, '--revision', read.revision),
            /READ_ONLY/,
          )
        }
        await page.close()
      } finally {
        server.kill()
        await done
      }
    }
  } finally {
    await browser.close()
  }
})
