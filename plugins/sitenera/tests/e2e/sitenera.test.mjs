import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { fileUri } from '../../../../packages/contracts/uri.mjs'
import { installationRequest } from '../../../../plugins/sitenera/envelope.mjs'
import { devSource, cloudSource } from '../../../../tests/fixtures/sitenera-dev.mjs'
import { createHash } from 'node:crypto'
import { unzipSync, zipSync, strToU8 } from 'fflate'
import test from 'node:test'
import { fixture as siteFixture } from '../../../../tests/fixtures/sitenera.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { isolateStorage } from '../../../../tests/fixtures/storage-env.mjs'

test('Sitenera setup, declined access and separate Codex sharing', async (t) => {
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-site-ui-'))
  const before = process.env.HOME
  process.env.HOME = home
  isolateStorage(t)
  t.after(() => {
    if (before === undefined) delete process.env.HOME
    else process.env.HOME = before
    fs.rmSync(home, { recursive: true, force: true })
  })
  const { environment } = await import('../../../../packages/services/environment.mjs')
  const { serve } = await import('../../../../packages/server/index.mjs')
  const root = join(home, 'work')
  const siteId = '11111111-2222-4333-8444-555555555555'
  for (const [name, config] of [
    ['Local', { version: 3 }],
    [
      'Standalone',
      {
        version: 3,
        name: 'Standalone',
        theme: 'linen',
        service: { mode: 'local' },
        admin: { mode: 'local' },
      },
    ],
    ['Import', { version: 3 }],
    ['GitSite', { version: 3 }],
    ['Backup', { version: 3 }],
    ['Connect', { version: 3 }],
    [
      'Remote',
      {
        version: 3,
        render: 'ssr',
        cloudflare: {
          accountId: 'a'.repeat(32),
          origin: 'https://cms.example',
          workers: { web: 'demo-web', admin: 'demo-admin' },
        },
        site: { id: siteId },
        service: { url: 'https://cms.example' },
      },
    ],
  ]) {
    const folder = join(root, name + '.sitenera')
    fs.mkdirSync(folder, { recursive: true })
    fs.writeFileSync(join(folder, 'project.json'), JSON.stringify({ version: 2, ...config }))
  }
  devSource(root, 'Standalone.sitenera')
  cloudSource(root, 'Remote.sitenera')
  const { snapshot, stage, sources } = siteFixture(t, siteId)
  const assets = {
    'assets/nested/pixel.png': Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
    'assets/sample.mp4': Buffer.alloc(320 * 1024, 0xfe),
    'assets/body.woff2': fs.readFileSync('packages/ui/shadcn/geist-sans-latin.woff2'),
  }
  fs.mkdirSync(join(stage, 'themes/linen/assets/nested'), { recursive: true })
  for (const [name, data] of Object.entries(assets))
    fs.writeFileSync(join(stage, 'themes/linen', name), data)
  const edited = {
    ...assets,
    'assets/sample.mp4': Buffer.alloc(320 * 1024, 0xfd),
    'assets/body.woff2': fs.readFileSync('packages/ui/shadcn/geist-mono-latin.woff2'),
  }
  const hashes = Object.fromEntries(
    Object.entries(edited).map(([name, data]) => [
      name,
      createHash('sha256').update(data).digest('hex'),
    ]),
  )
  let revision = 'b'.repeat(64)
  const remote = { ...assets }
  let writes = 0
  let rejectUpload = false
  let downloads = 0
  const webunit = process.env.STUDIO_TEST_WEBUNIT
  const sandbox = join(home, 'runtime')
  fs.cpSync(join(stage, 'themes'), join(root, 'Remote.sitenera/themes'), {
    recursive: true,
  })
  if (webunit) {
    fs.unlinkSync(join(root, 'Remote.sitenera/themes/linen/assets/nested/pixel.png'))
    delete remote['assets/sample.mp4']
    remote['assets/body.woff2'] = fs.readFileSync('packages/ui/shadcn/geist-mono-latin.woff2')
    fs.mkdirSync(join(sandbox, 'node_modules/wrangler/bin'), {
      recursive: true,
    })
    for (const name of ['package-lock.json', 'apps', 'packages'])
      fs.symlinkSync(join(webunit, name), join(sandbox, name))
    for (const name of fs.readdirSync(join(webunit, 'node_modules'))) {
      if (name !== 'wrangler' && !name.startsWith('.'))
        fs.symlinkSync(join(webunit, 'node_modules', name), join(sandbox, 'node_modules', name))
    }
    fs.writeFileSync(
      join(sandbox, 'node_modules/wrangler/bin/wrangler.js'),
      `
      const fs=require('node:fs')
      const [, , command,action,dir,flag,project,branchFlag,branch]=process.argv
      if(branch==='main'){
        if(command!=='pages'||action!=='deploy'||!/^sn-north-example-[a-f0-9]+-pages$/.test(project)||fs.existsSync(dir+'/_worker.js')||!fs.existsSync(dir+'/index.html'))process.exit(1)
        fs.writeFileSync(process.env.WRANGLER_OUTPUT_FILE_PATH,JSON.stringify({type:'pages-deploy',deployment_id:'production',pages_project:project,url:'https://managed.pages.dev'}))
        fs.appendFileSync(process.env.HOME+'/mock-managed',branch)
        process.exit(0)
      }
      if(command!=='pages'||action!=='deploy'||flag!=='--project-name'||project!=='north'||branchFlag!=='--branch'||branch!=='review'||
        !fs.existsSync(dir+'/_worker.js')||!fs.readFileSync(dir+'/index.html','utf8').includes('NORTH WORKS')||
        process.env.CLOUDFLARE_ACCOUNT_ID!=='a'.repeat(32)||process.env.CLOUDFLARE_API_TOKEN)process.exit(1)
      for (const [name,data] of Object.entries(${JSON.stringify(hashes)})) {
        if(require('node:crypto').createHash('sha256').update(fs.readFileSync(dir+'/'+name)).digest('hex')!==data) process.exit(1)
      }
      fs.writeFileSync(process.env.WRANGLER_OUTPUT_FILE_PATH,JSON.stringify({type:'pages-deploy',deployment_id:'demo',pages_project:project,url:'https://demo.north.pages.dev'}))
      fs.appendFileSync(process.env.HOME+'/mock-upload',branch)
    `,
    )
  }
  const opts = {
    base: process.cwd(),
    root,
    home: join(home, '.studio'),
    keyBase: home,
  }
  const { vault } = await import('../../../../plugins/privacy/server/vault.mjs')
  const fixture = vault(opts)
  fixture.run({
    action: 'create',
    password: 'Fictional Vault 2026',
    local: true,
  })
  fixture.lock()
  const app = await serve(opts, environment(opts), 0, true)
  t.after(() => {
    app.server.closeAllConnections()
    app.server.close()
  })
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
  })
  page.setDefaultTimeout(9000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text
        },
      },
    }),
  )
  await page.goto(app.url + '/#explorer')
  const layout = page.frameLocator('[data-plugin="layout"]')
  const explorer = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]')
  const tree = explorer.getByRole('tree').first()
  const view = explorer.frameLocator('[data-plugin="sitenera"]:visible').last()
  const button = (name) => view.getByRole('button', { name, exact: true })
  const selection = async (name, leaf) => {
    const uri = fileUri(join(root, name + '.sitenera')).replace(
      'studio://file/',
      'studio://sitenera/',
    )
    const args = leaf
      ? [join(process.cwd(), 'packages/cli/index.mjs'), 'file', 'read', uri + '/' + leaf]
      : [join(process.cwd(), 'tools/sitenera/pipeline.mjs'), 'selection', uri]
    const result = await promisify(execFile)(
      process.execPath,
      [...args, '--json', '--port', new URL(app.url).port],
      { cwd: root, env: { ...process.env, HOME: home } },
    )
    return JSON.parse(result.stdout)
  }
  // Translate CSS pixels inside the scaled preview to real browser coordinates.
  const editSelection = async (pick, value) => {
    const uri = fileUri(join(root, 'Local.sitenera')).replace(
      'studio://file/',
      'studio://sitenera/',
    )
    const result = promisify(execFile)(
      process.execPath,
      [
        join(process.cwd(), 'tools/sitenera/pipeline.mjs'),
        Buffer.isBuffer(value) ? 'image' : 'edit',
        uri,
        '--revision',
        pick.revision,
        '--port',
        new URL(app.url).port,
        '--json',
      ],
      { cwd: root, env: { ...process.env, HOME: home } },
    )
    result.child.stdin.end(Buffer.isBuffer(value) ? value : JSON.stringify(value))
    return JSON.parse((await result).stdout)
  }
  const clickHeader = async (tag = 'header') => {
    const iframe = view.locator('iframe[title="Start SSR preview"]')
    const header = iframe.contentFrame().locator(tag + '[data-studio-src]')
    // Wait for the instrumented element after Vite navigation before measuring the preview.
    await header.waitFor({ state: 'visible', timeout: 5000 })
    await iframe.evaluate((el) => el.parentElement.scrollIntoView({ block: 'center' }), undefined, {
      timeout: 5000,
    })
    const [x, y] = await header.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      return [(rect.left + rect.width / 2) / innerWidth, (rect.top + rect.height / 2) / innerHeight]
    })
    const box = await iframe.boundingBox()
    await page.mouse.click(box.x + x * box.width, box.y + y * box.height)
  }
  async function selectPreviewElement(tag, site = 'Local') {
    // Vite can navigate again after the preview iframe receives new HTML.
    let last
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await clickHeader(tag)
        const pick = await selection(site)
        if (pick.element.tag === tag) return pick
      } catch (e) {
        last = e
      }
    }
    throw Error('Unable to select ' + tag, { cause: last })
  }
  const selectTemplate = () =>
    view.locator('[data-tree-path="templates/page/render.astro"]').click()
  const replaceCode = async (text) => {
    await view
      .locator('.sitenera-panes .monaco-editor .view-lines, .sitenera-panes textarea.editor')
      .first()
      .click()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.insertText(text)
  }
  await tree.getByText('Local.sitenera', { exact: true }).click()
  const children = (name) => fs.readdirSync(join(root, name + '.sitenera')).sort()
  assert.equal(await button('Create a new website').getAttribute('data-variant'), 'outline')
  await button('Create a new website').click()
  await view.getByLabel('Website name').fill('North Works')
  await button('Continue').click()
  await button('Open editor').waitFor()
  assert.deepEqual(children('Local'), ['project.json'])
  await button('Open editor').click()
  await view.getByText('North Works', { exact: true }).first().waitFor()
  assert(!children('Local').includes('source') && !children('Local').includes('sync.json'))
  if (webunit) {
    const dir = join(root, 'Local.sitenera/source')
    fs.mkdirSync(dir)
    for (const file of ['apps', 'packages', 'node_modules', 'package-lock.json'])
      fs.symlinkSync(join(sandbox, file), join(dir, file))
    await button('Edit source').click()
    await button('Save locally').waitFor()
    assert.equal(await view.locator('iframe[title="Start SSR preview"]').count(), 0)
    await button('Start').click()
    await button('Confirm run').click({ timeout: 15000 })
    await button('Stop').waitFor({ timeout: 45000 })
    const preview = view.frameLocator('iframe[title="Start SSR preview"]')
    const file = join(root, 'Local.sitenera/themes/linen/templates/page/render.astro')
    const initial = fs.readFileSync(file, 'utf8')
    await preview.locator('header[data-studio-src]').waitFor()
    await clickHeader()
    await view
      .getByText('templates/page/render.astro:10', { exact: true })
      .waitFor({ timeout: 5000 })
    await assert.rejects(selection('Local'))
    await button('Allow reading').click()
    await button('Copy preview selection URI').click()
    await layout.locator('.toast[data-tone=success]').filter({ hasText: 'Copied' }).waitFor()
    assert.equal(
      await view
        .locator('code')
        .first()
        .evaluate(() => window.copied),
      fileUri(join(root, 'Local.sitenera')).replace('studio://file/', 'studio://sitenera/') +
        '/selection.json',
    )
    const localPick = await selection('Local')
    assert.equal(localPick.element.tag, 'header')
    assert.equal(localPick.source.line, 10)
    assert.equal(localPick.cms.entryId, 'home')
    assert.equal(localPick.cms.fields.title, 'North Works')
    await assert.rejects(selection('Local', 'snapshot.json'))
    await button('Revoke').click()
    await assert.rejects(selection('Local'))
    assert.equal(localPick.binding.writable, false)
    await button('Allow selected edits').click()
    await button('Revoke').waitFor()
    const title = await selectPreviewElement('h1')
    assert.equal(title.binding.field, 'title')
    assert.equal(title.binding.writable, true)
    const content = join(root, 'Local.sitenera/pages/page/home/locales/en.json')
    const original = fs.readFileSync(content, 'utf8')
    await assert.rejects(editSelection(localPick, 'Wrong'))
    await editSelection(title, 'Edited title')
    await preview.getByText('Edited title', { exact: true }).first().waitFor({ timeout: 30000 })
    assert.deepEqual(JSON.parse(fs.readFileSync(content, 'utf8')), {
      ...JSON.parse(original),
      title: 'Edited title',
    })
    const literal = await selectPreviewElement('header')
    assert.equal(literal.binding.kind, 'theme')
    await editSelection(literal, 'NEW HEADER')
    await preview.getByText('NEW HEADER', { exact: true }).first().waitFor({ timeout: 30000 })
    const imageBytes = assets['assets/nested/pixel.png']
    const tag = '<img width="48" height="48" src="/assets/old.png" alt={description} />'
    const background =
      '<div style="height:48px;background-image:url(/assets/old.png)">Backdrop</div>'
    fs.writeFileSync(file, initial.replace('<header', tag + background + '<header'))
    await preview.getByText('Backdrop', { exact: true }).waitFor({ timeout: 30000 })
    const photo = await selectPreviewElement('img')
    assert.equal(photo.binding.target, 'src')
    await assert.rejects(editSelection(photo, Buffer.from('invalid')))
    const uploaded = await editSelection(photo, imageBytes)
    const name = uploaded.assetUri.split('/').at(-1)
    await preview.locator('img[src="/assets/' + name + '"]').waitFor({ timeout: 30000 })
    assert.deepEqual(
      fs.readFileSync(join(root, 'Local.sitenera/themes/linen/assets', name)),
      imageBytes,
    )
    assert(fs.readFileSync(file, 'utf8').includes(background))
    const backdrop = await selectPreviewElement('div')
    assert.equal(backdrop.binding.target, 'background-image')
    await editSelection(backdrop, imageBytes)
    await preview.locator('div[style*="' + name + '"]').waitFor({ timeout: 30000 })
    fs.writeFileSync(
      file,
      initial.replace('<header', tag.replace('"/assets/old.png"', '{description}') + '<header'),
    )
    await preview.locator('img:not([src^="/assets/"])').waitFor({ timeout: 30000 })
    const bound = await selectPreviewElement('img')
    assert.equal(bound.binding.field, 'description')
    await editSelection(bound, imageBytes)
    await preview.locator('img[src="/assets/' + name + '"]').waitFor({ timeout: 30000 })
    assert.equal(JSON.parse(fs.readFileSync(content, 'utf8')).description, '/assets/' + name)
    const manifestPath = join(root, 'Local.sitenera/manifest.json')
    const savedManifest = fs.readFileSync(manifestPath, 'utf8')
    const manifest = JSON.parse(savedManifest)
    manifest.modules.page.entryProperties.push({
      key: 'hero',
      type: 'image',
      label: 'Hero',
      locale: true,
    })
    const mediaDir = join(root, 'Local.sitenera/resources/local')
    fs.mkdirSync(mediaDir, { recursive: true })
    fs.writeFileSync(join(mediaDir, 'prior.png'), imageBytes)
    fs.writeFileSync(manifestPath, JSON.stringify(manifest))
    fs.writeFileSync(content, JSON.stringify({ ...JSON.parse(original), hero: 'prior.png' }))
    const media = initial
      .replace(
        'const { payload }',
        'import {assetUrl,findAsset} from "@sitenera/runtime/theme/refs.ts"\nconst { payload }',
      )
      .replace(
        '<header',
        tag.replace(
          '"/assets/old.png"',
          '{assetUrl(findAsset(payload,payload.entry.fields.hero))}',
        ) + '<header',
      )
    fs.writeFileSync(file, media)
    await preview.locator('img[src="/media/prior.png"]').waitFor({ timeout: 30000 })
    const typed = await selectPreviewElement('img')
    assert.equal(typed.binding.reference, 'asset.image')
    assert.equal(typed.binding.storage, 'local-media')
    await editSelection(typed, imageBytes)
    await preview.locator('img[src="/media/' + name + '"]').waitFor({ timeout: 30000 })
    assert.equal(JSON.parse(fs.readFileSync(content, 'utf8')).hero, name)
    assert.deepEqual(fs.readFileSync(join(mediaDir, name)), imageBytes)
    assert.deepEqual(fs.readFileSync(join(mediaDir, 'prior.png')), imageBytes)
    await button('Revoke').click()
    fs.writeFileSync(manifestPath, savedManifest)
    fs.writeFileSync(content, original)
    fs.writeFileSync(file, initial)
    await preview.locator('img[data-studio-src]').waitFor({ state: 'detached', timeout: 30000 })
    await preview.getByText('NORTH WORKS', { exact: true }).first().waitFor({ timeout: 30000 })
    await selectTemplate()
    // Wait for the source editor to observe the same restored revision as the preview.
    await view
      .locator('.sitenera-panes .monaco-editor .view-lines')
      .filter({ hasText: /NORTH\s+WORKS/ })
      .or(view.locator('.sitenera-panes textarea.editor'))
      .first()
      .waitFor()
    let invalidations = 0
    const countSelection = (request) => {
      if (request.method() !== 'POST' || new URL(request.url()).pathname !== '/api') return
      const { args } = request.postDataJSON() ?? {}
      if (args?.id === 'sitenera.delivery' && args.payload?.operation === 'select') invalidations++
    }
    page.on('request', countSelection)
    await replaceCode(initial.replace('NORTH WORKS', 'EDITOR SAVE'))
    await button('Save locally').click()
    page.off('request', countSelection)
    // Allow a concurrent preview refresh and selection cleanup, never a call per character.
    assert.ok(invalidations <= 4, 'Excess preview selection calls: ' + invalidations)
    await preview.getByText('EDITOR SAVE', { exact: true }).first().waitFor({ timeout: 30000 })
    assert.match(fs.readFileSync(file, 'utf8'), /EDITOR SAVE/)
    fs.writeFileSync(file, initial)
    await preview.getByText('NORTH WORKS', { exact: true }).first().waitFor({ timeout: 30000 })
    await button('View logs').click()
    await view
      .getByText(/SSR start/)
      .first()
      .waitFor()
    await button('Allow reading').click()
    await button('Revoke').waitFor()
    await clickHeader()
    await preview.locator('header[data-studio-highlight]').waitFor({ timeout: 5000 })
    assert.equal((await selection('Local')).element.tag, 'header')
    await button('Stop').click()
    await button('Start').waitFor()
    await assert.rejects(selection('Local'))
  }
  // Source preparation stays available until a local WebUnit runtime is ready.
  assert.equal(await button('Prepare source').count(), webunit ? 0 : 1)
  await button(/Publish website/).click()
  await view.getByLabel('Cloudflare account ID', { exact: true }).fill('a'.repeat(32))
  await view.getByLabel('Website domain', { exact: true }).fill('north.example')
  await button('Save deployment target').click()
  await button('Review All Workers + Pages').waitFor()
  assert.equal(
    JSON.parse(fs.readFileSync(join(root, 'Local.sitenera/project.json'))).cloudflare.domain,
    'north.example',
  )
  await tree.getByText('Connect.sitenera', { exact: true }).click()
  await button('Connect an existing website').click()
  await view.getByLabel('Service address').fill('https://cms.example')
  await view.getByLabel('Site ID').fill(siteId)
  await button('Continue').click()
  await button('Connect').waitFor()
  assert.deepEqual(children('Connect'), ['project.json'])
  await tree.getByText('Import.sitenera', { exact: true }).click()
  await button('Import a project').click()
  const upload = async (entries) =>
    view
      .locator('input[type=file]')
      .first()
      .setInputFiles({
        name: 'customer.zip',
        mimeType: 'application/zip',
        buffer: Buffer.from(zipSync(entries)),
      })
  await upload({ '../escape': strToU8('unsafe') })
  await button('Continue').click()
  await view.getByRole('alert').waitFor()
  assert.deepEqual(children('Import'), ['project.json'])
  await upload({
    'custom/package.json': strToU8('{"name":"customer"}'),
    'custom/apps/service/index.ts': strToU8('export default {}'),
    'custom/.env': strToU8('private'),
  })
  await button('Continue').click()
  await button('Open editor').waitFor()
  assert.deepEqual(children('Import'), ['project.json', 'source'])
  assert.deepEqual(fs.readdirSync(join(root, 'Import.sitenera/source')).sort(), [
    'apps',
    'package.json',
  ])
  await button('Prepare source').click()
  await button('Install dependencies').click()
  await view.getByText(/Local dependencies available/).waitFor({ timeout: 30000 })
  await button('Check again').click()
  await view.getByText(/Local dependencies available/).waitFor({ timeout: 30000 })
  assert.equal(
    fs.readFileSync(join(root, 'Import.sitenera/source/apps/service/index.ts'), 'utf8'),
    'export default {}',
  )
  await tree.getByText('GitSite.sitenera', { exact: true }).click()
  await button('Import a project').click()
  await button('Git').click()
  await view.getByLabel(/HTTPS Git URL/).fill('https://git.example.org/customer/site.git')
  await view.getByLabel(/Branch, tag/).fill('release')
  await button('Continue').click()
  await button('Prepare source').click()
  await button('Clone and install').waitFor()
  assert.equal(await view.getByLabel(/Branch, tag/).inputValue(), 'release')
  assert.deepEqual(children('GitSite'), ['project.json'])
  await tree.getByText('Standalone.sitenera', { exact: true }).click()
  await view.getByRole('heading', { name: 'Standalone', exact: true }).waitFor({ timeout: 20000 })
  await button('Open editor').click()
  await view.getByText('Web + Service', { exact: true }).waitFor()
  await button('Start').waitFor()
  assert.equal(await button('Initialize database').count(), 0)
  await button('Advanced options').click()
  await button('Initialize database').click()
  await button('Confirm run').click()
  await view
    .getByText('Database ready', { exact: true })
    .waitFor({ timeout: 30000 })
    .catch(async (error) => {
      console.error(await view.locator('[role=status]').allTextContents())
      throw error
    })
  await button('Start').first().click()
  await button('Confirm run').click()
  await view.getByText('Running', { exact: true }).waitFor()
  await view.getByText(/Installation required/).waitFor()
  await button('View logs').nth(1).click()
  await view
    .getByText(/UTC · ready/)
    .first()
    .waitFor()
  async function createWebsite() {
    await view.getByLabel('Administrator account').fill('editor')
    await view.getByLabel('Administrator name').fill('Editor')
    await view.getByLabel('Administrator password').fill('Fictional09')
    await button('Create website').click()
  }
  await createWebsite()
  await view.getByText('Website installed', { exact: true }).waitFor()
  await button('Start').click()
  await button('Confirm run').click()
  const install = view.getByRole('link', { name: 'Open Admin' })
  await install.waitFor()
  const adminUrl = new URL(await install.getAttribute('href'))
  assert.match(adminUrl.hostname, /^web-[a-f0-9]{24}\.localhost$/)
  assert.equal(adminUrl.port, new URL(app.url).port)
  assert.equal(adminUrl.pathname, '/dashboard')
  const adminPage = await browser.newPage()
  await adminPage.goto(adminUrl.href)
  assert.equal(await adminPage.locator('body').innerText(), adminUrl.origin)
  const status = await adminPage.evaluate(async () =>
    (await fetch('/_/public/install/status')).json(),
  )
  assert.equal(status.data.installed, true)
  await adminPage.close()
  await button('Check Service status').click()
  await button('Stop').first().click()
  await install.waitFor({ state: 'hidden' })
  const stoppedPage = await browser.newPage()
  const stopped = await stoppedPage.goto(adminUrl.href)
  assert.notEqual(stopped.status(), 200)
  await stoppedPage.close()
  await button('Stop').waitFor({ state: 'hidden' })
  await tree.getByText('Backup.sitenera', { exact: true }).click()
  await button('Import a project').click()
  const backup = JSON.parse(fs.readFileSync('plugins/sitenera/languages/site-starter.json', 'utf8'))
  await upload(
    Object.fromEntries(
      Object.entries(backup).map(([path, text]) => ['backup.sitenera/' + path, strToU8(text)]),
    ),
  )
  await button('Continue').click()
  await view.getByText('North Works', { exact: true }).first().waitFor()
  assert(!children('Backup').includes('source') && !children('Backup').includes('sync.json'))
  await tree.getByText('Remote.sitenera', { exact: true }).click()
  await view.getByText('https://cms.example', { exact: true }).waitFor({ timeout: 20000 })
  await button('Connect').click()
  const privacy = layout.frameLocator('[data-plugin="privacy"]').last()
  await privacy
    .getByText('https://cms.example/_/admin/', { exact: true })
    .waitFor({ timeout: 25000 })
  await privacy.getByRole('button', { name: 'Cancel', exact: true }).click()
  await view.getByText('PERMISSION_DENIED').waitFor()
  assert.equal(await button('Allow reading').count(), 0)
  let failAdmin = true
  const steps = []
  // Exercise the compiled UI without a live CMS or a credential.
  await page.route('**/api', async (route) => {
    const { op, args } = route.request().postDataJSON() ?? {}
    if (op !== 'callService' && op !== 'authorizeAction') return route.continue()
    if (args.id === 'sitenera.cloud' && args.payload.project.endsWith('Local.sitenera')) {
      assert.equal(args.payload.role, 'all')
      const { operation, unit } = args.payload
      steps.push(unit ?? operation)
      assert(!JSON.stringify(args.payload).includes('Fictional09'))
      let value
      if (operation === 'review') value = { approval: 'approved', transfer: true }
      else if (operation === 'advance') {
        value =
          unit === 'admin' && failAdmin
            ? { error: 'build', current: 'admin' }
            : { completed: [unit] }
        if (unit === 'admin') failAdmin = false
      } else if (operation === 'resume') value = { error: 'install' }
      else if (operation === 'reconnect') value = { siteId, completed: [] }
      else if (operation === 'seal') value = await installationRequest('cloud', args.payload)
      else {
        assert.equal(operation, 'install')
        const setup = await installationRequest('cloud', args.payload)
        assert.equal(setup.account, 'editor')
        assert.equal(setup.password, 'Fictional09')
        await assert.rejects(installationRequest('cloud', args.payload), /stale/)
        value = { siteId, completed: ['migrate'] }
      }
      return route.fulfill({ json: { value: JSON.stringify(value) } })
    }
    if (args.id?.contract === 'privacy.request-bearer' && args.id.version === 1) {
      const path = new URL(args.payload.address).pathname
      if (path.endsWith('/cms-theme/native-source-file-upload')) {
        const { fields, base64, filename } = JSON.parse(args.payload.body)
        assert.equal(args.payload.method, 'POST_FILE')
        assert.equal(fields.siteId, siteId)
        assert.equal(fields.themeId, 'linen')
        assert.equal(fields.revision, revision)
        assert.equal(fields.replace, remote[fields.path] ? 'true' : undefined)
        assert.equal(filename, fields.path.split('/').at(-1))
        if (rejectUpload)
          return route.fulfill({
            json: { value: { status: 409, text: '{}' } },
          })
        remote[fields.path] = Buffer.from(base64, 'base64')
        const previousRevision = revision
        revision = (++writes).toString(16).padStart(64, '0')
        const data = { revision, previousRevision, staged: true }
        return route.fulfill({
          json: { value: { status: 200, text: JSON.stringify({ data }) } },
        })
      }
      if (path.endsWith('/cms-theme/native-source')) {
        const query = new URL(args.payload.address).searchParams
        assert.equal(query.get('siteId'), siteId)
        const name = query.get('path')
        if (name) assert.equal(query.get('revision'), revision)
        if (remote[name]) {
          assert.equal(args.payload.method, 'GET_BINARY')
          downloads++
          return route.fulfill({
            json: {
              value: { status: 200, text: remote[name].toString('base64') },
            },
          })
        }
        const data = name
          ? { revision, path: name, text: sources[name] }
          : {
              revision,
              readOnly: false,
              files: [
                ...Object.keys(sources).map((path) => ({ path, kind: 'text' })),
                ...Object.keys(remote).map((path) => ({ path, kind: 'asset' })),
              ],
            }
        return route.fulfill({
          json: { value: { status: 200, text: JSON.stringify({ data }) } },
        })
      }
      const data = path.endsWith('/cms-theme/list')
        ? { items: [{ id: 'linen' }] }
        : path.endsWith('/cms-site/read')
          ? {
              id: siteId,
              defaultLocale: 'en',
              supportedLocales: ['en'],
              snapshot,
            }
          : path.endsWith('/cms-module/list')
            ? { items: [{ key: 'article', id: 'articles' }] }
            : { items: [], total: 0, page: 1 }
      return route.fulfill({
        json: { value: { status: 200, text: JSON.stringify({ data }) } },
      })
    }
    return route.continue()
  })
  await button('Review All Workers').click()
  await button('Publish All Workers').click()
  await privacy
    .getByText('https://cms.example/_/admin/', { exact: true })
    .waitFor({ timeout: 25000 })
  const password = privacy.locator('[name=password]')
  await password.fill('Fictional Vault 2026')
  await password.press('Enter')
  await privacy.getByLabel('API token').fill('fictional-site-credential')
  await privacy.getByRole('button', { name: 'Allow', exact: true }).click()
  await button('Edit content').waitFor()
  assert.equal(await button('Allow reading').count(), 0)
  await button('Advanced options').click()
  await button('Allow reading').waitFor()
  assert.equal(
    JSON.parse(fs.readFileSync(join(root, 'Remote.sitenera/project.json'))).content,
    'service',
  )
  await button('Allow reading').click()
  await button('Copy AI instructions').click()
  await layout.locator('.toast[data-tone=success]').filter({ hasText: 'Copied' }).waitFor()
  assert.match(
    await view
      .locator('code')
      .first()
      .evaluate(() => window.copied),
    /^studio:\/\/sitenera\/.*Remote\.sitenera\/content\nstudio extension skill sitenera$/,
  )
  await button('Copy theme workflow').click()
  await view
    .locator('code')
    .first()
    .evaluate(async () => {
      for (let n = 0; n < 30 && !window.copied.includes('studio-sitenera review'); n++)
        await new Promise((resolve) => setTimeout(resolve, 50))
    })
  assert.match(
    await view
      .locator('code')
      .first()
      .evaluate(() => window.copied),
    /Remote\.sitenera\/themes\nstudio extension skill sitenera\nstudio:\/\/sitenera\/.*Remote\.sitenera\/resources\nstudio-sitenera review /,
  )
  await button('Hide advanced options').click()
  await button('Revoke').click()
  await button('Advanced options').click()
  await button('Allow reading and writing').waitFor()
  await button('Local theme').waitFor()
  await view.getByLabel('WebUnit directory').fill(sandbox)
  await button('Local theme').click()
  await view.getByLabel('Account ID', { exact: true }).fill('a'.repeat(32))
  await view.getByLabel('Pages project', { exact: true }).fill('north')
  await view.getByLabel('Branch', { exact: true }).fill('review')
  await button('Save settings').click()
  await layout.locator('.toast[data-tone=success]').filter({ hasText: 'Settings saved' }).waitFor()
  assert.equal(await button('Deploy to Cloudflare').isDisabled(), true)
  if (webunit) {
    page.setDefaultTimeout(45000)
    const expectReady = async (label) => {
      await view
        .getByText(label, { exact: true })
        .first()
        .waitFor({ timeout: 45000 })
        .catch(async (err) => {
          throw Error(err.message + ' ' + (await view.locator('body').innerText()).slice(0, 1200))
        })
    }
    await button('Check resources').click()
    await expectReady('Not downloaded')
    const row = (name) => view.getByText(name, { exact: true }).locator('..')
    await row('assets/nested/pixel.png')
      .getByRole('button', { name: 'Preview', exact: true })
      .click()
    await view.getByRole('img', { name: 'assets/nested/pixel.png' }).evaluate((img) => img.decode())
    await button('Close preview').click()
    await button('Download').click()
    await expectReady('Verified 1 / 1')
    assert.deepEqual(
      fs.readFileSync(join(root, 'Remote.sitenera/themes/linen/assets/nested/pixel.png')),
      assets['assets/nested/pixel.png'],
    )
    await button('Check resources').click()
    await expectReady('Select all pending')
    await row('assets/body.woff2').getByRole('button', { name: 'Upload to draft' }).click()
    await button('Cancel').click()
    assert.equal(writes, 0)
    await view.getByRole('checkbox', { name: 'Select all pending' }).click()
    const syncButton = view.getByRole('button', { name: /Sync selected/ })
    assert.match(await syncButton.innerText(), /2/)
    await syncButton.click()
    await button('Confirm sync').click()
    await expectReady('Verified 2 / 2')
    assert.equal(writes, 2)
    assert.deepEqual(remote, assets)
    await row('assets/body.woff2').getByRole('button', { name: 'Preview', exact: true }).click()
    await view.getByText(/Aa Bb Cc/).waitFor()
    await button('Close preview').click()
    assert.equal(
      await view.getByText('Online', { exact: true }).count(),
      Object.keys(assets).length,
    )
    assert.equal(await view.getByText('assets/body.woff2', { exact: true }).count(), 1)
    const pixel = join(root, 'Remote.sitenera/themes/linen/assets/nested/pixel.png')
    fs.unlinkSync(pixel)
    // Model local changes after the earlier manual sync established a clean baseline.
    for (const name of ['assets/body.woff2', 'assets/sample.mp4']) {
      assets[name] = edited[name]
      fs.writeFileSync(join(root, 'Remote.sitenera/themes/linen', name), edited[name])
    }
    remote['assets/body.woff2'] = Buffer.from('different remote font')
    delete remote['assets/sample.mp4']
    const beforeReview = downloads
    await button('Review inputs').click()
    await expectReady('CMS ' + snapshot.version)
    assert.deepEqual(fs.readFileSync(pixel), assets['assets/nested/pixel.png'])
    assert.equal(downloads, beforeReview + 2)
    const ledger = fs.readFileSync(join(root, 'Remote.sitenera/sync.json'), 'utf8')
    assert.equal(JSON.parse(ledger).version, 1)
    assert(!/pixel|woff2|linen|NORTH WORKS/.test(ledger))
    await button('Build and deploy').click()
    await button('Cancel').click()
    assert(!fs.existsSync(join(home, 'mock-upload')))
    await button('Start SSR preview').click()
    await expectReady('Stop preview')
    await view
      .frameLocator('iframe[title="Start SSR preview"]')
      .getByText('NORTH WORKS', { exact: true })
      .first()
      .waitFor()
    const url = await view.locator('iframe[title="Start SSR preview"]').getAttribute('src')
    await button('Hide advanced options').click()
    assert.equal(await button('Build SSG').count(), 0)
    await button('Edit content').click()
    await button('article').waitFor()
    await button('Themes').click()
    assert.equal(await view.locator('iframe[title="Start SSR preview"]').getAttribute('src'), url)
    await button('Advanced options').click()
    // SSR text arrives before the preview's asynchronous Astro imports.
    const settled = async () => {
      const preview = page.frames().find((frame) => frame.url() === url)
      assert(preview)
      await preview.waitForLoadState('networkidle')
    }
    await settled()
    for (const [name, data] of Object.entries(assets)) {
      const response = await fetch(new URL(name, url))
      assert.equal(response.status, 200)
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), data)
    }
    const rendered = await view
      .frameLocator('iframe[title="Start SSR preview"]')
      .locator('body')
      .evaluate(async () => {
        const image = new Image()
        image.src = '/assets/nested/pixel.png'
        await image.decode()
        const font = new FontFace('ThemeTest', 'url(/assets/body.woff2)')
        await font.load()
        return [image.naturalWidth, font.status]
      })
    assert.deepEqual(rendered, [1, 'loaded'])
    const template = 'templates/page/render.astro'
    const local = join(root, 'Remote.sitenera/themes/linen')
    const frame = view.frameLocator('iframe[title="Start SSR preview"]')
    const title = async (name) => {
      await frame
        .getByText(name, { exact: true })
        .first()
        .waitFor({ timeout: 20000 })
        .catch(async (e) => {
          const text = await view.locator('body').innerText()
          const markup = await fetch(url)
            .then((r) => r.text())
            .catch(() => '')
          throw Error(
            e.message +
              ' ' +
              JSON.stringify({
                failed: text.includes('Check the WebUnit'),
                conflict: text.includes('This file changed'),
                live: text.includes('Stop preview'),
                updated: markup.includes(name),
                errors,
              }),
          )
        })
      await settled()
    }
    const panes = view.locator('.sitenera-panes')
    async function checkLayout(width, wide) {
      await page.setViewportSize({ width, height: 850 })
      await panes.evaluate(async (element, wide) => {
        for (let i = 0; i < 120; i++) {
          const count = getComputedStyle(element).gridTemplateColumns.split(' ').length
          if (wide ? count === 3 : count < 3) return
          await new Promise((resolve) => requestAnimationFrame(resolve))
        }
        throw Error('Unexpected workspace layout')
      }, wide)
    }
    await checkLayout(1640, true)
    await checkLayout(700, false)
    await page.setViewportSize({ width: 1280, height: 850 })
    for (const [mode, width] of [
      ['Mobile', 390],
      ['Desktop', 1280],
    ]) {
      await button(mode).click()
      const preview = page.frames().find((f) => f.url() === url)
      await preview.waitForFunction((expected) => innerWidth === expected, width, { timeout: 5000 })
      assert.equal(await frame.locator('body').evaluate(() => innerWidth), width)
    }
    await button('Allow reading').click()
    await button('Revoke').waitFor()
    await selectPreviewElement('header', 'Remote')
    await view.getByText(template + ':10', { exact: true }).waitFor({ timeout: 6000 })
    await frame.locator('header[data-studio-highlight]').waitFor({ timeout: 5000 })
    const pick = JSON.parse((await selection('Remote', 'selection.json')).text)
    assert.equal(pick.source.line, 10)
    assert(pick.source.uri.endsWith('/themes/linen/' + template))
    assert.equal(pick.cms.route, '/')
    assert.equal(pick.cms.fields.title, snapshot.pages[0].payload.entry.fields.title)
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Shift+ArrowRight')
    await frame.locator('main[data-studio-highlight]').waitFor({ timeout: 5000 })
    await button('Locate source').click()
    await frame.locator('[data-studio-highlight]').waitFor({ state: 'detached', timeout: 5000 })
    await assert.rejects(selection('Remote'))
    await button('Locate source').click()
    const original = sources[template]
    sources[template] = original.replace('NORTH WORKS', 'SERVICE EDIT')
    remote['assets/nested/pixel.png'] = Buffer.from('changed image')
    revision = 'c'.repeat(64)
    await title('SERVICE EDIT')
    await selectPreviewElement('header', 'Remote')
    await frame.locator('header[data-studio-highlight]').waitFor({ timeout: 5000 })
    assert((await selection('Remote')).source.uri.endsWith('/remote-themes/linen/' + template))
    await button('Revoke').click()
    assert.equal(fs.readFileSync(join(local, template), 'utf8'), original)
    assert.equal(
      await (await fetch(new URL('assets/nested/pixel.png', url))).text(),
      'changed image',
    )
    assert.deepEqual(fs.readFileSync(pixel), assets['assets/nested/pixel.png'])
    await settled()
    await replaceCode(original.replace('NORTH WORKS', 'UNSAVED DRAFT'))
    // Monaco edits and preview navigation complete independently.
    await button('Discard edits').waitFor({state:'visible'})
    // The new draft disables the current selection through the preview channel.
    await frame.locator('html[data-studio-locating]').waitFor({state:'attached',timeout:5000})
    await frame.locator('[data-studio-highlight]').waitFor({state:'detached',timeout:5000})
    await clickHeader()
    await view.getByText(/Save or discard your edits/).waitFor({ timeout: 5000 })
    fs.writeFileSync(join(local, template), original.replace('NORTH WORKS', 'LOCAL EDIT'))
    await title('LOCAL EDIT')
    await view.getByText(/This file changed/).waitFor()
    assert(await button('Save locally').isDisabled())
    await button('Discard edits').click()
    assert.match(fs.readFileSync(join(local, template), 'utf8'), /LOCAL EDIT/)
    assert(await button('Build SSG').isDisabled())
    const video = join(local, 'assets/sample.mp4')
    fs.writeFileSync(video, Buffer.from('local bytes'))
    const mediaURL = new URL('assets/sample.mp4', url)
    for (let i = 0; i < 100; i++) {
      if ((await (await fetch(mediaURL)).text()) === 'local bytes') break
      await new Promise((resolve) => setTimeout(resolve, 150))
    }
    assert.equal(await (await fetch(mediaURL)).text(), 'local bytes')
    const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
    const publish = (name) => {
      snapshot.pages[0].payload.entry.fields.title = name
      snapshot.revision++
      const { siteId, themeId, origin, revision, aliases } = snapshot
      const hosts = [
        {
          origin,
          manifest: snapshot.pages.map(({ path, payload }) => ({
            path,
            hash: hash(payload),
          })),
        },
      ]
      snapshot.version = hash({ siteId, revision, themeId, hosts, aliases })
    }
    publish('CMS ONLY')
    await title('CMS ONLY')
    sources[template] = original.replace('NORTH WORKS', 'CONCURRENT EDIT')
    remote['assets/sample.mp4'] = Buffer.from('service bytes')
    revision = 'd'.repeat(64)
    publish('NEW CMS TITLE')
    await title('NEW CMS TITLE')
    await title('LOCAL EDIT')
    assert.equal(await (await fetch(mediaURL)).text(), 'local bytes')
    assert.equal(fs.readFileSync(video, 'utf8'), 'local bytes')
    assert.match(fs.readFileSync(join(local, template), 'utf8'), /LOCAL EDIT/)
    sources[template] = original
    remote['assets/nested/pixel.png'] = assets['assets/nested/pixel.png']
    delete remote['assets/sample.mp4']
    revision = 'e'.repeat(64)
    fs.writeFileSync(video, assets['assets/sample.mp4'])
    fs.writeFileSync(join(local, template), sources[template])
    await title('NORTH WORKS')
    assert.equal(await view.locator('iframe[title="Start SSR preview"]').getAttribute('src'), url)
    await button('View logs').click()
    await view
      .getByText(/SSR refresh/)
      .first()
      .waitFor()
    await button('Restart').click()
    await view.locator('iframe[title="Start SSR preview"]').evaluate(
      (el, old) =>
        new Promise((resolve) => {
          if (el.src !== old) return resolve()
          const timer = setInterval(() => {
            if (!el.isConnected || el.src !== old) {
              clearInterval(timer)
              resolve()
            }
          }, 100)
          setTimeout(() => {
            clearInterval(timer)
            resolve()
          }, 20000)
        }),
      url,
    )
    const restarted = await view.locator('iframe[title="Start SSR preview"]').getAttribute('src')
    assert.notEqual(restarted, url)
    await frame.getByText('NORTH WORKS', { exact: true }).first().waitFor()
    await page
      .frames()
      .find((f) => f.url() === restarted)
      .waitForLoadState('networkidle')
    await button('Stop preview').click()
    await button('Review inputs').click()
    await expectReady('CMS ' + snapshot.version)
    publish('PUBLISHED AFTER REVIEW')
    await button('Build SSG').click()
    await expectReady('Build ready for deployment.')
    await expectReady('CMS ' + snapshot.version)
    await button('Save ZIP in project').click()
    await view.getByText(/^Saved · site-/).waitFor()
    const archive = fs
      .readdirSync(join(root, 'Remote.sitenera'))
      .find((name) => name.endsWith('.zip'))
    const contents = unzipSync(fs.readFileSync(join(root, 'Remote.sitenera', archive)))
    for (const [name, data] of Object.entries(assets))
      assert.deepEqual(Buffer.from(contents[name]), data)
    assert(contents['index.html'] && contents['_worker.js'] && !contents['cms.json'])
    assert.match(Buffer.from(contents['index.html']).toString(), /PUBLISHED AFTER REVIEW/)
    await button('Deploy to Cloudflare').click()
    assert(!fs.existsSync(join(home, 'mock-upload')))
    await button('Confirm deployment').click()
    await expectReady('https://demo.north.pages.dev')
    assert.equal(fs.readFileSync(join(home, 'mock-upload'), 'utf8'), 'review')
    assert.equal(await button('Deploy to Cloudflare').isDisabled(), true)
    await button('Service theme').click()
    await button('Review inputs').click()
    await expectReady('CMS ' + snapshot.version)
    await button('Build and deploy').click()
    await button('Confirm deployment').click()
    await expectReady('https://demo.north.pages.dev')
    assert.equal(fs.readFileSync(join(home, 'mock-upload'), 'utf8'), 'reviewreview')
    assert(downloads > beforeReview + 2)
    assert.equal(writes, 2)
    assert.equal(remote['assets/body.woff2'].toString(), 'different remote font')
    Object.assign(remote, assets)
    await button('Check resources').click()
    await expectReady('assets/body.woff2')
    await view.locator('input[type=file]').first().setInputFiles({
      name: 'extra.png',
      mimeType: 'image/png',
      buffer: assets['assets/nested/pixel.png'],
    })
    await button('Add to project').click()
    await expectReady('assets/extra.png')
    rejectUpload = true
    await button('Upload to draft').click()
    await view.getByText(/Verified 0 .*extra.png/).waitFor()
    assert.equal(writes, 2)
    rejectUpload = false
    await button('Check resources').click()
    await expectReady('assets/extra.png')
    await button('Upload to draft').click()
    await expectReady('Verified 1 / 1')
    assert.equal(writes, 3)
    await tree.getByText('Local.sitenera', { exact: true }).click()
    await button('Advanced options').click()
    await button('Connect to deployment + Pages').waitFor()
    await button('Review All Workers + Pages').click()
    await view.getByText(/Public models and fields sync both ways/).waitFor()
    await button('Publish All Workers + Pages').click()
    await button('Retry failed step').waitFor()
    await button('Review All Workers + Pages').click()
    await button('Resume deployment').click()
    await createWebsite()
    assert(
      !fs.readFileSync(join(root, 'Local.sitenera/project.json'), 'utf8').includes('Fictional09'),
    )
    await privacy.getByText('https://north.example/_/admin/', { exact: true }).waitFor()
    await privacy.getByRole('button', { name: 'Cancel', exact: true }).click()
    await button('Retry failed step').click()
    await privacy.getByText('https://north.example/_/admin/', { exact: true }).waitFor()
    await privacy.getByLabel('API token').fill('fictional-managed-site')
    await privacy.getByRole('button', { name: 'Allow', exact: true }).click()
    await expectReady('https://managed.pages.dev')
    assert.deepEqual(steps, [
      'review',
      'service',
      'admin',
      'review',
      'admin',
      'resume',
      'seal',
      'install',
      'reconnect',
    ])
    assert.equal(fs.readFileSync(join(home, 'mock-managed'), 'utf8'), 'main')
    assert.deepEqual(remote['assets/extra.png'], assets['assets/nested/pixel.png'])
  }
  assert.deepEqual(errors, [])
})

