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
    'clients',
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
  const debugFile = 'debug #\u6d4b\u8bd5.md'
  fs.writeFileSync(join(source, debugFile), '# Debug target')
  fs.writeFileSync(join(source, 'compiler.mdx'), '# Compiler fixture')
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
        join(source, 'packages/cli/index.mjs'), 'extension', 'skill', 'canvas',
        '-p', new URL(url).port,
      ], { cwd: temp, env, encoding: 'utf8' })
      assert.match(guide, /index.json/)
      const [boot] = await Promise.all([
        page.waitForResponse(
          (r) => r.url() === url + '/api' && r.request().postDataJSON()?.op === 'bootstrap',
        ),
        page.goto(url),
      ])
      const { value } = await boot.json()
      assert.equal(value.root, mode === 'empty' ? '' : source)
      const preset = JSON.parse(fs.readFileSync(join(source, 'presets/default.json')))
      const catalog=JSON.parse(fs.readFileSync(join(source,'dist/catalog.json')))
      assert.deepEqual(value.plugins.filter(p=>p.active).map(p=>p.id).sort(),[...preset].sort())
      assert.deepEqual(
        value.plugins
          .filter((p) => p.active && p.origin)
          .map((p) => p.id)
          .sort(),
        preset.filter(id=>catalog[id].viewBundle).sort(),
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
      if (mode === 'folder' && label !== 'dev cold') {
        const port = new URL(url).port
        const query = (...argv) => execFileSync(process.execPath,
          [join(source, 'packages/cli/index.mjs'), ...argv],
          { cwd: source, env, encoding: 'utf8', timeout: 15000 })
        if (label === 'dev cached') {
          const repeated = execFileSync('npm', ['run', 'dev', '--', '--no-open', '-p', port],
            { cwd: source, env, encoding: 'utf8', timeout: 15000 })
          assert.match(repeated, /already running/)
          assert(repeated.includes(url))
          assert(!repeated.includes('Build cache valid'))
        }
        const resource = JSON.parse(query('open', debugFile, '--no-open', '--json', '-p', port))
        assert.equal(resource.reused, true)
        assert.equal(resource.url, url)
        assert(resource.clients >= 1)
        const isolated = await browser.newPage()
        try {
          await isolated.goto(resource.resources[0].url)
          await isolated.frameLocator('iframe[data-plugin=layout]')
            .frameLocator('iframe[data-plugin=explorer][data-surface=page]')
            .frameLocator('iframe[data-plugin=files]:visible')
            .getByRole('heading', { name: 'Debug target' }).waitFor()
        } finally {
          await isolated.close()
        }
      }
      assert.deepEqual(errors, [])
      if (label === 'dev cached' && process.platform !== 'win32') {
        await explorer.getByRole('treeitem', { name: 'compiler.mdx', exact: true }).locator('.tree-name').click()
        await explorer.frameLocator('iframe[data-plugin=files]:visible')
          .frameLocator('[data-plugin="mdx"]')
          .frameLocator('iframe[sandbox~="allow-scripts"]')
          .getByRole('heading', { name: 'Compiler fixture' }).waitFor()
        // Kill npm alone while the browser and document compiler are both live.
        child.kill('SIGKILL')
        await done
        const groupAlive = () => {
          try {
            process.kill(-child.pid, 0)
            return true
          } catch (error) {
            if (error.code === 'ESRCH') return false
            // Darwin can deny a group probe while orphaned children are being reaped.
            // Check the actual process table before declaring the group gone.
            if (process.platform !== 'darwin' || error.code !== 'EPERM') throw error
            return execFileSync('/bin/ps', ['-axo', 'pgid='], { encoding: 'utf8' })
              .split(/\s+/).includes(String(child.pid))
          }
        }
        try {
          for (let i = 0; i < 80 && groupAlive(); i++)
            await new Promise(resolve => setTimeout(resolve, 100))
          assert(!groupAlive(), 'Development process group survived npm')
          await assert.rejects(fetch(url, { signal: AbortSignal.timeout(2000) }), /fetch failed/)
        } finally {
          if (groupAlive()) process.kill(-child.pid, 'SIGKILL')
        }
      }
    } catch (e) {
      throw Error(label + '\n' + log.slice(-3200) + '\n' + errors.join('\n'), { cause: e })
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
    '--prefix',
    temp,
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    '--prefer-offline',
    join(temp, pkg),
  )
  const cli = [join(temp, 'node_modules/.bin/studio')]
  assert.equal(run(temp,join(temp,'node_modules/.bin/stu'),'--version'),run(temp,cli[0],'--version'))
  assert.match(run(temp,cli[0]),/studio COMMAND/)
  await launch('npm explicit empty', cli, [], 'empty')
  await launch('npm folder after dev', cli, [source], 'folder')
  await launch('npm single', cli, [file], 'file')
  for (const name of ['react', 'react-dom', 'typescript', 'esbuild'])
    assert.equal(fs.existsSync(join(temp, 'node_modules', name)), false)
  const tools = (...args) => JSON.parse(run(temp, cli[0], 'extension', 'toolchain', ...args, '--json'))
  assert.equal(tools('--dry-run').status, 'missing')
  const prepared = tools()
  assert.equal(prepared.status, 'ready')
  assert.deepEqual(tools(), prepared)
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
      const { discover,findInstances } = await import('../../packages/services/control.mjs')
      const { readFolders,changeFolders } = await import('../../clients/launcher/recent-folders.mjs')
      const race = join(temp, 'Race')
      fs.mkdirSync(race)
      const urls = await Promise.all([start(cli, race), start(cli, race), start(cli, race)])
      assert.equal(new Set(urls).size, 1)
      const reports=()=>findInstances(race)
      assert.equal((await reports()).length,1)
      assert.notEqual(await start(cli,race,'--readonly'),urls[0])
      assert.equal((await reports()).length,2)
      assert.equal(readFolders().recent.length, 0)
      const owner = children.length
      const first = await start(product, '--desktop', '-w', a)
      const terminal=await start(cli,a)
      assert.notEqual(terminal,first)
      const second=await start(product,'--desktop','-w',b)
      assert.notEqual(second,first)
      changeFolders('add',b)
      const signed=await discover(a,undefined,Number(new URL(first).port))
      assert(signed.product && !signed.terminal)
      const { ticket } = await signed.grant('browser')
      await page.goto(first + '/?studioApp=1#launch=' + ticket)
      const layout = page.frameLocator('iframe[data-plugin=layout]')
      async function change(name,url){
        await layout.getByRole('tab', { name: 'Explorer' }).click()
        const button=layout.frameLocator('iframe[data-plugin=explorer][data-surface=page]').frameLocator('iframe[data-plugin=launcher-ui][data-surface=page]')
        await button.getByRole('button',{name:'Switch project'}).click()
        const dialog=layout.frameLocator('iframe[data-plugin=launcher-ui][data-surface=overlay]')
        await dialog.getByRole('button',{name,exact:true}).click()
        await page.waitForURL(url + '/**')
        await layout.getByRole('tab', { name: 'Explorer' }).waitFor()
      }
      await change('Beta', second)
      assert.equal(readFolders().last, b)
      assert.equal(await start(product, '--desktop'), second)
      assert.equal((await discover(a)).url,terminal)
      await change('Alpha', first)
      assert.equal(readFolders().last, a)
      assert.equal(await start(product, '--desktop'), first)
      // A file notification stream can outlive the outgoing tab. It must not
      // keep a switched-away desktop instance listening indefinitely.
      const token = (await (await fetch(first)).text()).match(/name="studio" content="([^"]+)"/)[1]
      const watch = await fetch(first + '/watch', {
        method: 'POST', headers: { origin: first, 'x-studio': token },
      })
      assert.equal(watch.status, 200)
      await change('Beta', second)
      for (let n = 0; n < 55 && children[owner].exitCode === null; n++)
        await new Promise((r) => setTimeout(r, 500))
      assert.equal(children[owner].exitCode, 0)
      assert.match(await watch.text(), /"reset"/)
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
