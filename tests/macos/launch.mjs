import { finderHarness } from './finder.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync, spawnSync } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { createHash, generateKeyPairSync } from 'node:crypto'
import { chromium } from 'playwright-core'
import { discover } from '../../packages/services/control.mjs'

assert.equal(process.platform, 'darwin')
const temporary = fs.realpathSync(tmpdir())
const home = fs.mkdtempSync(join(temporary, 'studio-mac-'))
process.env.HOME = process.env.TMPDIR = home
for (const key in process.env) if (key.startsWith('STUDIO_')) delete process.env[key]
const run = (cmd, ...args) =>
  execFileSync(cmd, args, {
    encoding: 'utf8',
    timeout: cmd === 'npm' && args[0] === 'pack' ? 240000 : 120000,
    stdio: 'pipe',
  }).trim()
const folder = join(home, "Alpha's \u793a\u4f8b")
fs.mkdirSync(folder)
const file = join(folder, 'fixture #1.md')
fs.writeFileSync(file, '# Desktop fixture')
const uri = 'studio://file' + file.split('/').map(encodeURIComponent).join('/')
const dialog = join(home, 'dialog')
const cli = (...args) => run(join(home, 'node_modules/.bin/studio'), ...args)
async function checkResourceLink(url, browser) {
  const before = controls().map(row => row.pid).sort()
  const result = JSON.parse(cli('open', 'fixture #1.md', '-w', folder, '--no-open', '--json'))
  assert.equal(result.reused, true)
  assert.equal(result.url, new URL(url).origin)
  assert.deepEqual(controls().map(row => row.pid).sort(), before)
  const link = result.resources[0].url
  assert.equal(new URL(link).origin, result.url)
  assert(!link.includes('launch='))
  if (!browser) return
  const debug = await browser.newPage()
  try {
    await debug.goto(link)
    await debug.frameLocator('iframe[data-plugin=layout]')
      .frameLocator('iframe[data-plugin=explorer][data-surface=page]')
      .frameLocator('iframe[data-plugin=files]:visible')
      .getByRole('heading', { name: 'Desktop fixture' }).waitFor()
  } finally {
    await debug.close()
  }
}

async function checkLivePlugin(url, page) {
  await checkResourceLink(url, page && browser)
  const id = page ? 'signed-probe' : 'window-probe'
  const local = join(home,'.studio','projects',createHash('sha256').update(fs.realpathSync(folder)).digest('hex'))
  const lock = join(local, 'extensions.lock.json')
  assert(!fs.existsSync(lock))
  const extension = (...args) =>
    execFileSync(process.execPath, [
      '--import', new URL('../fixtures/install-terminal.mjs', import.meta.url).href,
      join(home, 'node_modules/@yaocoreai/studio/packages/cli/index.mjs'),
      'extension', ...args, '--local',
    ], { cwd: folder, env: { ...process.env, TMPDIR: temporary }, timeout: 120000, stdio: 'pipe' })
  const {source}=JSON.parse(extension('create',id,'--json'))
  assert.equal(source,join(local,'plugins',id))
  assert(!fs.existsSync(join(folder,'.studio')))
  const manifest = join(source,'package.json')
  const origin = new URL(url).origin
  // Synchronous deployment can outlast the server's keep-alive timeout.
  const token = (await (await fetch(origin, { headers: { connection: 'close' } })).text()).match(/name="studio" content="([^"]+)"/)[1]
  const find = value => value.plugins.find(plugin => plugin.id === id)
  async function snapshot() {
    const response = await fetch(origin + '/api', {
      method: 'POST',
      headers: { origin, 'x-studio': token, connection: 'close' },
      body: JSON.stringify({ op: 'bootstrap' }),
    })
    assert.equal(response.status, 200)
    return find((await response.json()).value)
  }
  assert.equal(await snapshot(), undefined)
  const frame = await page?.locator('iframe[data-plugin=layout]').elementHandle()
  let generation
  for (const title of ['First', 'Updated', null]) {
    if (title) {
      fs.writeFileSync(manifest, JSON.stringify({
        name:id,version:'1.0.0',studio:{id,title,apiVersion:1,type:'plugin'},
      }))
      extension('deploy', id, '--yes')
    } else extension('uninstall', id, '--yes')
    const matches = plugin => title
      ? plugin?.active && plugin.title === title && plugin.installationScope === 'local'
      : !plugin
    if (page) {
      await page.waitForResponse(async response =>
        response.url() === origin + '/api' && response.request().postDataJSON()?.op === 'bootstrap' &&
        matches(find((await response.json()).value)))
      assert(await frame.evaluate(element => element.isConnected))
    }
    const plugin = await snapshot()
    assert(matches(plugin))
    if (title) {
      assert.notEqual(plugin.generation, generation)
      generation = plugin.generation
    }
  }
  fs.unlinkSync(lock)
  assert.equal(await snapshot(), undefined)
  console.log('Live deployment, update and uninstall passed', id)
}

