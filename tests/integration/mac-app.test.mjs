import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { execFileSync } from 'node:child_process'
import { environment, base } from '../../packages/services/environment.mjs'
import { serve } from '../../packages/server/index.mjs'
import { controlChannel, desktopInstances, discover } from '../../packages/services/control.mjs'
import { hash } from '../../packages/services/files.mjs'
import { saveSpace, defaultSpace, readSpaces } from '../../packages/services/app-spaces.mjs'
import { manageSpaces, appCommand, routeDesktop } from '../../packages/cli/mac-app.mjs'

function isolate(t) {
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-launcher-'))
  const previous = process.env.HOME
  process.env.HOME = home
  t.after(() => {
    process.env.HOME = previous
    fs.rmSync(home, { recursive: true, force: true })
  })
  return home
}

test(
  'macOS launcher installs explicitly, quotes paths and preserves foreign files',
  { skip: process.platform !== 'darwin' },
  (t) => {
    const home = isolate(t)
    const cli = (...args) =>
      execFileSync(process.execPath, [join(base, 'packages/cli/index.mjs'), 'app', ...args], {
        cwd: home,
        encoding: 'utf8',
        stdio: 'pipe',
      })
    const target = join(home, "Alpha's $project")
    fs.mkdirSync(target)
    assert.equal(JSON.parse(cli('status')).installed, false)
    const app = cli('install').trim()
    assert.throws(() => cli('install', '--window', '--browser'))
    cli('install', '--window')
    assert.match(fs.readFileSync(join(app, 'Contents/MacOS/Studio'), 'utf8'), /--window/)
    assert.equal(app, join(home, 'Applications', 'Studio.app'))
    assert.equal(cli('install', '-w', target).trim(), app)
    const script = join(app, 'Contents/MacOS/Studio')
    execFileSync('/bin/sh', ['-n', script])
    assert.match(fs.readFileSync(script, 'utf8'), /item 1 of argv/)
    assert.doesNotMatch(fs.readFileSync(script, 'utf8'), /message "studio app status"/)
    assert.equal(defaultSpace(), target)
    environment({ root: target, home: join(home, '.studio'), wid: hash(target) }).sync()
    assert.equal(defaultSpace(), target)
    assert(!fs.readFileSync(script, 'utf8').includes(target))
    assert.equal(JSON.parse(cli('status')).installed, true)

    cli('uninstall')
    assert(!fs.existsSync(app))
    fs.symlinkSync(target, app)
    assert.throws(() => cli('install'))
    assert.throws(() => cli('uninstall'))
    assert(fs.lstatSync(app).isSymbolicLink())
  },
)

