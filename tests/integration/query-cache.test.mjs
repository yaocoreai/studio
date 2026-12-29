import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import test from 'node:test'
import { QueryCache } from '../../packages/sdk/query-cache.ts'
import { subscriptions } from '../../packages/services/subscriptions.mjs'
import { publicAPI } from '../../packages/services/public-api.mjs'

test('Queries share reads and invalidate only the requested prefix', async () => {
  const cache = new QueryCache()
  let reads = 0
  const read = async () => ++reads
  const key = ['project', 'one', 0]
  const first = cache.fetch(key, read)
  assert.equal(cache.fetch([...key], read), first)
  assert.equal(await first, 1)
  assert.equal(await cache.fetch(key, read), 1)
  await cache.fetch(['project', 'two'], read)
  cache.invalidate(['project', 'one'])
  assert.deepEqual(cache.peek(key), { data: 1, state: 'stale', error: undefined })
  assert.equal(cache.peek(['project', 'two']).state, 'fresh')
  assert.equal(await cache.fetch(key, read), 3)
  assert.equal(cache.diagnostics().joined, 1)
  assert.equal(cache.diagnostics().hits, 1)
  cache.invalidate([], true)
  assert.equal(cache.peek(key).data, undefined)
})

test('Last subscriber cancels, late completion cannot overwrite newer results and denied reads clear data', async () => {
  const cache = new QueryCache(),
    key = ['a']
  const a = cache.subscribe(key, () => {})
  const b = cache.subscribe(key, () => {})
  const slow = Promise.withResolvers()
  const pending = cache.fetch(key, () => slow.promise)
  await Promise.resolve()
  a()
  assert.equal(cache.diagnostics().running, 1)
  b()
  await cache.fetch(key, async () => 'new')
  slow.resolve('old')
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(cache.peek(key).data, 'new')
  cache.invalidate(key)
  await assert.rejects(
    cache.fetch(key, async () => {
      throw Error('PERMISSION_DENIED')
    }),
  )
  assert.equal(cache.peek(key).state, 'error')
  assert.equal(cache.peek(key).data, undefined)
  for (let i = 0; i < 100; i++) await cache.fetch([i], async () => i)
  assert.equal(await cache.fetch([0], async () => -1), 0)
  assert.equal(cache.diagnostics().entries, 101)
  cache.invalidate([], true)
  assert.equal(cache.diagnostics().entries, 0)
})

test(
  'A standalone provider can signal only its own declared event and input, without forwarding data',
  { timeout: 3000 },
  async () => {
    const hub = subscriptions()
    const provider = {
      id: 'demo',
      active: true,
      provides: [
        {
          id: 'changed',
          command: 'stamp',
          kind: 'event',
          runtime: 'host',
          permissions: ['read'],
          input: {
            type: 'object',
            properties: { project: { type: 'string' } },
            required: ['project'],
          },
        },
      ],
      permissions: ['read'],
    }
    const caller = { id: 'reader', active: true, consumes: ['demo.changed'], permissions: ['read'] }
    const { resolve } = publicAPI({
      snapshot: () => ({ plugins: [provider, caller] }),
      verify: () => {},
    })
    const topic = { kind: 'event', id: 'demo.changed', payload: { project: 'one' } }
    assert.throws(() => hub.publish(caller, topic, resolve), /PERMISSION_DENIED/)
    assert.throws(() => hub.publish(provider, { ...topic, payload: {} }, resolve), /INVALID_INPUT/)
    const res = new EventEmitter()
    res.writeHead = () => {}
    res.write = (line) => res.emit('data', JSON.parse(line))
    res.end = () => res.emit('close')
    let reads = 0,
      closed = false
    const first = once(res, 'data')
    hub.observe(
      [topic],
      res,
      async (t) => {
        resolve(caller, t)
        reads++
        return 'private'
      },
      () => () => {
        closed = true
      },
    )
    const [baseline] = await first
    assert.deepEqual(Object.keys(baseline), ['index', 'revision'])
    hub.publish(provider, { ...topic, payload: { project: 'two' } }, resolve)
    await new Promise((done) => setTimeout(done, 60))
    assert.equal(reads, 1)
    const next = once(res, 'data')
    hub.publish(provider, topic, resolve)
    hub.publish(provider, topic, resolve)
    assert.notEqual((await next)[0].revision, baseline.revision)
    assert.equal(reads, 2)
    caller.permissions = []
    const denied = once(res, 'data')
    hub.publish(provider, topic, resolve)
    assert.equal((await denied)[0].error, 'PERMISSION_DENIED')
    assert(closed)
    provider.active = false
    assert.throws(() => hub.publish(provider, topic, resolve), /PROVIDER_INACTIVE/)
  },
)

test('Invalidating a transport read reports cancellation without poisoning the next page', async () => {
  const cache = new QueryCache()
  const key = ['history', 1]
  const pending = cache.fetch(key, signal => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(Error('ABORTED')), { once: true })
  }))
  await Promise.resolve()
  cache.invalidate(['history'])
  const next = cache.fetch(key, async () => 'new')
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(await next, 'new')
  assert.equal(cache.peek(key).state, 'fresh')
})