let finder
function launch(app, target, choice) {
  if (finder) return finder.launch(app, target)
  const env = [
    'HOME=' + home,
    'TMPDIR=' + home,
    'PATH=' + home + ':/usr/bin:/bin:/usr/sbin:/sbin',
    'LANG=en_US.UTF-8',
  ]
  run(
    '/usr/bin/open',
    '-n',
    ...env.flatMap((v) => ['--env', v]),
    ...(!target ? [app] : ['-a', app, ...(choice ? ['-u'] : []), target]),
  )
  if (choice) run(dialog, app, choice, home.split('/').at(-1))
}
const controls = () =>
  fs
    .readdirSync(home)
    .filter((n) => n.startsWith('studio-control-'))
    .flatMap((n) =>
      fs.readdirSync(join(home, n), { withFileTypes: true }).flatMap((entry) => {
        if (!entry.isFile() || !/^(?:app-)?[a-f0-9]{64}-\d+-[a-f0-9-]{36}$/.test(entry.name))
          return []
        try {
          return [
            {
              port: Number(entry.name.split('-').at(-6)),
              pid: JSON.parse(fs.readFileSync(join(home, n, entry.name))).pid,
            },
          ]
        } catch (error) {
          if (error.code === 'ENOENT') return []
          throw error
        }
      }),
    )
