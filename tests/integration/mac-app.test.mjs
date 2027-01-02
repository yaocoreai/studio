import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { Agent, request as httpRequest } from 'node:http'
import { connect } from 'node:net'
import { EventEmitter, once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { environment, base } from '../../packages/services/environment.mjs'
import { serve } from '../../packages/server/index.mjs'
import { controlChannel, desktopInstances, discover } from '../../packages/services/control.mjs'
import { hash } from '../../packages/services/files.mjs'
import { rememberFolder, readFolders, waitForFolderChange } from '../../clients/launcher/recent-folders.mjs'
import {
  manageFolders,
  resolveTarget,
  writeLauncher,
  routeDesktop,
} from '../../clients/launcher/mac-app.mjs'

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

test('Folder menus reconcile missed file events and release watchers on disconnect', async (t) => {
  const home = isolate(t)
  rememberFolder(home, readFolders().version)
  const response = new EventEmitter()
  let closed = 0
  const watch = t.mock.method(fs, 'watch', () =>
    Object.assign(new EventEmitter(), { close() { closed++ } }),
  )
  t.mock.timers.enable({ apis: ['setInterval'] })
  const pending = waitForFolderChange(readFolders().version, response)
  const other = join(home, 'other')
  fs.mkdirSync(other)
  rememberFolder(other, readFolders().version)
  t.mock.timers.tick(2000)
  assert.equal(await pending, true)
  const disconnected = waitForFolderChange(readFolders().version, response)
  response.emit('close')
  assert.equal(await disconnected, false)
  assert.equal(response.listenerCount('close'), 0)
  assert.equal(closed, watch.mock.callCount())
})

test(
  'macOS launcher installs explicitly, quotes paths and preserves foreign files',
  { skip: process.platform !== 'darwin' },
  (t) => {
    const home = isolate(t)
    const cli = (...args) =>
      execFileSync(process.execPath, [join(base, 'packages/cli/index.mjs'), 'launcher', ...args], {
        cwd: home,
        encoding: 'utf8',
        stdio: 'pipe',
      })
    const target = join(home, "Alpha's $project")
    fs.mkdirSync(target)
    assert.equal(JSON.parse(cli('status', '--json')).installed, false)
    const app = JSON.parse(cli('install', '--json')).path
    assert.throws(() => cli('install', '--window', '--browser'))
    cli('install', '--window')
    assert.match(fs.readFileSync(join(app, 'Contents/Resources/Studio.sh'), 'utf8'), /--window/)
    assert.equal(app, join(home, 'Applications', 'Studio.app'))
    assert.throws(() => cli('install', '-w', target))
    const script = join(app, 'Contents/Resources/Studio.sh')
    execFileSync('/bin/sh', ['-n', script])
    assert.match(fs.readFileSync(script, 'utf8'), /item 1 of argv/)
    assert.doesNotMatch(fs.readFileSync(script, 'utf8'), /message "studio app status"/)
    assert.deepEqual(readFolders().recent, [])
    environment({
      root: target,
      home: join(home, '.studio'),
    }).inspect()
    assert.deepEqual(readFolders().recent, [])
    assert(!fs.readFileSync(script, 'utf8').includes(target))
    assert.equal(JSON.parse(cli('status', '--json')).installed, true)

    cli('uninstall')
    assert(!fs.existsSync(app))
    fs.symlinkSync(target, app)
    assert.throws(() => cli('install'))
    assert.throws(() => cli('uninstall'))
    assert(fs.lstatSync(app).isSymbolicLink())
  },
)

test(
  'macOS URL receiver validates scheme and forwards one literal read-only URI',
  { skip: process.platform !== 'darwin' },
  (t) => {
    const home = isolate(t)
    const app = join(home, 'Studio.app')
    fs.mkdirSync(app)
    fs.writeFileSync(join(home, 'index.mjs'), 'console.log(JSON.stringify(process.argv.slice(2)))')
    writeLauncher(app, 'browser', home)
    execFileSync('/usr/bin/codesign', ['--verify', '--strict', app])
    const plist = JSON.parse(
      execFileSync('/usr/bin/plutil', [
        '-convert',
        'json',
        '-o',
        '-',
        join(app, 'Contents/Info.plist'),
      ]),
    )
    assert.deepEqual(plist.CFBundleURLTypes[0].CFBundleURLSchemes, ['studio'])
    assert.equal(plist.CFBundleExecutable, 'applet')
    const script = join(app, 'Contents/Resources/Studio.sh')
    const uri = "studio://site/add//%23?x='$(echo hello)'&x=2#z"
    assert.deepEqual(JSON.parse(execFileSync(script, [uri])), ['client', 'start', '--browser', uri])
    assert.deepEqual(JSON.parse(execFileSync(script, [home])), ['client', 'start', '--browser', '-w', home])
    assert.throws(() => execFileSync(script, ['--version']))
    assert.throws(() => execFileSync(script, [uri, '--home']))
  },
)

test('only the app tab follows authenticated one-use explorer navigation', async (t) => {
  const temp = isolate(t)
  const home = join(temp, '.studio')
  const start = async (name, desktop = true) => {
    const root = join(temp, name)
    fs.mkdirSync(root)
    const opts = {
      root,
      home,
      client:desktop?(await import('../../clients/launcher/mac-app.mjs')).createClient():undefined,
      clientId:desktop?'launcher':undefined,desktop,
    }
    const env = environment(opts)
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
    return { root, call, tab, poll, server: app.server, token, ...(await discover(root)) }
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
      'launcher',
      'status',
      '--json',
    ])
    const urls = JSON.parse(stdout)
      .instances.map((entry) => entry.url)
      .sort()
    assert.deepEqual(urls, [a.url, b.url].sort())
  }
  await assert.rejects(other.grant('browser'))
  assert.equal(await routeDesktop(a.root, home, false), false)
  rememberFolder(a.root, readFolders().version)
  ;(await import('../../clients/launcher/recent-folders.mjs')).changeFolders('add',b.root)
  const connected = a.waitForTab('browser')
  const { ticket } = await a.grant('browser')
  const session = await a.call('appClaim', { ticket, mode: 'browser' })
  assert.ok(session)
  assert.equal(await a.call('appClaim', { ticket, mode: 'browser' }), undefined)
  await a.poll({ session })
  assert.equal((await connected).status, 'ok')
  const origin = (await a.call('bootstrap', {})).plugins.find((p) => p.id === 'launcher-ui').origin
  const call = (request, auth = session) =>
    a.call('clientMessage', {
      origin,
      session: auth,
      mode: 'browser',
      tab: a.tab,
      request,
    })
  assert.equal(await call({ action: 'list' }, randomUUID()), undefined)
  const { rows, version } = await call({ action: 'list' })
  const beta = rows.find((r) => r.path===b.root)
  assert.equal(beta.url, b.url)
  const context = {
    root: a.root,
    port: a.status.port,
    mode: 'browser',
    readonly: true,
  }
  for (const action of ['choose', 'child', 'default'])
    await assert.rejects(manageFolders(context, { action, id: beta.id, version }), /Access denied/)
  for (const id of ['../Beta','/tmp','.studio','nested/../Beta'])
    await assert.rejects(manageFolders({...context,readonly:false}, { action:'child', id, version }), /Access denied/)
  assert.equal(readFolders().recent[0], a.root)
  assert.equal(
    await call({
      action: 'browser',
      id: 'unknown',
      url: 'https://example.org',
      version,
    }),
    undefined,
  )
  assert.equal(await routeDesktop(b.root, home, false), false)
  assert.equal(await a.poll({ session }), undefined)
  assert.equal(await call({ action: 'default', id: beta.id, version: 'bad' }), undefined)
  assert.equal(await call({ action: 'switch', id: 'bad', version }), undefined)
  // Keep a subscription and a partially received control request across retirement.
  // A long keep-alive timeout makes waiting for the client to disconnect observable.
  a.server.keepAliveTimeout = 60000
  // Chromium can preconnect without ever sending a first HTTP request.
  const preconnect = connect(a.status.port, '127.0.0.1')
  t.after(() => preconnect.destroy())
  await once(preconnect, 'connect')
  const disconnected = once(preconnect, 'close')
  const agent = new Agent({ keepAlive: true })
  t.after(() => agent.destroy())
  const post = (path) => httpRequest(a.url + path, {
    method: 'POST', agent, headers: { origin: a.url, 'x-studio': a.token },
  })
  const watch = post('/watch')
  const subscribed = once(watch, 'response')
  watch.end()
  const [stream] = await subscribed
  stream.resume()
  const ended = once(stream, 'end')
  const late = post('/api')
  const answered = once(late, 'response')
  late.write('{"op":"controlWait","args":')
  const upload = post('/upload?path=handoff.txt')
  const uploaded = once(upload, 'response')
  upload.write('before ')
  const closed = once(a.server, 'close')
  const message = await call({ action: 'switch', navigate:true, id: beta.id, version })
  assert.equal(message.destination, b.status.port)
  assert.equal(readFolders().recent[0], a.root)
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
  assert.equal(readFolders().last, b.root)
  assert.equal((await discover(a.root)).status.appFocus, null)
  const timeout = AbortSignal.timeout(27500)
  const expired = new Promise((_, reject) =>
    timeout.addEventListener('abort', () => reject(Error('Desktop server did not retire'))),
  )
  await Promise.race([ended, expired])
  late.end(JSON.stringify({ tab: randomUUID() }) + '}')
  const [answer] = await Promise.race([answered, expired])
  answer.resume()
  assert.equal(answer.statusCode, 503)
  upload.end('after')
  const [saved] = await Promise.race([uploaded, expired])
  saved.resume()
  assert.equal(saved.statusCode, 200)
  assert.equal(fs.readFileSync(join(a.root, 'handoff.txt'), 'utf8'), 'before after')
  await Promise.race([Promise.all([closed, disconnected]), expired])
  assert.equal(b.server.listening, true)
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
  'App restores a confirmed folder and falls back to empty when it disappears',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    const home = isolate(t)
    const start = resolveTarget
    const a=join(home,'A'), b=join(home,'B')
    fs.mkdirSync(a)
    fs.mkdirSync(b)
    assert.deepEqual(await start(),{})
    assert.deepEqual(await start(a),{root:a})
    const file = join(b, 'test.md')
    fs.writeFileSync(file, 'test')
    assert.deepEqual(await start(file), {resource:file})
    const uri = 'studio://file' + file
    assert.deepEqual(await start(uri), {resource:uri})
    rememberFolder(a, readFolders().version)
    assert.deepEqual(await start(), {root:a})
    fs.rmdirSync(a)
    assert.deepEqual(await start(),{})
    assert(!fs.existsSync(a))
    fs.chmodSync(b, 0o555)
    assert.deepEqual(await start(b),{root:b})
    fs.chmodSync(b, 0o755)
  },
)