test('only the app tab follows authenticated one-use workspace navigation', async (t) => {
  const temp = isolate(t)
  const home = join(temp, '.studio')
  const start = async (name, desktop = true) => {
    const root = join(temp, name)
    fs.mkdirSync(root)
    const opts = {
      root,
      home,
      wid: hash(root),
      manageSpaces,
      desktop: desktop && name === 'Alpha',
      terminal: name === 'Beta',
    }
    const env = environment(opts)
    env.sync()
    const app = await serve(opts, env, 0, true)
    t.after(() => {
      app.server.close()
      app.server.closeAllConnections()
    })
    const token = (await (await fetch(app.url)).text()).match(/name="studio" content="([^"]+)"/)[1]
    const call = async (op, args) =>
      (
        await (
          await fetch(app.url + '/api', {
            method: 'POST',
            headers: { origin: app.url, 'x-studio': token },
            body: JSON.stringify({ op, args }),
          })
        ).json()
      ).value
    const tab = randomUUID()
    const poll = async (extra = {}) =>
      (
        await call('poll', {
          tab,
          app: true,
          focused: true,
          visible: true,
          ...extra,
        })
      ).control
    return { root, call, tab, poll, ...(await discover(root)) }
  }
  const a = await start('Alpha'),
    b = await start('Beta'),
    other = await start('other', false)
  assert.equal((await desktopInstances()).length, 2)
  if (process.platform === 'darwin') {
    const { promisify } = await import('node:util')
    const { execFile } = await import('node:child_process')
    const { stdout } = await promisify(execFile)(process.execPath, [
      join(base, 'packages/cli/index.mjs'),
      'app',
      'status',
    ])
    const urls = JSON.parse(stdout)
      .instances.map((entry) => entry.url)
      .sort()
    assert.deepEqual(urls, [a.url, b.url].sort())
  }
  await assert.rejects(other.grant('browser'))
  assert.equal(await routeDesktop(a.root, home, false), false)
  saveSpace(a.root, true, readSpaces().version)
  const { ticket } = await a.grant('browser')
  const session = await a.call('appClaim', { ticket, mode: 'browser' })
  assert.ok(session)
  assert.equal(await a.call('appClaim', { ticket, mode: 'browser' }), undefined)
  await a.poll({ session })
  const origin = (await a.call('bootstrap', {})).plugins.find((p) => p.id === 'workspace').origin
  const call = (request, auth = session) =>
    a.call('appSpaces', {
      origin,
      session: auth,
      mode: 'browser',
      tab: a.tab,
      request,
    })
  assert.equal(await call({ action: 'list' }, randomUUID()), undefined)
  const { rows, version } = await call({ action: 'list' })
  const beta = rows.find((r) => r.terminal)
  assert.equal(beta.url, b.url)
  const context = { root: a.root, port: a.status.port, mode: 'browser', readonly: true }
  for (const action of ['choose', 'default'])
    await assert.rejects(manageSpaces(context, { action, id: beta.id, version }), /Access denied/)
  assert.equal(defaultSpace(), a.root)
  assert.equal(
    await call({ action: 'browser', id: 'unknown', url: 'https://example.org', version }),
    undefined,
  )
  assert.equal(await routeDesktop(b.root, home, false), false)
  assert.equal(await a.poll({ session }), undefined)
  assert.equal(await call({ action: 'default', id: beta.id, version: 'bad' }), undefined)
  assert.equal(await call({ action: 'switch', id: 'bad', version }), undefined)
  const message = await call({ action: 'switch', id: beta.id, version })
  assert.equal(message.destination, b.status.port)
  assert.equal(defaultSpace(), a.root)
  const get = async (path, referrer = a.url) =>
    (
      await fetch(b.url + path, {
        headers: {
          referer: referrer + '/',
          'sec-fetch-site': 'same-site',
          'sec-fetch-dest': 'document',
        },
        mode: 'same-origin',
      })
    ).status
  // Node fetch overwrites Sec-Fetch-Mode. Use a raw request to simulate a browser navigation.
  const { request } = await import('node:http')
  const navigate = (path, from = a.url) =>
    new Promise((resolve, reject) => {
      request(
        b.url + path,
        {
          headers: {
            referer: from + '/',
            'sec-fetch-mode': 'navigate',
            'sec-fetch-site': 'same-site',
            'sec-fetch-dest': 'document',
          },
        },
        (res) => {
          res.resume()
          resolve(res.statusCode)
        },
      )
        .on('error', reject)
        .end()
    })
  const path = '/?studioApp=1'
  assert.equal(await get(path), 400)
  assert.equal(await navigate('/api'), 400)
  assert.equal(await navigate(path, other.url), 400)
  assert.equal(await navigate(path), 200)
  assert.equal(await navigate(path), 400)
  assert.ok(await b.call('appClaim', { ticket: message.ticket, mode: 'browser' }))
  assert.equal((await discover(a.root)).status.appFocus, null)
})

test('leaving closes the notification stream and retires unused instances', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 })
  const channel = controlChannel({}, () => null, false, true)
  const tab = randomUUID()
  const state = { tab, app: true, focused: true, visible: true }
  channel.poll(state)
  const response = new EventEmitter()
  let woke = false
  response.writeHead = (status) => assert.equal(status, 204)
  response.end = () => {
    woke = true
  }
  channel.listen(tab, response)
  channel.leave(tab)
  assert(woke)
  channel.poll(state)
  t.mock.timers.tick(14999)
  assert(!channel.expired())
  t.mock.timers.tick(1000)
  assert(channel.expired())
  channel.poll({ ...state, tab: randomUUID() })
  assert(!channel.expired())
  channel.close()
})

