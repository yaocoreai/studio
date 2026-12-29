// Run after building. One isolated Chrome process per scenario.
// Examples: node tests/performance/stress.mjs tree 50000, tabs 100, or text 100.
// Heap and TaskDuration refer to the Explorer renderer. Large text timings end at the first segment.
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const [kind, number] = process.argv.slice(2),
  n = Number(number)
const sizes = { tree: [1000, 10000, 50000], tabs: [10, 30, 100], text: [1, 10, 100] }
if (!Object.hasOwn(sizes, kind) || !sizes[kind].includes(n))
  throw Error('Expected tree 1000/10000/50000, tabs 10/30/100 or text 1/10/100')
const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-stress-'))
process.env.HOME = process.env.TMPDIR = temp
for (const key of Object.keys(process.env)) if (key.startsWith('STUDIO_')) delete process.env[key]
const { serve } = await import('../../packages/server/index.mjs')
const { environment } = await import('../../packages/services/environment.mjs')
const { hash } = await import('../../packages/services/files.mjs')
const opts = { root: join(temp, 'work'), home: join(temp, '.studio'), base: process.cwd() }
let app, browser
const sample = { kind, n }
try {
  fs.mkdirSync(opts.root)
  const tabs = []
  if (kind === 'tree') {
    const dir = join(opts.root, 'large')
    fs.mkdirSync(dir)
    for (let i = 0; i < n; i++) fs.writeFileSync(join(dir, 'item' + i + '.md'), '# Test')
  } else if (kind === 'tabs') {
    for (let i = 0; i < n; i++) {
      const name = 'doc' + i + '.md'
      tabs.push({ name, path: name, dir: false, ext: '.md' })
      fs.writeFileSync(join(opts.root, name), '# Document ' + i)
    }
  } else if (kind === 'text') {
    const block = 'Fictional content for testing only.'.padEnd(127, 'a') + '\n'
    const fd = fs.openSync(join(opts.root, 'sample.txt'), 'w')
    try {
      for (let i = 0; i < n; i++) fs.writeSync(fd, block.repeat(8192))
    } finally {
      fs.closeSync(fd)
    }
  } else throw Error('Expected tree, tabs or text')
  const cache = join(opts.home, 'cache', hash(opts.root))
  fs.mkdirSync(cache, { recursive: true })
  fs.writeFileSync(
    join(cache, 'state.json'),
    JSON.stringify({ sidebar: true, ...(tabs.length ? { tabs, active: tabs[0].path } : {}) }),
  )
  app = await serve(opts, environment(opts), 0, true)
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--js-flags=--max-old-space-size=768', '--enable-precise-memory-info'],
  })
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(15000)
  page.on('crash', () => (sample.crash = true))
  const ws = page
    .frameLocator('[data-plugin=layout]')
    .frameLocator('[data-plugin=explorer][data-surface=page]')
  const tree = ws.locator('[role=tree]').first()
  const view = ws.frameLocator('iframe[data-plugin=files][data-surface=page]:visible')
  const heading = (i) => view.getByRole('heading', { name: 'Document ' + i, exact: true })
  const started = Date.now()
  await page.goto(app.url + '/#explorer')
  await tree.waitFor()
  if (tabs.length) await heading(0).waitFor()
  sample.ready = Date.now() - started
  await page.waitForTimeout(500)
  const frame = await (await tree.elementHandle()).ownerFrame()
  const cdp = await page.context().newCDPSession(frame)
  await cdp.send('Performance.enable')
  const stats = async () => {
    const m = Object.fromEntries(
      (await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]),
    )
    return {
      heapMiB: Math.round(m.JSHeapUsedSize / 1048576),
      cpu: Math.round(m.TaskDuration * 1000),
    }
  }
  sample.before = await stats()
  await tree.evaluate(() => {
    window.stalls = []
    new PerformanceObserver((list) =>
      window.stalls.push(...list.getEntries().map((e) => Math.round(e.duration))),
    ).observe({ type: 'longtask' })
  })
  async function time(from, to) {
    const start = await from.evaluate((el) => {
      const t = Date.now()
      el.click()
      return t
    })
    return to.evaluate(
      (el, t) =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done(Date.now() - t))),
        ),
      start,
    )
  }
  if (kind === 'tree') {
    const row = tree.locator('[data-tree-path="large"]')
    const first = '[data-tree-path="large/item0.md"]'
    sample.open = await time(row, tree.locator(first))
    sample.rows = await tree.locator('.tree-row').count()
    sample.cards = await ws.locator('.shelf .resource').count()
    const end = '[data-tree-path="large/item' + (n - 1) + '.md"]'
    for (const selector of ['.tree-wrap', '.shelf']) {
      const area = ws.locator(selector).first()
      await area.evaluate((el) => (el.scrollTop = el.scrollHeight))
      await area.locator(end).waitFor()
      sample[selector] = await area.evaluate((el) => {
        const last = el.querySelectorAll('[data-tree-path]')
        return Math.round(
          last[last.length - 1].getBoundingClientRect().bottom - el.getBoundingClientRect().bottom,
        )
      })
    }
  } else if (kind === 'tabs') {
    const times = []
    for (let i = 1; i <= 100; i++) {
      const k = i % n
      times.push(await time(ws.getByRole('tab', { name: tabs[k].name, exact: true }), heading(k)))
      if (i % 25 === 0) sample['step' + i] = await stats()
    }
    times.sort((a, b) => a - b)
    for (const p of [50, 95, 99]) sample['p' + p] = times[p - 1]
    sample.views = await ws.locator('iframe[data-plugin=files]').count()
  } else {
    sample.open = await time(
      tree.locator('[data-tree-path="sample.txt"]'),
      view
        .locator('pre[aria-label="Text segment"],.monaco-editor .view-line,textarea.editor')
        .first(),
    )
    sample.preview = await view.locator('pre[aria-label="Text segment"]').count()
  }
  sample.after = await stats()
  sample.long = await tree.evaluate(() => [window.stalls.length, Math.max(...window.stalls, 0)])
} catch (error) {
  sample.error = error.message.slice(0, 175)
  process.exitCode = 1
} finally {
  console.log(JSON.stringify(sample))
  await browser?.close()
  app?.server.closeAllConnections()
  app?.server.close()
  fs.rmSync(temp, { recursive: true, force: true })
}