test(
  'macOS picker accepts JXA string and numeric OK and leaves cancellation empty',
  { skip: process.platform !== 'darwin' },
  (t) => {
    const home = isolate(t)
    const script = join(home, 'picker.js')
    const source = fs.readFileSync(join(base, 'clients/launcher/mac-choose.js'), 'utf8')
    fs.writeFileSync(
      script,
      source
        .replace(
          'const panel = $.NSOpenPanel.openPanel',
          `const panel = {runModal: JSON.parse(argv[2]), URL: {path: $('Selected')}}`,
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
          'Select',
          join(base, 'clients/launcher/Studio.icns'),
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
  rememberFolder(root, readFolders().version)
  rememberFolder(target, readFolders().version)
  const { folderMenu } = await import('../../clients/launcher/recent-folders.mjs')
  const instance = {
    root: target,
    terminal: true,
    url: 'http://127.0.0.1:5555',
    status: { port: 5555, readonly: true },
  }
  const card = async (instances) =>
    (await folderMenu(root, 5554, instances)).rows.find((r) => r.path === target)
  const old = await card([{ ...instance, instanceId: 'first' }])
  assert.notEqual(old.id, (await card([{ ...instance, instanceId: 'second' }])).id)
  assert.notEqual(old.id, (await card([])).id)
  for (const action of ['switch', 'browser'])
    await assert.rejects(
      manageFolders(
        { root, port: 5554, mode: 'browser' },
        { action, id: old.id, version: readFolders().version },
      ),
      /Folder list changed/,
    )
  assert.equal(readFolders().last, target)
})

test('Interrupted launch locks recover and failed starts release their lock', async t => {
  const home = isolate(t)
  const { withLaunchLock } = await import('../../packages/services/control.mjs')
  const root = join(home, 'locked')
  const module = new URL('../../packages/services/control.mjs', import.meta.url).href
  execFileSync(process.execPath, ['--input-type=module', '-e',
    'import {withLaunchLock} from ' + JSON.stringify(module) +
      ';await withLaunchLock(process.argv[1],()=>process.exit(0))', root])
  await assert.rejects(withLaunchLock(root, async () => { throw Error('failed launch') }), /failed launch/)
  assert.equal(await withLaunchLock(root, async () => 'registered'), 'registered')
})

test('Restore ignores unsafe targets, and signed products only share compatible peers', async t => {
  const home = isolate(t)
  const root = join(home, 'folder')
  fs.mkdirSync(root)
  const {lastFolder, resolveInstance} = await import('../../clients/launcher/recent-folders.mjs')
  rememberFolder(root,readFolders().version)
  assert.equal(lastFolder(),root)
  fs.symlinkSync(home,join(root,'.studio'))
  assert.equal(lastFolder(),root)
  fs.unlinkSync(join(root,'.studio'))
  const other = {root,product:true,environment:hash('other'),status:{readonly:false}}
  const terminal = {root,terminal:true,environment:hash(join(home,'.studio')),status:{readonly:false}}
  assert.equal(await resolveInstance(root,[other,terminal],'product'),undefined)
  assert.equal(await resolveInstance(root,[other],'product'),undefined)
  assert.equal(await resolveInstance(root,[terminal],undefined,true),undefined)
  assert.equal(await resolveInstance(root,[other]),undefined)
  const local = join(root, '.studio')
  fs.mkdirSync(local)
  fs.writeFileSync(join(local, 'keep'), 'fixture')
  assert.equal(await resolveInstance(root, [terminal]), undefined)
  fs.writeFileSync(join(local, 'extensions.lock.json'), '{"format":1,"entries":{}}')
  const project = { ...terminal, terminal:false,clientId:"launcher" }
  assert.equal(await resolveInstance(root, [terminal, project]), project)
  fs.renameSync(root,root+'-moved')
  fs.symlinkSync(root+'-moved',root)
  assert.equal(lastFolder(),undefined)
})
