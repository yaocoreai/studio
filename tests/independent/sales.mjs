import { chromium } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import assert from 'node:assert/strict'
const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'sales-'))
const cwd = join(temp, 'shop'),
  home = join(temp, 'home')
const env = {
  ...process.env,
  HOME: home,
  TMPDIR: temp,
  npm_config_cache: join(temp, 'cache'),
  LANG: 'en_US.UTF-8',
}
const cli = resolve('packages/cli/index.mjs')
const invoke = (cwd, ...args) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--import',
        resolve('tests/fixtures/install-terminal.mjs'),
        cli,
        ...args,
        '--json',
      ],
      { cwd, env, encoding: 'utf8', stdio: 'pipe' },
    ),
  )
const run = (...args) => invoke(cwd, ...args)
let browser
const servers = []
async function start(cwd) {
  const server = spawn(process.execPath, [cli, '.', '-p', '0', '--json'], {
    cwd,
    env,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  servers.push(server)
  const lines = createInterface({ input: server.stdout })
  for await (const line of lines) return JSON.parse(line).url
  throw Error('Studio exited before publishing a URL')
}
try {
  fs.mkdirSync(home)
  fs.cpSync(resolve('examples/sales/orders'), join(cwd, 'orders'), {
    recursive: true,
  })
  const first = JSON.parse(
    fs.readFileSync(join(cwd, 'orders/a.json'), 'utf8'),
  )[0]
  assert.equal(run('status').running, false)
  const url = await start(cwd)
  browser = await chromium.launch({ channel: 'chrome', env })
  const page = await browser.newPage({ viewport: { width: 1280, height: 810 } })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 200))
  })
  await page.goto(url)
  const layout = page.frameLocator('iframe[data-plugin=layout]')
  await layout.getByText('Preview', { exact: true }).first().click()
  await layout.getByText('Apply', { exact: true }).last().click()
  await layout
    .getByText('Add the workbench guide to this folder?')
    .waitFor({ state: 'hidden' })
  assert.match(
    fs.readFileSync(join(cwd, 'AGENTS.md'), 'utf8'),
    /studio extension skill studio\/development.md/,
  )
  assert.equal(run('status').running, true)
  const { source } = run('extension', 'create', 'sales-desk', '--project')
  assert.equal(source, join(cwd, 'sales-desk'))
  for (const file of ['index.tsx', 'package.json'])
    fs.copyFileSync(
      resolve('examples/plugins/sales-desk', file),
      join(source, file),
    )
  fs.symlinkSync(resolve('node_modules'), join(source, 'node_modules'), 'dir')
  const deploy = ['extension', 'deploy', './sales-desk']
  const plan = run(...deploy, '--dry-run')
  assert.deepEqual(plan.permissions, ['read'])
  assert.equal(plan.missingBuildModules, undefined)
  assert.throws(
    () =>
      execFileSync(process.execPath, [cli, ...deploy, '--json'], {
        cwd,
        env,
        stdio: 'pipe',
      }),
    /Review the source/,
  )
  assert.equal(run(...deploy, '--yes').id, 'sales-desk')
  await page.reload()
  try {
    const tab = layout.frameLocator('iframe[data-plugin=sales-desk]:visible')
    await layout.getByText('Sales', { exact: true }).first().click()
    const see = (text) => tab.getByText(text, { exact: true }).first().waitFor()
    await see('$212.00')
    await see('$121.00')
    await see('a.json #3 · Duplicate ID')
    await see('a.json #4 · Invalid row')
    await tab.getByText('2026-04-02', { exact: true }).click()
    await see('$38.00')
    await tab.getByText('All dates', { exact: true }).click()
    fs.copyFileSync(
      resolve('examples/sales/c.json'),
      join(cwd, 'orders/c.json'),
    )
    await see('$337.00')
    await see('$191.00')
    const explorer = layout.getByText('Explorer', { exact: true }).first()
    const nav = layout.getByText('Sales', { exact: true }).first()
    assert((await nav.boundingBox()).x > (await explorer.boundingBox()).x)
    if (process.env.SALES_CAPTURE)
      await page.screenshot({ path: process.env.SALES_CAPTURE })
    await page.setViewportSize({ width: 420, height: 740 })
    await see('$337.00')
    assert.equal(
      await tab
        .locator('section')
        .filter({ hasText: 'Sales overview' })
        .last()
        .evaluate((e) => e.scrollWidth <= e.clientWidth),
      true,
    )
    fs.writeFileSync(join(cwd, 'orders/a.json'), JSON.stringify([first]))
    await see('$312.00')
    await see('Excluded records · All dates (0)')
    await tab.getByText('2026-04-03', { exact: true }).click()
    await see('$70.00')
    fs.unlinkSync(join(cwd, 'orders/c.json'))
    await see('$187.00')
    await see('$108.00')
    const entry = join(source, 'index.tsx')
    fs.writeFileSync(
      entry,
      fs.readFileSync(entry, 'utf8').replace('Sales overview', 'Sales report'),
    )
    assert.equal(run(...deploy, '--yes').id, 'sales-desk')
    await page.reload()
    await layout.getByText('Sales', { exact: true }).first().click()
    await see('$187.00')
    await see('Sales report')
    const orders = join(cwd, 'orders')
    fs.renameSync(orders, join(cwd, 'backup'))
    await see('Retry')
    await tab.getByRole('button', { name: 'Retry' }).press('Enter')
    await see('Retry')
    fs.mkdirSync(orders)
    await see(
      'Add a JSON array of orders to the orders folder to see sales here.',
    )
    const upload = join(orders, 'April #1.JSON')
    fs.writeFileSync(upload, '[')
    await see('April #1.JSON · Invalid JSON')
    assert.equal(await tab.getByText('$0.00').count(), 0)
    fs.writeFileSync(
      upload,
      '\uFEFF' +
        JSON.stringify([
          null,
          { ...first, date: '2026-02-30' },
          { ...first, cost: 13000 },
          { ...first, id: ' A ' },
        ]),
    )
    await see('April #1.JSON #2 · Invalid row')
    await see('April #1.JSON #4 · Duplicate ID')
    await see('-$5.00')
    fs.writeFileSync(upload, '[]')
    await see(
      'Add a JSON array of orders to the orders folder to see sales here.',
    )
    // Same user, different roots and independent installations of the same ID.
    const second = join(temp, 'Second shop #2')
    fs.mkdirSync(join(second, 'orders'), { recursive: true })
    fs.writeFileSync(
      join(second, 'orders/a.json'),
      JSON.stringify([{ ...first, sales: 8888 }]),
    )
    const other = await browser.newPage()
    other.setDefaultTimeout(6000)
    other.on('pageerror', (e) => errors.push(e.message))
    await other.goto(await start(second))
    const otherLayout = other.frameLocator('iframe[data-plugin=layout]')
    await otherLayout.getByText('Explorer', { exact: true }).first().waitFor()
    assert.equal(
      await otherLayout.getByText('Sales', { exact: true }).count(),
      0,
    )
    const plugin = join(second, 'sales-desk')
    fs.cpSync(resolve('examples/plugins/sales-desk'), plugin, {
      recursive: true,
    })
    fs.symlinkSync(resolve('node_modules'), join(plugin, 'node_modules'), 'dir')
    assert.equal(invoke(second, ...deploy, '--yes').id, 'sales-desk')
    await other.reload()
    await otherLayout.getByText('Sales', { exact: true }).first().click()
    const secondTab = otherLayout.frameLocator(
      'iframe[data-plugin=sales-desk]:visible',
    )
    await secondTab.getByText('Sales overview', { exact: true }).waitFor()
    await secondTab.getByText('$88.88', { exact: true }).first().waitFor()
    await page.bringToFront()
    await see('Sales report')
    await see(
      'Add a JSON array of orders to the orders folder to see sales here.',
    )
    assert.deepEqual(errors, [])
    console.log('Sales checks passed')
  } catch (e) {
    for (const frame of page.frames())
      console.log((await frame.locator('body').innerText()).slice(0, 300))
    throw e
  }
} finally {
  await browser?.close()
  await Promise.all(
    servers.map(async (server) => {
      if (server.exitCode !== null || server.signalCode !== null) return
      const exited = once(server, 'exit')
      server.kill()
      await exited
    }),
  )
  fs.rmSync(temp, { recursive: true, force: true })
}