test('The standalone locator uses a named SDK channel without any workbench grants', async t => {
  const { locatorClient } = await import('../../../../tools/sitenera/locator.mjs')
  const { embedRuntimeScript } = await import('../../../../packages/sdk/server.mjs')
  const { buildSync } = await import('esbuild')
  const sdk = buildSync({
    entryPoints: ['dist/plugin-sdk/dom.js'], format: 'iife', globalName: 'sdk',
    bundle: true, write: false,
  }).outputFiles[0].text
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  await page.route('https://preview.invalid/**', route => route.fulfill({
    contentType: 'text/html',
    body: `<script>${embedRuntimeScript()};${locatorClient}</script>
      <header data-studio-src="header.astro:10:24">Heading</header>`,
  }))
  await page.setContent('<iframe src="https://preview.invalid/"></iframe>')
  await page.addScriptTag({ content: sdk })
  await page.evaluate(() => {
    window.selection = new Promise(resolve => {
      const channel = window.sdk.openPreviewChannel(document.querySelector('iframe'),
        ({ data }) => { channel.close(); resolve(data) },
        { origin: 'https://preview.invalid', topic: 'sitenera.locate' })
      channel.send({ enabled: true, path: 'header.astro', start: 12, end: 14 })
    })
  })
  const header = page.frameLocator('iframe').locator('header[data-studio-highlight]')
  await header.click()
  assert.deepEqual(await page.evaluate(() => window.selection), {
    path: 'header.astro', start: 10, end: 24, tag: 'header', route: '/', instance: 0,
  })
})
