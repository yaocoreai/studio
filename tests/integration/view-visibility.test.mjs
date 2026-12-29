import test from 'node:test'
import assert from 'node:assert/strict'
import { fileListener } from '../../packages/sdk/file-events.ts'
import { whileVisible } from '../../packages/sdk/visibility.ts'

test('hidden frames suspend work, resume once and cannot restart after disposal', t => {
  let notify
  globalThis.window = new EventTarget()
  globalThis.document = new EventTarget()
  globalThis.IntersectionObserver = class {
    constructor(fn) { notify = isIntersecting => fn([{ isIntersecting }]) }
    observe() {}
    disconnect() {}
  }
  t.after(() => {
    delete globalThis.window
    delete globalThis.document
    delete globalThis.IntersectionObserver
  })
  const runs = []
  const stop = whileVisible(signal => runs.push(signal))
  notify(false)
  assert.equal(runs.length, 0)
  notify(true)
  notify(true)
  assert.equal(runs.length, 1)
  document.hidden = true
  document.dispatchEvent(new Event('visibilitychange'))
  assert(runs[0].aborted)
  notify(false)
  document.hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(runs.length, 1)
  notify(true)
  notify(false)
  assert(runs[1].aborted)
  notify(true)
  const shared = []
  const leave = whileVisible(signal => shared.push(signal))
  assert.equal(shared.length, 1)
  window.dispatchEvent(new Event('pagehide'))
  assert(shared[0].aborted)
  window.dispatchEvent(new Event('pageshow'))
  assert.equal(shared.length, 2)
  leave()
  stop()
  notify(true)
  assert(runs[2].aborted)
  assert(runs[3].aborted)
  assert.equal(runs.length, 4)
})

test('Retained tabs coalesce only their own paths and release queued events on disconnect', () => {
  const batches = []
  const receive = fileListener(batch => batches.push(batch), {
    paths: ['notes.md'],
    subtrees: ['work'],
  })
  const event = (path, type = 'change') => ({ path, type })
  receive([event('work-copy/other'), event('notes.md.bak'), event('work/a', 'create')], false)
  receive([event('work/a'), event('notes.md'), event('work/sub/b')], false)
  assert.deepEqual(batches, [])
  receive([], true)
  receive([], true)
  assert.deepEqual(batches, [[event('work/a'), event('notes.md'), event('work/sub/b')]])
  receive([event('notes.md')], false)
  receive([event('', 'reset')], false)
  receive([], true)
  assert.deepEqual(batches[1], [event('', 'reset')])
  receive([event('work/a')], false)
  receive.clear()
  receive([], true)
  receive([event('wrong'), event('work', 'delete')], true)
  assert.deepEqual(batches.slice(2), [[event('work', 'delete')]])
})