async function wait(fn, reason) {
  for (let i = 0; i < 450; i++) {
    const result = await fn()
    if (result) return result
    await sleep(200)
  }
  throw Error(reason)
}
const argsFor = (pid) =>
  spawnSync('/bin/ps', ['-ww', '-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).stdout ||
  ''
async function cleanup() {
  const processes = spawnSync('/usr/bin/pgrep', ['-f', home + '/(Applications|node_modules)/'], {
    encoding: 'utf8',
  })
    .stdout.trim()
    .split('\n')
    .filter(Boolean)
    .map(Number)
  const owned = [...new Set([...processes, ...controls().map((c) => c.pid)])].filter((pid) =>
    argsFor(pid).includes(home + '/'),
  )
  for (const pid of owned) {
    try {
      process.kill(pid)
    } catch (e) {
      if (e.code !== 'ESRCH') throw e
    }
  }
  await wait(
    () => owned.every((pid) => !argsFor(pid).includes(home + '/')),
    'Desktop process still active',
  )
}
let browser
try {
  const archive = run('npm', 'pack', '--ignore-scripts', '--silent', '--pack-destination', home)
  run(
    'npm',
    'install',
    '--prefix',
    home,
    '--no-audit',
    '--no-fund',
    '--ignore-scripts',
    '--prefer-offline',
    join(home, archive),
  )
  run(
    '/usr/bin/swiftc',
    '-module-cache-path',
    join(home, 'modules'),
    resolve('tests/macos/dialog.swift'),
    '-o',
    dialog,
  )
  if (process.argv.includes('--finder')) finder = finderHarness(home, run)
  const app = JSON.parse(cli('launcher', 'install', '--window', '--json')).path
  assert.equal(app, join(home, 'Applications/Studio.app'))
  run('/usr/bin/codesign', '--verify', '--strict', app)
  const external = join(home, 'external')
  fs.mkdirSync(external)
  fs.writeFileSync(join(external, '.studio'), 'invalid environment')
  const cases = [
    [undefined, 'icon'],
    [folder, 'folder'],
    [file, 'file'],
    [uri, 'cancel', 'Cancel'],
    [uri, 'URI', 'Open'],
    ['studio://file' + external, 'URI folder', 'Open'],
  ]
  const scenarios = finder ? cases.filter(([, , choice]) => !choice) : cases
  const launcher = finder ? finder.prepare(app) : app
  for (const [target, name, choice] of scenarios) {
    console.log('WebKit', name)
    const before = controls()
    launch(launcher, target, choice)
    if (choice === 'Cancel') {
      await sleep(1200)
      assert.deepEqual(
        controls()
          .map((c) => c.pid)
          .sort(),
        before.map((c) => c.pid).sort(),
      )
      continue
    }
    const row = await wait(
      () => controls().find((r) => !before.some((b) => b.pid === r.pid)),
      'No new server',
    )
    const instance = await wait(async () => {
      const session = await discover(undefined, undefined, row.port)
      return session?.status.ready && session.status.appMode === 'window' && session
    }, 'No WebKit tab')
    assert.equal(instance.status.readonly, !!choice)
    const { url } = instance
    const token = (await (await fetch(url)).text()).match(/name="studio" content="([^"]+)"/)[1]
    const { value } = await (
      await fetch(url + '/api', {
        method: 'POST',
        headers: { origin: url, 'x-studio': token },
        body: JSON.stringify({ op: 'bootstrap' }),
      })
    ).json()
    assert.equal(value.root, name === 'URI folder' ? external : target ? folder : '')
    if (choice) assert.equal(value.home, join(home, '.studio'))
    if (target === file || target === uri) assert.equal(value.name, 'fixture #1.md')
    if (!finder && target === folder) await checkLivePlugin(url)
    if (finder) await cleanup()
  }
  if (!finder) {
    console.log('WebKit restore and reuse')
    const current = await discover(folder)
    const count = current.status.appTabs.length
    launch(launcher)
    await wait(async () => {
      const next = await discover(folder)
      return next?.url === current.url && next.status.appTabs.length > count
    }, 'App did not restore the existing writable folder')
  }
  await cleanup()
  cli('launcher', 'uninstall')
  assert(!fs.existsSync(app))
  const keys = generateKeyPairSync('ed25519')
  const priv = join(home, 'sign.pem'),
    pub = join(home, 'publisher.pem'),
    release = join(home, 'release')
  fs.writeFileSync(priv, keys.privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 })
  fs.writeFileSync(pub, keys.publicKey.export({ format: 'pem', type: 'spki' }))
  let product = join(home, 'Applications', 'Desktop Test.app')
  cli(
    'distribution',
    'build',
    resolve('dist/distribution.json'),
    '--sign-key',
    priv,
    '--output',
    release,
  )
  cli('distribution', 'app', release, '--output', product, '--public-key', pub)
  run('/usr/bin/codesign', '--verify', '--strict', product)
  // Capture only the final HTTP browser handoff. The app and its embedded runtime run unchanged.
  const handoff = join(home, 'handoff')
  fs.writeFileSync(join(home, 'open'), '#!/bin/sh\nprintf "%s" "$1" > "$HOME/handoff"\n', {
    mode: 0o700,
  })
  browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  if (finder) product = finder.prepare(product)
  let restoredPort
  for (const [target, name, choice] of scenarios) {
    console.log('Signed', name)
    fs.rmSync(handoff, { force: true })
    const before = controls()
    launch(product, target, choice)
    if (choice === 'Cancel') {
      await sleep(1200)
      assert.deepEqual(
        controls()
          .map((c) => c.pid)
          .sort(),
        before.map((c) => c.pid).sort(),
      )
      assert(!fs.existsSync(handoff))
      continue
    }
    const url = await wait(
      () => fs.existsSync(handoff) && fs.readFileSync(handoff, 'utf8'),
      'Browser not opened',
    )
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+(?:\/|$)/)
    const port = Number(new URL(url).port)
    if (name === 'icon') restoredPort = port
    if (target === folder) assert.equal(port, restoredPort)
    assert(controls().some((r) => r.port === port && argsFor(r.pid).includes(product + '/')))
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url() === new URL(url).origin + '/api' &&
          r.request().postDataJSON()?.op === 'bootstrap',
      ),
      page.goto(url),
    ])
    const { value } = await response.json()
    assert.equal(value.root, name === 'URI folder' ? external : folder)
    assert.equal(!!value.readonly, !!choice)
    const layout = page.frameLocator('iframe[data-plugin=layout]')
    const explorer = layout.frameLocator('iframe[data-plugin=explorer][data-surface=page]')
    if (target === file || target === uri) {
      await explorer
        .frameLocator('iframe[data-plugin=files]:visible')
        .getByRole('heading', { name: 'Desktop fixture' })
        .waitFor()
    } else {
      await layout
        .frameLocator('iframe[data-plugin=dashboard][data-surface=page]')
        .locator('[data-widget]')
        .first()
        .waitFor()
      if (target === folder) {
        if (!finder) await checkLivePlugin(url, page)
        await layout.getByRole('tab', { name: 'Explorer' }).click()
        await explorer.getByRole('treeitem', { name: 'fixture #1.md', exact: true }).waitFor()
      }
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser?.close()
  await cleanup()
  try {
    finder?.check()
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
}
