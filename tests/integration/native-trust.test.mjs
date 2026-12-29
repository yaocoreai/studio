import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { nativeTrust } from '../../packages/services/native-trust.mjs'
import { validateViewGrants } from '../../packages/contracts/view-grants.mjs'

function fixture(t) {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'native-review-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const plugin = { source: 'Fixture', version: '1', code: 'one', permissions: ['system.native.run'] }
  const stopped = []
  const create = (available = true) => {
    const trust = nativeTrust({
      home: join(root, '.studio'), available, stop: id => stopped.push(id), resolve: () => plugin,
    })
    t.after(() => trust.close())
    return trust
  }
  return { create, stopped, plugin, folder: join(root, '.studio-trust') }
}
const pending = trust => trust.manage({ action: 'pending' }, 'reviewer')
const decide = (trust, review, action = 'approve') => trust.manage({ ...review, action }, 'reviewer')

test('Native trust survives restart, binds reviewed identity and code, and revokes across sessions', async t => {
  const { create, plugin, stopped, folder } = fixture(t)
  const a = create()
  const result = a.request('sample')
  const review = pending(a)
  assert(!fs.existsSync(folder))
  assert.throws(() => a.manage({ ...review, action: 'approve' }, 'sample'))
  assert.throws(() => decide(a, { ...review, ticket: 'stale' }))
  plugin.code = 'two'
  assert.throws(() => decide(a, review))
  plugin.code = 'one'
  decide(a, review)
  assert(await result)
  assert.throws(() => decide(a, review))
  const b = create()
  assert(b.trusted('sample', 'one'))
  assert(!b.trusted('other', 'one'))
  assert(!b.trusted('sample', 'two'))
  plugin.version = '2'
  assert(!b.trusted('sample', 'one'))
  plugin.version = '1'
  plugin.source = 'Replacement'
  assert(!b.trusted('sample', 'one'))
  assert.throws(() => decide(b, review, 'restore'))
  plugin.source = 'Fixture'
  decide(b, review, 'revoke')
  assert.deepEqual(stopped, ['sample'])
  assert(!a.trusted('sample', 'one'))
  assert.throws(() => a.request('sample'))
  decide(a, review, 'restore')
  assert(b.trusted('sample', 'one'))
  const file = join(folder, fs.readdirSync(folder)[0])
  fs.writeFileSync(file, 'modified')
  assert(!b.trusted('sample', 'one'))
  fs.renameSync(file, file + '.old')
  fs.symlinkSync(file + '.old', file)
  assert.throws(() => decide(a, review, 'restore'))
})

test('Cancellation, disconnection, shutdown and unavailable sessions leave no trust', async t => {
  const { create, folder } = fixture(t)
  const a = create()
  assert.throws(() => create(false).request('sample'))
  const controller = new AbortController()
  const first = a.request('sample', controller.signal)
  controller.abort()
  assert.equal(await first, false)
  const retry = a.request('sample')
  decide(a, pending(a), 'decline')
  assert.equal(await retry, false)
  const last = a.request('sample')
  a.close()
  assert.equal(await last, false)
  assert.equal(pending(a), null)
  assert(!fs.existsSync(folder))
  assert.throws(() => validateViewGrants({ one: ['native.approve'], two: ['native.approve'] }, new Set(['one','two'])))
})

test('Installation approval is reused and can be revoked without modifying the installation', t => {
  const { create, plugin } = fixture(t)
  plugin.installed = true
  const a = create()
  const review = a.manage({ action: 'inspect', id: 'sample' }, 'reviewer')
  assert(review.trusted)
  decide(a, review, 'revoke')
  assert(!create().trusted('sample', 'one'))
  assert(plugin.installed)
})

test('native review changes invalidate the reviewer only when the queue changes', async t => {
  const trust = fixture(t).create()
  assert.equal(trust.revision, 0)
  const pending = trust.request('sample')
  assert.equal(trust.request('sample'), pending)
  assert.equal(trust.revision, 1)
  trust.cancel('sample')
  assert.equal(await pending, false)
  assert.equal(trust.revision, 2)
})
