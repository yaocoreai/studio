import { directoryArchive } from '../../packages/services/projects.mjs'
import { unzipSync } from 'fflate'
import test from 'node:test'
import assert from 'node:assert/strict'
import { orderProviders } from '../../packages/services/host-profile.mjs'
import { resourceRouter } from '../../packages/services/resource-router.mjs'
import { loadProvider } from '../../packages/services/providers.mjs'
import { filesystem } from '../../packages/services/files.mjs'

test('host dependencies resolve by ID and contract or stop before activation', () => {
  const a = { id: 'a', server: { needs: [{ contract: 'test.store', version: 1 }] } }
  const b = { id: 'b', provides: [{ implements: 'test.store', version: 1 }] }
  const v = { id: 'v', server: { verifier: true } }
  assert.deepEqual(orderProviders({ a, b, v }), [v, b, a])
  assert.throws(() => orderProviders({ a }), /Missing/)
  assert.throws(() => orderProviders({ a, b, c: { ...b, id: 'c' } }), /ambiguous/)
  assert.throws(() => orderProviders({ a, b: { ...b, server: { after: ['a'] } } }), /Circular/)
  assert.throws(
    () => loadProvider({ id: 'v', runtime: 'host', server: { verifier: true } }),
    /Unapproved/,
  )
})
test('storage can run without local disk and rejected middleware never reaches storage', async () => {
  const log = []
  const owner = {
    active: true,
    id: 'memory',
    scheme: 'file',
    storage: () => ({
      list: () => [],
      read: (path) => {
        log.push(path)
        return path
      },
      entry: (path) => ({ path }),
    }),
  }
  const modules = new Map([['memory', owner]])
  const middleware = ['first', 'second'].map((id) => ({
    operations: ['read'],
    async before(op, [name]) {
      if (name === 'deny') throw Error('denied')
      log.push(id)
    },
    async after(op, value) {
      log.push('/' + id)
      return value
    },
  }))
  const router = resourceRouter({ modules, middleware }, {})
  assert.equal(await router.service().read('demo'), 'demo')
  assert.deepEqual(log, ['first', 'second', 'demo', '/second', '/first'])
  await assert.rejects(router.service().read('deny'), /denied/)
  assert(!log.includes('deny'))
  assert.deepEqual(router.files.entry('internal'), { path: 'internal' })
  const read = router.files.read
  owner.active = false
  assert.throws(() => read('offline'), /FILESYSTEM_UNAVAILABLE/)
})
test('asynchronous file hooks cannot silently bypass protection', () => {
  class Guard {
    slot = 'file.afterRead'
    match() {
      return true
    }
    async apply() {
      throw Error('fail')
    }
  }
  for (const hook of [
    new Guard(),
    {
      slot: 'file.afterRead',
      async match() {
        return false
      },
      apply() {},
    },
  ]) {
    const port = filesystem({ root: process.cwd(), filters: [hook] })
    assert.throws(() => port.filter('file.afterRead', 'fixture.md', {}), /synchronous/)
  }
})

test('archive reads the selected storage driver and runs the global export guard', () => {
  const files = {
    driver: {
      lstatSync: (p) => ({
        isDirectory: () => p === 'virtual',
        isFile: () => p === 'virtual/entry.md',
        nlink: 1,
        size: 8,
      }),
      readFileSync: (p) => {
        assert.equal(p, 'virtual/entry.md')
        return Buffer.from('original')
      },
    },
    locate: (path) => ({ p: path }),
    list: () => [{ path: 'virtual/entry.md' }],
    filter(slot, path, value) {
      assert.equal(slot, 'file.beforeExport')
      assert.equal(path, 'virtual/entry.md')
      assert.equal(value.toString(), 'original')
      return Buffer.from('filtered')
    },
  }
  assert.equal(
    Buffer.from(unzipSync(directoryArchive(files, 'virtual'))['entry.md']).toString(),
    'filtered',
  )
  files.filter = () => {
    throw Error('denied')
  }
  assert.throws(() => directoryArchive(files, 'virtual'), /denied/)
})
