import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'

function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    if (error.code !== 'ESRCH') throw error
    return false
  }
}
async function until(check, message, timeout = 10000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    if (check()) return
    await delay(80)
  }
  assert.fail(message)
}

async function fixture(t, mode = 'normal') {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-lifecycle-'))
  const write = (file, data) => fs.writeFileSync(join(root, file), data)
  const read = (file) => fs.readFileSync(join(root, file), 'utf8')
  const has = (file) => fs.existsSync(join(root, file))
  for (const name of ['tools', 'packages/services', 'packages/cli', 'packages/server'])
    fs.mkdirSync(join(root, name), { recursive: true })
  for (const file of ['dev.mjs', 'dev-server.mjs', 'build-plan.mjs'])
    fs.copyFileSync(resolve('tools', file), join(root, 'tools', file))
  write(
    'trace.mjs',
    `
    import fs from 'node:fs'
    const read = fs.readdirSync
    fs.readdirSync = function (path, ...args) {
      if (path === 'packages') fs.appendFileSync('scans', 'scan\\n')
      if (path === 'packages/server' && process.env.MODE === 'dirty')
        queueMicrotask(() => fs.writeFileSync('watch-ready', 'yes'))
      return read.call(this, path, ...args)
    }
    if (process.env.MODE === 'fallback') fs.watch = () => { throw Error('Unavailable') }
  `,
  )
  write(
    'package.json',
    JSON.stringify({ scripts: { dev: 'node --import ./trace.mjs tools/dev.mjs' } }),
  )
  write('packages/services/language.mjs', 'export const cliText = text => text')
  write(
    'tools/build.mjs',
    `
    import fs from 'node:fs'
    fs.appendFileSync('builds', process.pid + '\\n')
    fs.writeFileSync('owner', String(process.ppid))
    if (process.argv.includes('--restart-server')) {
      process.once('message', message => {
        if (message !== 'publish') process.exitCode = 1
        else fs.writeFileSync('published', 'yes')
      })
      process.send({ready:true, restart:true})
    }
    if (process.env.MODE === 'stalled') {
      process.on('SIGTERM', () => {})
      setInterval(() => {}, 1000)
    }
  `,
  )
  write(
    'packages/cli/main.mjs',
    `
    import fs from 'node:fs'
    import http from 'node:http'
    import { once } from 'node:events'
    export function withDevelopmentStart(start) { return start() }
    export async function reuseDevelopment(args) {
      fs.writeFileSync('reuse-args', JSON.stringify(args))
      return false
    }
    export async function main(args) {
      fs.writeFileSync('launch-args', JSON.stringify(args))
      if (process.env.MODE === 'prompt') {
        fs.writeFileSync('prompt', String(process.pid))
        await new Promise(() => setInterval(() => {}, 1000))
      }
      const server = http.createServer((req, res) => res.end('ready'))
      server.listen(Number(args[args.indexOf('--port') + 1]) || 0, '127.0.0.1')
      await once(server, 'listening')
      const port = server.address().port
      if (process.env.MODE === 'dirty') process.send({tab:'fixture', dirty:true})
      fs.writeFileSync('endpoint', JSON.stringify({pid:process.pid, port}))
      server.on('close', () => fs.appendFileSync('closed', process.pid + '\\n'))
      process.on('SIGTERM', () => server.close(() => process.exit()))
      return { server, url: 'http://127.0.0.1:' + port }
    }
  `,
  )
  const desktop = mode.startsWith('desktop')
  if (desktop) {
    fs.mkdirSync(join(root, 'clients/launcher'), { recursive: true })
    fs.mkdirSync(join(root, 'packages/sdk'))
    write('packages/sdk/client.mjs', `
      export const discover = (_, __, port) => ({
        port, dev: true, terminal: process.env.MODE !== 'desktop-denied', clientId: 'launcher'
      })
    `)
    write('clients/launcher/mac-app.mjs', `
      import fs from 'node:fs'
      import { spawn } from 'node:child_process'
      export const createClient = () => ({ id: 'launcher' })
      export function openSession(session, mode, track) {
        const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'])
        track(child)
        fs.writeFileSync('window', JSON.stringify({ mode, port: session.port, pid: child.pid }))
        return { mode }
      }
    `)
  }
  const flags = desktop ? ['--', '--desktop'] : mode === 'browser' ? ['--', '--open'] : []
  const npm = spawn('npm', ['run', 'dev', ...flags], {
    cwd: root,
    detached: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      HOME: root,
      TMPDIR: root,
      MODE: mode,
      npm_config_update_notifier: 'false',
    },
  })
  t.after(async () => {
    // Never signal a retired group. Its numeric ID can already be reused.
    if(npm.exitCode===null && npm.signalCode===null)
      await Promise.race([once(npm,'exit'),delay(300)])
    try {
      if(npm.exitCode===null && npm.signalCode===null) process.kill(-npm.pid, 'SIGKILL')
    } catch (error) {
      if (error.code !== 'ESRCH') throw error
    }
    fs.rmSync(root, { recursive: true, force: true })
  })
  await until(
    () => has(mode === 'stalled' ? 'owner' : mode === 'prompt' ? 'prompt' : 'endpoint'),
    'Development session did not start',
    30000,
  )
  return {
    npm,
    owner: Number(read('owner')),
    read,
    write,
    has,
    endpoint: () => JSON.parse(read('endpoint')),
  }
}

