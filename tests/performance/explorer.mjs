// Run after building Studio. Pass --trace to collect Chrome main-thread totals.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { isolateStorage } from '../fixtures/storage-env.mjs'

const trace = process.argv.includes('--trace')
test('Explorer click-to-display benchmark', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-profile-'))
  let app, browser
  t.after(async () => {
    await browser?.close()
    app?.server.closeAllConnections()
    app?.server.close()
    fs.rmSync(temp, { recursive: true, force: true })
  })
  for (const key of ['HOME', 'TMPDIR']) {
    const before = process.env[key]
    process.env[key] = temp
    t.after(() => {
      if (before === undefined) delete process.env[key]
      else process.env[key] = before
    })
  }
  isolateStorage(t)
  const { serve } = await import('../../packages/server/index.mjs')
  const { environment } = await import('../../packages/services/environment.mjs')
  const { hash } = await import('../../packages/services/files.mjs')
  const root = join(temp, 'work'),
    home = join(temp, '.studio'),
    opts = { root, home, base: process.cwd() }
  fs.mkdirSync(root)
  const expanded = []
  for (let i = 0; i < 10; i++) {
    const dir = 'case' + i
    if (i < 4) expanded.push(dir)
    fs.mkdirSync(root + '/' + dir)
    for (let j = 0; j < (i < 4 ? 150 : 40); j++)
      fs.writeFileSync(root + '/' + dir + '/note' + j + '.md', '# Sample ' + i + ' ' + j + '\n')
  }
  const cache = home + '/cache/' + hash(root)
  fs.mkdirSync(cache, { recursive: true })
  fs.writeFileSync(cache + '/state.json', JSON.stringify({ expanded, sidebar: true }))
  app = await serve(opts, environment(opts), 0, true)
  browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  const page = await browser.newPage()
  page.setDefaultTimeout(45000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(app.url + '/#explorer')
  const ws = page
    .frameLocator('[data-plugin="layout"]')
    .frameLocator('[data-plugin="explorer"][data-surface="page"]')
  const button = (path) => ws.locator('.shelf [data-tree-path="' + path + '"]')
  const view = ws.frameLocator('iframe[data-plugin="files"][data-surface="page"]:visible')
  const heading = (i) => view.getByRole('heading', { name: 'Sample ' + i + ' 0', exact: true })
  await ws.locator('[data-tree-path="case3/note149.md"]').waitFor()
  const cdp = await page.context().newCDPSession(page)
  const events = []
  const results = { folder: [], firstMarkdown: [], nextMarkdown: [], switchTab: [] }
  if (trace) {
    cdp.on('Tracing.dataCollected', (e) => events.push(...e.value))
    await cdp.send('Tracing.start', {
      categories:
        'devtools.timeline,blink.user_timing,disabled-by-default-devtools.timeline,disabled-by-default-v8.cpu_profiler',
      options: 'record-as-much-as-possible',
    })
  }
  // Keep tracing separate from the full timing run. Wait two frames after the target
  // appears so the browser has a paint opportunity. Locator overhead is included.
  async function measure(label, from, to) {
    await from.waitFor()
    await page.waitForTimeout(350)
    const start = await from.evaluate((el, label) => {
      performance.mark(label)
      const t = Date.now()
      el.click()
      return t
    }, label)
    return await to.evaluate(
      (el, start) =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(Date.now() - start))),
        ),
      start,
    )
  }
  for (let i = 4; i < (trace ? 7 : 10); i++) {
    const dir = 'case' + i,
      file = button(dir + '/note0.md')
    const a = await measure('dir' + i, ws.locator('[data-tree-path="' + dir + '"]').first(), file)
    const b = await measure('file' + i, file, heading(i))
    results.folder.push(a)
    if (i === 4) results.firstMarkdown.push(b)
    else results.nextMarkdown.push(b)
  }
  const last = trace ? 6 : 9
  for (let i = 0; i < 4; i++) {
    const n = last - 1 + (i % 2)
    const tab = ws.getByRole('tab', { name: 'note0.md', exact: true }).nth(n - 4)
    results.switchTab.push(await measure('switch' + i, tab, heading(n)))
  }
  if (trace) {
    const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r))
    await cdp.send('Tracing.end')
    await done
    const main = new Set(
      events
        .filter((e) => e.name === 'thread_name' && e.args.name === 'CrRendererMain')
        .map((e) => e.pid + ':' + e.tid),
    )
    const durations = { FunctionCall: 0, MinorGC: 0, Layout: 0, Paint: 0 }
    for (const e of events)
      if (e.ph === 'X' && main.has(e.pid + ':' + e.tid) && Object.hasOwn(durations, e.name))
        durations[e.name] += e.dur / 1000
    t.diagnostic('Renderer totals in ms (overlap possible) ' + JSON.stringify(durations))
  }
  assert.deepEqual(errors, [])
  for (const [name, values] of Object.entries(results)) {
    const sorted = [...values].sort((a, b) => a - b)
    const median =
      (sorted[Math.floor((values.length - 1) / 2)] + sorted[Math.floor(values.length / 2)]) / 2
    t.diagnostic(name + ' median ' + median + ' ms, samples ' + values.join(', '))
  }
})