test(
  'startup requires an explicit valid default and recovers from removal',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    const home = isolate(t)
    const start = (pick) => appCommand('start', undefined, (args) => args[1], 'window', pick)
    const a = join(home, 'A'),
      b = join(home, 'B')
    fs.mkdirSync(a)
    fs.mkdirSync(b)
    assert.equal(
      await start((initial, missing) => {
        assert.ok(initial && !missing)
        return a
      }),
      a,
    )
    assert.equal(await start(() => assert.fail()), a)
    fs.rmdirSync(a)
    assert.equal(
      await start((initial, missing) => {
        assert.ok(initial && missing)
        return null
      }),
      undefined,
    )
    assert.equal(readSpaces().defaultWorkspace, a)
    assert(!fs.existsSync(a))
    fs.chmodSync(b, 0o555)
    assert.throws(() => saveSpace(b, true, readSpaces().version))
    fs.chmodSync(b, 0o755)
    assert.equal(await start(() => b), b)
    assert.equal(defaultSpace(), b)
    fs.rmdirSync(b)
    fs.mkdirSync(a)
    const { repairDefault } = await import('../../packages/cli/mac-app.mjs')
    assert.deepEqual(await repairDefault({ root: a }, () => null), {})
    assert.equal(readSpaces().defaultWorkspace, b)
    assert.deepEqual(await repairDefault({ root: a }, () => a), {})
    assert.equal(defaultSpace(), a)
  },
)

test(
  'macOS picker accepts JXA string and numeric OK and leaves cancellation empty',
  { skip: process.platform !== 'darwin' },
  (t) => {
    const home = isolate(t)
    const script = join(home, 'picker.js')
    const source = fs.readFileSync(join(base, 'packages/cli/mac-choose.js'), 'utf8')
    fs.writeFileSync(
      script,
      source
        .replace(
          'const panel = $.NSOpenPanel.openPanel',
          `const panel = {runModal: JSON.parse(argv[4]), URL: {path: $('Selected')}}`,
        )
        .replace('app.activateIgnoringOtherApps(true)', '')
        .replace('app.setActivationPolicy(0)', ''),
    )
    for (const result of ['1', 1, '0', 0, -1000]) {
      const value = execFileSync(
        '/usr/bin/osascript',
        [
          '-l',
          'JavaScript',
          script,
          'open',
          'Select',
          'Folder',
          join(base, 'packages/cli/Studio.icns'),
          JSON.stringify(result),
        ],
        { encoding: 'utf8' },
      )
      assert.equal(value.trim(), Number(result) === 1 ? 'Selected' : '')
    }
  },
)

test('stale terminal cards cannot become writable or target a restarted server', async (t) => {
  const temp = isolate(t)
  const root = join(temp, 'Home'),
    target = join(temp, 'Terminal')
  for (const path of [root, target]) fs.mkdirSync(path)
  saveSpace(root, true, readSpaces().version)
  saveSpace(target, false, readSpaces().version)
  const { spaceMenu } = await import('../../packages/services/app-spaces.mjs')
  const instance = {
    root: target,
    terminal: true,
    url: 'http://127.0.0.1:5555',
    status: { port: 5555, readonly: true },
  }
  const card = async (instances) =>
    (await spaceMenu(root, 5554, instances)).rows.find((r) => r.path === target)
  const old = await card([{ ...instance, instanceId: 'first' }])
  assert.notEqual(old.id, (await card([{ ...instance, instanceId: 'second' }])).id)
  assert.notEqual(old.id, (await card([])).id)
  for (const action of ['default', 'switch', 'browser'])
    await assert.rejects(
      manageSpaces(
        { root, port: 5554, mode: 'browser' },
        { action, id: old.id, version: readSpaces().version },
      ),
      /Workspace list changed/,
    )
  assert.equal(defaultSpace(), root)
})
