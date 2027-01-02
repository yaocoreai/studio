import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createVerifier } from '../../../../plugins/authorization/server.mjs'
import { authenticateOS } from '../../../../plugins/authorization/system.mjs'

function context(t) {
  const old = process.env.HOME
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'auth-methods-'))
  process.env.HOME = home
  t.after(() => {
    process.env.HOME = old
    fs.rmSync(home, { recursive: true, force: true })
  })
  return join(home, '.studio/authorization/method.json')
}
const request = {
  challenge: 'one',
  digest: 'reviewed',
  action: 'host.change',
  prompt: () => assert.fail('No password requested'),
}
test('system first, no fallback after denial, pinned mode, password rotation and return to system', async (t) => {
  const path = context(t)
  let result = 'denied',
    available = true
  const auth = createVerifier(async (op) =>
    op === 'probe' ? (available ? 'available' : 'unavailable') : result,
  )
  assert.equal((await auth.capabilities()).method, 'system')
  assert(!fs.existsSync(path))
  await assert.rejects(auth.verify(request), /denied/)
  assert(!fs.existsSync(path))
  result = 'verified'
  assert.deepEqual(await auth.verify(request), { challenge: 'one', digest: 'reviewed' })
  available = false
  await assert.rejects(auth.verify(request), /unavailable/)
  available = true
  const secret = 'local secret 11928'
  const set = { ...request, method: 'password', prompt: async () => secret }
  result = 'denied'
  await assert.rejects(auth.verify(set))
  assert.equal((await auth.capabilities()).method, 'system')
  result = 'verified'
  const stale = await auth.capabilities()
  await auth.verify(set)
  assert(!fs.readFileSync(path, 'utf8').includes(secret))
  await assert.rejects(auth.verify({ ...request, capability: stale }))
  await assert.rejects(auth.verify({ ...request, prompt: async () => 'wrong' }))
  result = 'denied'
  const back = { ...request, method: 'system', prompt: async () => secret }
  await assert.rejects(auth.verify(back))
  assert.equal((await auth.capabilities()).method, 'password')
  result = 'verified'
  await auth.verify(back)
  assert.deepEqual(JSON.parse(fs.readFileSync(path)), { method: 'system' })
  assert(!fs.existsSync(join(process.env.HOME, '.studio/privacy')))
})
test('first setup requires confirmation and cannot initialize via recovery or a cancelled request', async (t) => {
  const path = context(t)
  const auth = createVerifier(async () => 'unavailable')
  const setup = { ...request, prompt: async () => 'local secret 11928' }
  await assert.rejects(auth.verify({ ...setup, recovery: true }))
  await assert.rejects(auth.verify({ ...setup, prompt: async () => 'short' }))
  await assert.rejects(auth.verify({ ...setup, prompt: async (label) => label }))
  await assert.rejects(auth.verify({ ...setup, signal: AbortSignal.abort() }))
  assert(!fs.existsSync(path))
  await auth.verify(setup)
  assert.equal((await auth.capabilities()).method, 'password')
  fs.writeFileSync(path, '{}')
  await assert.rejects(auth.capabilities(), /Damaged/)
})
test('system adapters keep OS input outside Studio and reject unexpected replies', async () => {
  const os = (platform, op, run) =>
    authenticateOS(
      op,
      'test',
      undefined,
      platform,
      run,
      () => '123 (studio worker) S ' + Array(18).fill('1').join(' ') + ' 654 0',
    )
  assert.equal(
    await os('win32', 'verify', async (file, args, opts) => {
      assert.match(file, /powershell.exe$/i)
      const source = Buffer.from(args.at(-1), 'base64').toString('utf16le')
      assert.match(source, /39E050C3/)
      assert.match(source, /Verified/)
      assert.equal(opts.env.STUDIO_REASON, 'test')
      return { stdout: 'denied\r\n' }
    }),
    'denied',
  )
  assert.equal(
    await os('darwin', 'verify', async (file, args) => {
      assert.equal(file, '/usr/bin/osascript')
      assert.equal(args.at(-1), 'test')
      return { stdout: 'verified\n' }
    }),
    'verified',
  )
  for (const policy of ['auth_self_keep', 'yes', 'auth_admin', 'auth_self']) {
    assert.equal(
      await os('linux', 'probe', async () => ({ stdout: 'implicit active: ' + policy })),
      policy === 'auth_self' ? 'available' : 'unavailable',
    )
  }
  await assert.rejects(
    os('linux', 'verify', async (file, args) => {
      assert.equal(file, '/usr/bin/pkcheck')
      assert.equal(args[3], process.pid + ',654,' + process.getuid())
      throw Error('cancelled')
    }),
    /cancelled/,
  )
  assert.equal(await os('unknown', 'probe', () => assert.fail()), 'unavailable')
})
