import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { environment, base } from '../../../../packages/services/environment.mjs'
import { serve } from '../../../../packages/server/index.mjs'
import { vault } from '../../../../plugins/privacy/server/vault.mjs'
import { privateAction } from '../../../../plugins/privacy/server/actions.mjs'
import { filesystem, hash } from '../../../../packages/services/files.mjs'
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'

test('Privacy in the browser: vault, review, export and lock', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'privacy-ui-'))
  const before = process.env.HOME
  process.env.HOME = temp
  let app, browser
  t.after(async () => {
    await browser?.close()
    app?.server.closeAllConnections()
    app?.server.close()
    if (before === undefined) delete process.env.HOME
    else process.env.HOME = before
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const root = join(temp, 'work')
  fs.mkdirSync(root)
  const opts = { base, root, home: join(temp, '.studio') }
  const env = environment(opts)
  app = await serve(opts, env, 0, true)
  browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  const context = await browser.newContext()
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(app.url + '/#dashboard')
  const layout = page.frameLocator('[data-plugin="layout"]')
  const button = (scope, name) => scope.getByRole('button', { name, exact: true })
  await button(layout, 'Settings').click()
  await layout.getByText('Privacy', { exact: true }).last().click()
  const panel = layout.frameLocator('[data-plugin="privacy"][data-surface="settings"]')
  await panel.locator('[name=password]').fill('fictional-only')
  await panel.locator('[name=repeat]').fill('fictional-only')
  await panel.locator('[type=submit]').first().hover()
  await panel.locator('[type=submit]').first().click()
  // Use the same ordinary host file APIs before, during and after a human reveal.
  const path = 'contact.txt',
    secret = 'fixture-private@example.com'
  const headers = {
    origin: app.url,
    'x-studio': await page.locator('meta[name=studio]').getAttribute('content'),
  }
  const post = (url, body) =>
    fetch(app.url + url, { method: 'POST', headers, body: JSON.stringify(body) })
  const api = async (op, args) => {
    const response = await post('/api', { op, args })
    assert.equal(response.status, 200)
    return (await response.json()).value
  }
  await button(panel, 'Lock').waitFor()
  await api('save', { path, text: 'Contact ' + secret })
  const disk = fs.readFileSync(join(root, path), 'utf8')
  assert(disk.includes('⟦privacy:') && !disk.includes(secret))
  const peer = vault({ root, keyBase: temp })
  const files = filesystem({ ...opts, filters: peer.filters })
  const binary = 'sealed.bin'
  const payload = Buffer.from(secret.repeat(300))
  fs.writeFileSync(join(root, binary), payload)
  try {
    const { token } = peer.run({ action: 'unlock', password: 'fictional-only' })
    const args = { path: binary, token }
    const { revision } = await privateAction(files, peer, { ...args, action: 'inspectSource' })
    await privateAction(files, peer, { ...args, action: 'encryptFile', confirmed: true, revision })
    assert.deepEqual(await privateAction(files, peer, { ...args, action: 'readSealed' }), payload)
  } finally {
    peer.lock()
  }
  const sealed = fs.readFileSync(join(root, binary))
  assert(!sealed.includes(secret))
  assert.equal(fs.readdirSync(root).length, 2)
  async function verifyFiles() {
    assert.equal((await api('read', { path })).text, disk)
    assert.equal(await (await post('/download?path=' + path)).text(), disk)
    assert.deepEqual(
      Buffer.from(await (await post('/download?guarded=1&path=' + binary)).arrayBuffer()),
      sealed,
    )
    assert.equal((await post('/download?path=' + binary)).status, 400)
    assert.equal((await post('/vault', { action: 'list' })).status, 400)
    assert(!JSON.stringify(await api('search', { query: 'contact' })).includes(secret))
  }
  await verifyFiles()
  const other = await context.newPage()
  await other.goto(app.url + '/#dashboard')
  const second = other.frameLocator('[data-plugin="layout"]')
  await button(second, 'Settings').click()
  await second.getByText('Privacy', { exact: true }).last().click()
  await second
    .frameLocator('[data-plugin="privacy"][data-surface="settings"]')
    .locator('[name=password]')
    .waitFor({ timeout: 5000 })
  await other.close()
  await panel.getByText('Encrypted copy', { exact: true }).click()
  const review = async (name, buffer, mimeType = 'application/octet-stream') => {
    await panel.locator('input[type=file][multiple]').setInputFiles({ name, buffer, mimeType })
    const row = panel.locator('.setting').filter({ has: panel.getByText(name, { exact: true }) })
    const open = button(row, 'Preview and mask')
    await open.scrollIntoViewIfNeeded()
    await open.press('Enter')
    await panel.locator('b').filter({ hasText: name }).waitFor()
  }
  const download = async (label, scope = panel) => {
    const link = button(scope, label)
    await link.waitFor()
    const [file] = await Promise.all([page.waitForEvent('download'), link.press('Enter')])
    return fs.readFileSync(await file.path())
  }
  for (const [ext, path, tag] of [
    ['docx', 'word/document.xml', 'p'],
    ['docx', 'word/part#2.xml', 'p'],
    ['pptx', 'ppt/slides/slide1.xml', 'p'],
    ['xlsx', 'xl/sharedStrings.xml', 'si'],
  ]) {
    const zip = zipSync({
      [path]: strToU8('<root><' + tag + '><t>mock</t><t>secret</t></' + tag + '></root>'),
      'docProps/core.xml': strToU8('<meta/>'),
    })
    await review((path.includes('#') ? 'variant.' : 'fiction.') + ext, Buffer.from(zip))
    await panel.getByPlaceholder('Find source text').fill('mocksecret')
    await panel.getByRole('button', { name: /Replace matches/ }).click()
    const parts = unzipSync(await download('Export copy for layout review'))
    assert.match(strFromU8(parts[path]), /\*\*\*/)
    assert.doesNotMatch(strFromU8(parts[path]), /mock|secret/)
    assert.equal(strFromU8(parts['docProps/core.xml']), '<meta/>')
  }
  const wav = Buffer.alloc(44 + 16000)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24)
  wav.writeUInt32LE(16000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(16000, 40)
  for (let i = 44; i < wav.length; i += 2) wav.writeInt16LE(9000, i)
  await review('sound.wav', wav, 'audio/wav')
  const range = panel.locator('video').first()
  await range.evaluate(
    (v) => v.readyState || new Promise((r) => (v.onloadedmetadata = () => r(true))),
  )
  const seconds = panel.locator('input[type=number]:not([name])')
  await seconds.nth(0).fill('0.25')
  await seconds.nth(1).fill('0.75')
  const generate = button(panel, 'Generate copy with interval muted')
  assert.equal(await generate.getAttribute('data-variant'), 'default')
  assert.equal(await generate.evaluate(el => getComputedStyle(el).whiteSpace), 'normal')
  await generate.click()
  const muted = await download('Download reviewed copy')
  const rate = muted.readUInt32LE(24)
  assert(muted.readInt16LE(44 + Math.floor(rate / 8) * 2) > 5000)
  assert(
    muted
      .subarray(44 + Math.floor(rate / 3) * 2, 44 + Math.floor((rate * 2) / 3) * 2)
      .every((x) => !x),
  )
  assert(muted.readInt16LE(44 + Math.floor((rate * 7) / 8) * 2) > 5000)
  for (const mode of ['image', 'video', 'tracking']) {
    const video = mode !== 'image',
      tracking = mode === 'tracking'
    const bytes = await page.evaluate(
      async ({ video, tracking }) => {
        const c = document.createElement('canvas')
        c.width = 160
        c.height = 100
        const ctx = c.getContext('2d')
        function draw(i = 0) {
          ctx.fillStyle = tracking && i > 9 ? 'white' : 'red'
          ctx.fillRect(0, 0, 160, 100)
        }
        draw()
        if (!video)
          return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r))).arrayBuffer())]
        const s = c.captureStream(20)
        const audio = new AudioContext()
        const dest = audio.createMediaStreamDestination()
        const tone = audio.createOscillator()
        tone.connect(dest)
        tone.start()
        s.addTrack(dest.stream.getAudioTracks()[0])
        const rec = new MediaRecorder(s, { mimeType: 'video/webm;codecs=vp8,opus' })
        const pieces = []
        rec.ondataavailable = (e) => pieces.push(e.data)
        const done = new Promise((r) => (rec.onstop = r))
        rec.start()
        for (let i = 0; i < 20; i++) {
          draw(i)
          await new Promise((r) => setTimeout(r, 50))
        }
        rec.stop()
        await done
        s.getTracks().forEach((t) => t.stop())
        tone.stop()
        await audio.close()
        return [...new Uint8Array(await new Blob(pieces).arrayBuffer())]
      },
      { video, tracking },
    )
    await review(
      video ? mode + '.webm' : 'picture.png',
      Buffer.from(bytes),
      video ? 'video/webm' : 'image/png',
    )
    const source = panel.locator(video ? 'video' : 'img').first()
    await source.evaluate(async (el) => {
      if (el.tagName === 'IMG') await el.decode()
      else if (!el.readyState) await new Promise((r) => (el.onloadedmetadata = r))
    })
    const overlay = panel.locator('.cursor-crosshair')
    // The settings iframe can still move while the decoded media gets its final height.
    // Let Playwright check actionability and resolve both points inside the same overlay.
    const size = await overlay.evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }))
    assert(size.width > 0 && size.height > 0)
    await overlay.dragTo(overlay, {
      sourcePosition: { x: size.width * 0.3, y: size.height * 0.3 },
      targetPosition: { x: size.width * 0.7, y: size.height * 0.7 },
    })
    await overlay.locator('span').waitFor()
    if (mode === 'video') {
      await seconds.nth(0).fill('')
      assert.equal(await seconds.nth(0).inputValue(), '')
      await button(panel, 'Generate masked copy').press('Enter')
      await panel.getByText('Check the time range', { exact: true }).waitFor()
      assert.equal(await button(panel, 'Download reviewed copy').count(), 0)
      await seconds.nth(0).fill('0')
    }
    if (tracking)
      await panel
        .locator('label')
        .filter({ hasText: /Track|Follow/ })
        .getByRole('checkbox')
        .press('Space')
    await button(panel, 'Generate masked copy').press('Enter')
    const output = await download('Download reviewed copy')
    if (video) {
      // WebM codec identifiers are present in the container track metadata.
      assert(Buffer.from(bytes).includes('A_OPUS'))
      assert(!output.includes('A_OPUS') && !output.includes('A_VORBIS'))
    }
    const frames = await page.evaluate(
      async ({ video, bytes }) => {
        const url = URL.createObjectURL(
          new Blob([new Uint8Array(bytes)], { type: video ? 'video/webm' : 'image/png' }),
        )
        const c = document.createElement('canvas')
        c.width = 160
        c.height = 100
        const ctx = c.getContext('2d'),
          el = document.createElement(video ? 'video' : 'img'),
          frames = []
        el.src = url
        function read() {
          ctx.drawImage(el, 0, 0)
          frames.push([
            ctx.getImageData(80, 50, 1, 1).data[0],
            ctx.getImageData(10, 10, 1, 1).data[0],
          ])
        }
        if (video) {
          el.muted = true
          await new Promise((resolve, reject) => {
            el.onended = () => resolve()
            el.onerror = reject
            function frame() {
              read()
              el.requestVideoFrameCallback(frame)
            }
            el.requestVideoFrameCallback(frame)
            el.play().catch(reject)
          })
        } else {
          await el.decode()
          read()
        }
        URL.revokeObjectURL(url)
        return frames
      },
      { video, bytes: [...output] },
    )
    assert(frames.length >= (video ? 3 : 1))
    for (const [center, corner] of frames)
      assert(center < 20 && (tracking || corner > 220), JSON.stringify(frames))
    if (tracking) assert(frames.at(-1)[1] < 20, JSON.stringify(frames))
  }
  await panel
    .locator('input[type=file][multiple]')
    .setInputFiles({
      name: 'copy.txt',
      buffer: Buffer.from('Contact ' + secret),
      mimeType: 'text/plain',
    })
  const redact = button(panel, 'Redact text')
  await redact.scrollIntoViewIfNeeded()
  await redact.press('Enter')
  const draft = panel.getByRole('textbox', { name: 'Vault text copy' })
  await panel.getByRole('button', { name: 'Replace common sensitive data' }).waitFor()
  assert.equal(await draft.inputValue(), 'Contact ' + secret)
  await button(panel, 'Replace common sensitive data').click()
  await draft.evaluate(
    (el) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('No redaction')), 5000)
        function check() {
          if (!el.value.includes('@')) {
            clearTimeout(timer)
            resolve()
          } else requestAnimationFrame(check)
        }
        check()
      }),
  )
  const textCopy = await download('Download reviewed copy', draft.locator('..'))
  assert(textCopy.includes('Contact ') && !textCopy.includes(secret))
  await button(panel, 'Lock').click()
  await panel.locator('[name=password]').waitFor()
  assert.equal(await panel.locator('[name=password]').getAttribute('placeholder'), 'Vault master password')
  await panel.getByText('Enter the password you set when you created the vault.', { exact: true }).waitFor()
  assert.equal(await panel.locator('[name=repeat]').count(), 0)
  assert.equal(await panel.locator('video').count(), 0)
  assert.equal(
    await panel.getByRole('button', { name: 'Replace common sensitive data' }).count(),
    0,
  )
  await verifyFiles()
  await panel.locator('[name=password]').fill('fictional-only')
  await panel.locator('[type=submit]').first().hover()
  await panel.locator('[type=submit]').first().click()
  await button(panel, 'Lock').waitFor()
  await page.setViewportSize({ width: 390, height: 680 })
  const revokeAll = button(panel, 'Revoke all grants')
  await revokeAll.scrollIntoViewIfNeeded()
  assert(await revokeAll.isDisabled())
  await panel.locator('[data-view-state=empty]').filter({ hasText: 'No active grants' }).waitFor()
  await panel.getByText('AI redaction', { exact: true }).scrollIntoViewIfNeeded()
  await button(panel, 'Lock').scrollIntoViewIfNeeded()
  assert(await panel.locator('body').evaluate((b) => b.scrollWidth <= b.clientWidth + 1))
  await verifyFiles()
  await page.setViewportSize({ width: 1280, height: 860 })
  await api('save', { path: 'repeat.txt', text: 'second note' })
  await api('save', { path: 'manual.txt', text: 'blue moon' })
  await page.goto(app.url + '/#explorer')
  await page.reload()
  const ws = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]')
  await ws.getByRole('treeitem', { name: 'manual.txt', exact: true }).locator('.tree-name').click()
  const view = ws.frameLocator('iframe[data-plugin="files"][data-surface="page"]:visible')
  const overlay = layout.frameLocator('[data-plugin="privacy"][data-surface="overlay"]')
  const field = overlay.getByRole('combobox', { name: 'Label' })
  const openSelection = async () => {
    await view.locator('.monaco-editor .view-lines, textarea.editor').first().click()
    await page.keyboard.press('ControlOrMeta+a')
    await button(view.frameLocator('iframe[title*="Encrypt selected text"]'), 'Encrypt selected text').click()
    await field.waitFor()
  }
  await openSelection()
  await page.setViewportSize({ width: 390, height: 680 })
  assert.equal(await field.inputValue(), 'EncryptedText')
  for (const invalid of ['', 'bad:label', 'a'.repeat(21)]) {
    await field.fill(invalid)
    assert(await button(overlay, 'Encrypt selected text').isDisabled())
  }
  await field.fill('Ema')
  await overlay.getByRole('option', { name: /Email/ }).first().click()
  assert.equal(await field.inputValue(), 'Email')
  await field.fill('Quote')
  assert(await overlay.locator('body').evaluate(b => b.scrollWidth <= b.clientWidth + 1))
  await button(overlay, 'Encrypt selected text').click()
  await field.waitFor({ state: 'detached' })
  const masked = fs.readFileSync(join(root, 'manual.txt'), 'utf8')
  assert.match(masked, /^⟦privacy:Quote:[a-f0-9]{32}⟧$/)
  assert.equal(await (await post('/download?path=manual.txt')).text(), masked)
  await page.setViewportSize({ width: 1280, height: 860 })
  await ws.getByRole('treeitem', { name: 'repeat.txt', exact: true }).locator('.tree-name').click()
  await openSelection()
  assert.equal(await field.inputValue(), 'Quote')
  await button(overlay, 'Remove from label history').click()
  await button(overlay, 'Remove from label history').waitFor({ state: 'detached' })
  assert.equal(await field.inputValue(), 'EncryptedText')
  await button(overlay, 'Cancel').click()
  assert.equal(fs.readFileSync(join(root, 'repeat.txt'), 'utf8'), 'second note')
  await ws.getByRole('treeitem', { name: path, exact: true }).locator('.tree-name').click()
  await button(view, 'View original temporarily').click()
  const restored = view
    .frameLocator('[data-plugin="privacy"]:not([data-surface="button"])')
    .getByText('Contact ' + secret, { exact: true })
  await restored.waitFor()
  await verifyFiles()
  await layout
    .frameLocator('[data-plugin="privacy"][data-surface="button"]')
    .getByRole('button')
    .click()
  await button(
    layout.frameLocator('[data-plugin="privacy"][data-surface="overlay"]'),
    'Lock now',
  ).click()
  await restored.waitFor({ state: 'detached' })
  await verifyFiles()
  assert.deepEqual(errors, [])
})
