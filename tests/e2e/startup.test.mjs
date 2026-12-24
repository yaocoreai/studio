import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync, spawn } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { once } from 'node:events'
import { chromium } from 'playwright-core'

// Exercise real launchers with independent build caches. Never use the checkout's .studio.
test('Cold and warm development, installed CLI and signed product render a usable window', async (t) => {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-start-'))
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }))
  const source = join(temp, 'repo')
  const home = join(temp, 'home')
  fs.mkdirSync(home)
  const env = { ...process.env, HOME: home, LANG: 'en_US.UTF-8', TMPDIR: temp }
  for (const key of Object.keys(env)) if (key.startsWith('STUDIO_')) delete env[key]
  for (const name of [
    'packages',
    'plugins',
    'languages',
    'presets',
    'tools',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'node_modules',
  ]) {
    fs.cpSync(resolve(name), join(source, name), {
      recursive: true,
      verbatimSymlinks: true,
      mode: fs.constants.COPYFILE_FICLONE,
      filter: (file) => !['.cache', '.studio', '.git'].includes(basename(file)),
    })
  }
  const file = join(source, 'sample.md')
  fs.writeFileSync(file, '# Launch fixture')
  const browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  t.after(() => browser.close())
  const dev = ['npm', 'run', 'dev', '--']
  async function launch(label, command, args, mode, cacheHit) {
    console.log(label)
    const child = spawn(command[0], [...command.slice(1), ...args, '--no-open', '-p', '0'], {
      env,
      cwd: command === dev ? source : temp,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const done = once(child, 'exit')
    let log = ''
    const context = await browser.newContext()
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
      if (
        r.status() >= 400 &&
        ['document', 'script', 'stylesheet'].includes(r.request().resourceType())
      )
        errors.push(r.status() + ' ' + r.url())
    })
    page.setDefaultTimeout(15000)
    let timer
    try {
      const url = await new Promise((accept, reject) => {
        timer = setTimeout(() => reject(Error('Launch timeout')), 180000)
        child.stderr.on('data', (data) => {
          log += data
        })
        child.stdout.on('data', (data) => {
          log += data
          const address = log.match(/^http:\/\/127\.0\.0\.1:\d+$/m)
          if (address) accept(address[0])
        })
        done.then(() => reject(Error('Server exited')), reject)
      })
      clearTimeout(timer)
      if (cacheHit !== undefined) assert.equal(log.includes('Build cache valid'), cacheHit)
      const guide = execFileSync(process.execPath, [
        join(source, 'packages/cli/index.mjs'), 'extension', 'skill', 'document',
        '-p', new URL(url).port,
      ], { cwd: temp, env, encoding: 'utf8' })
      assert.match(guide, /index.mdx/)
      const [boot] = await Promise.all([
        page.waitForResponse(
          (r) => r.url() === url + '/api' && r.request().postDataJSON()?.op === 'bootstrap',
        ),
        page.goto(url),
      ])
      const { value } = await boot.json()
      assert.equal(value.root, mode === 'empty' ? '' : source)
      const preset = JSON.parse(fs.readFileSync(join(source, 'presets/default.json')))
      assert.deepEqual(
        value.plugins
          .filter((p) => p.active && p.origin)
          .map((p) => p.id)
          .sort(),
        preset.sort(),
      )
      const layout = page.frameLocator('iframe[data-plugin=layout]')
      const explorer = layout.frameLocator('iframe[data-plugin=explorer][data-surface=page]')
      if (label === 'dev cached') {
        await explorer
          .frameLocator('iframe[data-plugin=files]:visible')
          .getByRole('heading', { name: 'Launch fixture' })
          .waitFor()
      }
      if (mode !== 'file') {
        const dashboard = layout.frameLocator('iframe[data-plugin=dashboard][data-surface=page]')
        if (label !== 'dev cold' && mode === 'folder')
          await layout.getByRole('tab', { name: 'Welcome' }).click()
        await dashboard.locator('[data-widget]').first().waitFor()
        if (mode === 'folder') {
          await layout.getByRole('tab', { name: 'Explorer' }).click()
          await explorer
            .getByRole('treeitem', { name: 'sample.md', exact: true })
            .locator('.tree-name')
            .click()
        }
      }
      if (mode !== 'empty') {
        const viewer = explorer.frameLocator('iframe[data-plugin=files]:visible')
        await viewer.getByRole('heading', { name: 'Launch fixture' }).waitFor()
      }
      assert.deepEqual(errors, [])
    } catch (e) {
      throw Error(label + '\n' + log.slice(-1200) + '\n' + errors.join('\n'), { cause: e })
    } finally {
      clearTimeout(timer)
      await context.close()
      if (child.exitCode === null && child.signalCode === null) process.kill(-child.pid, 'SIGTERM')
      await done
    }
  }
  await launch('dev cold', dev, [], 'folder', false)
  // A cold launch must not install a second copy of the distribution.
  for (const parent of [source, home]) {
    assert(!fs.existsSync(join(parent, '.studio/plugins')))
    const folder = join(parent, '.studio')
    fs.mkdirSync(folder,{recursive:true})
    fs.writeFileSync(join(folder,'extensions.lock.json'), JSON.stringify({
      format:1, entries:{}, productState:{}
    }))
  }
  await launch('dev cached', dev, [], 'folder', true)
  await launch('dev single', dev, [file], 'file', true)
  const run = (cwd, cmd, ...args) =>
    execFileSync(cmd, args, { cwd, env, encoding: 'utf8', timeout: 150000 }).trim()
  const pkg = run(
    process.cwd(),
    'npm',
    'pack',
    '--silent',
    '--ignore-scripts',
    '--pack-destination',
    temp,
  )
  run(
    temp,
    'npm',
    'install',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    '--prefer-offline',
    join(temp, pkg),
  )
  const cli = [join(temp, 'node_modules/.bin/studio')]
  await launch('npm empty', cli, [], 'empty')
  await launch('npm folder after dev', cli, [source], 'folder')
  await launch('npm single', cli, [file], 'file')
  const keys = generateKeyPairSync('ed25519')
  const pub = join(temp, 'pub.pem'),
    priv = join(temp, 'private.pem')
  fs.writeFileSync(pub, keys.publicKey.export({ type: 'spki', format: 'pem' }))
  fs.writeFileSync(priv, keys.privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
  const release = join(temp, 'release')
  run(
    temp,
    cli[0],
    'distribution',
    'build',
    join(source, 'dist/distribution.json'),
    '--sign-key',
    priv,
    '--output',
    release,
  )
  const product = [
    join(release, 'runtime/node'),
    join(release, 'runtime/packages/cli/index.mjs'),
    'distribution',
    'run',
    release,
    '--public-key',
    pub,
  ]
  await launch('signed empty', product, [], 'empty')
  await launch('signed folder', product, ['-w', source], 'folder')
  await launch('signed single', product, ['--uri', 'studio://file' + file], 'file')
  if (process.platform === 'darwin') {
    console.log('Signed desktop and npm terminal handoff')
    const previous = { HOME: process.env.HOME, TMPDIR: process.env.TMPDIR }
    const children = []
    const start = async (command, ...args) => {
      const child = spawn(command[0], [...command.slice(1), ...args, '--no-open'], {
        env,
        cwd: temp,
      })
      children.push(child)
      let output = ''
      child.stderr.on('data', (data) => {
        output += data
      })
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('Launch timeout')), 45000)
        child.stdout.on('data', (data) => {
          output += data
          const url = output.match(/^http:\/\/127\.0\.0\.1:\d+$/m)?.[0]
          if (url) {
            clearTimeout(timer)
            resolve(url)
          }
        })
        child.once('exit', () => {
          clearTimeout(timer)
          reject(Error(output.slice(-400)))
        })
      })
    }
    const a = join(temp, 'Alpha'),
      b = join(temp, 'Beta')
    fs.mkdirSync(a)
    fs.mkdirSync(b)
    const page = await browser.newPage()
    try {
      process.env.HOME = home
      process.env.TMPDIR = temp
      const { discover } = await import('../../packages/services/control.mjs')
      const { readFolders } = await import('../../packages/services/recent-folders.mjs')
      const race = join(temp, 'Race')
      fs.mkdirSync(race)
      const urls = await Promise.all([start(cli, race), start(cli, race), start(cli, race)])
      assert.equal(new Set(urls).size, 1)
      const reports = () => JSON.parse(run(temp, cli[0], 'app', 'status', '--json')).instances
      assert.equal(reports().filter((row) => row.root === race).length, 1)
      assert.notEqual(await start(cli, race, '--readonly'), urls[0])
      assert.equal(reports().filter((row) => row.root === race).length, 2)
      assert.equal(readFolders().recent.length, 0)
      const owner = children.length
      const first = await start(product, '--desktop', '-w', a)
      assert.equal(await start(cli, a), first)
      const second = await start(cli, b, '-p', '0')
      assert.notEqual(second, first)
      const signed = await discover(a)
      assert(signed.product && !signed.terminal)
      const { ticket } = await signed.grant('browser')
      await page.goto(first + '/?studioApp=1#launch=' + ticket)
      const layout = page.frameLocator('iframe[data-plugin=layout]')
      const explorer = layout.frameLocator('iframe[data-plugin=explorer][data-surface=page]')
      async function change(name, url) {
        await layout.getByRole('tab', { name: 'Explorer' }).click()
        await explorer.getByRole('button', { name: 'Switch folder' }).click()
        await explorer.getByRole('button', { name: new RegExp('^' + name) }).click()
        await page.waitForURL(url + '/**')
        await layout.getByRole('tab', { name: 'Explorer' }).waitFor()
      }
      await change('Beta', second)
      assert.equal(readFolders().recent[0], b)
      assert.equal(await start(product, '--desktop'), second)
      assert((await discover(b)).terminal)
      await change('Alpha', first)
      assert.equal(readFolders().recent[0], a)
      assert.equal(await start(product, '--desktop'), first)
      await change('Beta', second)
      for (let n = 0; n < 55 && children[owner].exitCode === null; n++)
        await new Promise((r) => setTimeout(r, 500))
      assert.equal(children[owner].exitCode, 0)
      assert.equal((await discover(b)).url, second)
    } finally {
      await page.close()
      for (const child of children) if (child.exitCode === null && !child.signalCode) child.kill()
      for (const [key, value] of Object.entries(previous))
        if (value === undefined) delete process.env[key]
        else process.env[key] = value
    }
  }
})