const posix = { skip: process.platform === 'win32' }
test('Browser development requests an open only on the first launch', posix, async (t) => {
  const { endpoint, read, write, has } = await fixture(t, 'browser')
  const first = endpoint()
  for (const file of ['reuse-args', 'launch-args']) {
    const args = JSON.parse(read(file))
    assert(args.includes('--open'))
    assert(!args.includes('--no-open'))
  }
  await until(() => has('scans'), 'Missing development watcher')
  write('packages/server/change.mjs', 'export default 1')
  await until(() => endpoint().pid !== first.pid, 'Expected server restart')
  assert(!JSON.parse(read('launch-args')).includes('--open'))
})

test('Desktop development replaces its own window on restart and stops on close', posix, async (t) => {
  const { owner, endpoint, read, write, has } = await fixture(t, 'desktop')
  const window = () => JSON.parse(read('window'))
  await until(() => has('window'), 'Missing development window')
  const first = window()
  assert.equal(first.mode, 'window')
  assert.equal(Number(first.port), endpoint().port)
  assert(!JSON.parse(read('launch-args')).includes('--desktop'))
  await until(() => has('scans'), 'Missing development watcher')
  write('packages/server/change.mjs', 'export default 1')
  await until(() => window().pid !== first.pid && !alive(first.pid), 'Stale development window')
  const second = window()
  assert.equal(second.port, first.port)
  const server = endpoint().pid
  process.kill(second.pid, 'SIGTERM')
  await until(() => !alive(owner) && !alive(server), 'Closing the window left a server')
})

test('Desktop development refuses an unrelated session', posix, async (t) => {
  const { owner, endpoint, has } = await fixture(t, 'desktop-denied')
  await until(() => !alive(owner) && !alive(endpoint().pid), 'Rejected launch did not stop')
  assert(!has('window'))
})

test('Losing npm retires the launcher and its listening server', posix, async (t) => {
  const { npm, owner, endpoint, read } = await fixture(t)
  for (const file of ['reuse-args', 'launch-args'])
    assert.ok(JSON.parse(read(file)).includes('--no-open'))
  const { pid, port } = endpoint()
  const url = 'http://127.0.0.1:' + port
  assert.equal(await (await fetch(url)).text(), 'ready')
  const exited = once(npm, 'exit')
  npm.kill('SIGKILL')
  await exited
  await until(() => !alive(owner) && !alive(pid), 'Orphaned development session', 6000)
  await assert.rejects(fetch(url))
})

test('A blocked build cannot keep a terminated launcher alive', posix, async (t) => {
  const { owner, read } = await fixture(t, 'stalled')
  const builder = Number(read('builds'))
  process.kill(owner, 'SIGTERM')
  await until(() => !alive(owner) && !alive(builder), 'Build survived shutdown', 6000)
})

for (const mode of ['normal', 'prompt']) {
  test('IPC disconnect stops the development server during ' + mode, posix, async (t) => {
    const { owner, read, endpoint } = await fixture(t, mode)
    const pid = mode === 'prompt' ? Number(read('prompt')) : endpoint().pid
    process.kill(owner, 'SIGKILL')
    await until(() => !alive(pid), 'Server survived launcher disconnect', 5000)
  })
}

for (const mode of ['normal', 'fallback']) {
  test('Development input notifications and restart in ' + mode + ' mode', posix, async (t) => {
    const { owner, endpoint, read, write } = await fixture(t, mode)
    const first = endpoint()
    await delay(2200)
    if (mode === 'normal') assert.equal(read('scans'), 'scan\n')
    assert.equal(read('builds').trim().split('\n').length, 1)
    write('packages/server/test.mjs', 'export const n = 1')
    await until(() => endpoint().pid !== first.pid, 'Server did not restart')
    const second = endpoint()
    assert.equal(second.port, first.port)
    assert(!alive(first.pid))
    assert.equal(read('closed').trim(), String(first.pid))
    write('packages/server/test.mjs', 'export const n = 2')
    await until(() => endpoint().pid !== second.pid, 'Second edit was lost')
    const third = endpoint()
    assert.equal(third.port, first.port)
    process.kill(owner, 'SIGHUP')
    await until(() => !alive(owner) && !alive(third.pid), 'Hangup left an orphan')
  })
}

test('Interrupting a deferred build retires both children without publishing', posix, async (t) => {
  const { owner, endpoint, read, write, has } = await fixture(t, 'dirty')
  const { pid } = endpoint()
  // The child can publish its endpoint before the launcher takes its first input snapshot.
  await until(() => has('watch-ready'), 'Launcher did not complete its first input scan')
  write('packages/server/change.mjs', 'export default 1')
  await until(() => read('builds').trim().split('\n').length === 2, 'Rebuild did not start')
  const builder = Number(read('builds').trim().split('\n')[1])
  await delay(450)
  assert(alive(builder))
  process.kill(owner, 'SIGINT')
  await until(() => !alive(owner) && !alive(pid) && !alive(builder), 'Interrupted build survived')
  assert(!has('published'))
})
