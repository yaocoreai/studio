import { chromium } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import assert from 'node:assert/strict'
const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'formats-'))
const cwd = join(temp, 'lab'),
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
async function start(cwd, ...flags) {
  const server = spawn(
    process.execPath,
    [cli, '.', ...flags, '--no-open', '-p', '0', '--json'],
    {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  )
  servers.push(server)
  const lines = createInterface({ input: server.stdout })
  for await (const line of lines) return JSON.parse(line).url
  throw Error('Studio exited before publishing a URL')
}
try {
  fs.mkdirSync(home)
  fs.cpSync(resolve('examples/custom-formats'), cwd, {
    recursive: true,
    filter: (path) => !path.endsWith('/node_modules'),
  })
  const deploy = ['extension', 'deploy', './format-reader', '--local']
  assert.deepEqual(run(...deploy, '--dry-run').permissions, ['read', 'write'])
  run(...deploy, '--yes')
  const url = await start(cwd)
  browser = await chromium.launch({ channel: 'chrome', env })
  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  const open = async (path) => {
    await page.goto(
      run('open', path, '--no-open', '-p', new URL(url).port).resources[0].url,
    )
  }
  await open('Pack.xxx')
  const layout = page.frameLocator('iframe[data-plugin=layout]')
  await layout.getByText('Preview', { exact: true }).first().click()
  await layout.getByText('Apply', { exact: true }).last().click()
  for (const [path, name, draft, external] of [
    ['Pack.xxx', 'Pack.xxx', 'Day hike\nWater\nBoots', 'Day hike\nMap'],
    ['Trip.xxx', 'body.txt', 'Meet at noon.', 'Meet at the lake.'],
    ['Trip.xxx', 'index.json', '{"title":"Lake"}', '{"title":"Hill"}'],
  ]) {
    if (name === 'body.txt') await open(path)
    const file = join(cwd, path === name ? path : join(path, name))
    let view
    for (let i = 0; i < 60 && !view; i++) {
      for (const frame of page.frames())
        if (await frame.getByRole('textbox', { name, exact: true }).isVisible())
          view = frame
      if (!view) await page.waitForTimeout(100)
    }
    assert(view, 'Missing editor ' + name)
    const input = view.getByRole('textbox', { name, exact: true })
    const section = input.locator('xpath=ancestor::section[1]')
    const save = section.locator('button').last()
    await input.fill('')
    await view.getByText('Invalid format').waitFor()
    assert(await save.isDisabled())
    await input.fill(draft)
    fs.writeFileSync(file, external)
    await save.click()
    await view.getByText(/Version conflict/).waitFor()
    assert.equal(await input.inputValue(), draft)
    assert.equal(fs.readFileSync(file, 'utf8'), external)
    assert(await save.isDisabled())
    await view.getByText('Use this revision and keep draft').click()
    if (name === 'Pack.xxx') {
      fs.writeFileSync(file, external + '\nCompass')
      await save.click()
      await view.getByText(/Version conflict/).waitFor()
      assert.equal(fs.readFileSync(file, 'utf8'), external + '\nCompass')
      await view.getByText('Use this revision and keep draft').click()
    }
    await save.click()
    await section.getByText('Saved', { exact: true }).waitFor()
    assert.equal(fs.readFileSync(file, 'utf8'), draft)
    console.log(name, 'passed')
  }
  const readOnlyUrl = await start(cwd, '--readonly')
  const ro = await browser.newPage()
  await ro.goto(
    run(
      'open',
      'Pack.xxx',
      '--readonly',
      '--no-open',
      '-p',
      new URL(readOnlyUrl).port,
    ).resources[0].url,
  )
  for (let i = 0; i < 60; i++) {
    const frame = ro.frames().find((f) => f.url().includes('format-reader'))
    if (frame && (await frame.getByLabel('Pack.xxx').isVisible())) break
    await ro.waitForTimeout(100)
  }
  const fields = await Promise.all(
    ro
      .frames()
      .map((f) =>
        f
          .getByRole('textbox', { name:'Pack.xxx', exact: true })
          .evaluateAll((nodes) => nodes.map((n) => n.readOnly)),
      ),
  )
  assert.deepEqual(fields.flat(), [true])
  console.log('Read-only passed')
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
