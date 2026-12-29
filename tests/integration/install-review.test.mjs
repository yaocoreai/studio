import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { installReview } from '../../packages/services/install-review.mjs'
import { validateViewGrants } from '../../packages/contracts/view-grants.mjs'

test('Only one distribution reviewer may claim installation prompts', () => {
  const views = new Set(['one', 'two'])
  assert.throws(() =>
    validateViewGrants({ one: ['install.approve'], two: ['install.approve'] }, views),
  )
  assert.throws(() => validateViewGrants({ unknown: ['install.approve'] }, views))
})

test('Build review and each verification factor are separate one-use prompts', async () => {
  const broker = installReview(),
    session = {},
    view = randomUUID()
  const result = broker.run(session, undefined, async ({ ask }) => {
    await ask({ stage: 'build' })
    const password = await ask({ stage: 'install', label: 'Password', repeat: 'Confirm' })
    assert.equal(password.value, password.repeat)
    assert.equal(await ask({ stage: 'install', label: 'Code' }), '123456')
    return 'approved'
  })
  const request = (action, ticket, fields = {}) =>
    broker.handle(session, { view, action, ticket, ...fields })
  await assert.rejects(
    broker.run(session, undefined, () => {}),
    /BUSY/,
  )
  assert.throws(() => broker.handle({}, { action: 'pending', view }), /UNAVAILABLE/)
  const { ticket } = request('pending')
  assert.throws(() => request('pending', ticket, { view: randomUUID() }), /BUSY/)
  assert.throws(() => request('confirm', ticket, { value: 'unexpected' }), /INVALID_INPUT/)
  const next = await request('confirm', ticket)
  assert.throws(() => request('confirm', ticket), /EXPIRED/)
  assert.throws(
    () => request('confirm', next.ticket, { value: 'test', repeat: 'other' }),
    /INVALID_INPUT/,
  )
  const code = await request('confirm', next.ticket, { value: 'fictional', repeat: 'fictional' })
  assert(!JSON.stringify(code).includes('fictional'))
  assert.equal(await request('confirm', code.ticket, { value: '123456' }), null)
  assert.equal(await result, 'approved')
  assert(!broker.pending)
  assert.throws(() => request('pending'), /UNAVAILABLE/)
})

for (const reason of ['denial', 'disconnect', 'replacement', 'shutdown', 'timeout']) {
  test('Release a pending review on ' + reason, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const broker = installReview(),
      session = {},
      view = randomUUID(),
      controller = new AbortController()
    const result = broker.run(session, controller.signal, ({ ask }) => ask({ stage: 'build' }))
    const { ticket } = broker.handle(session, { view, action: 'pending' })
    if (reason === 'denial') broker.handle(session, { view, ticket, action: 'cancel' })
    if (reason === 'disconnect') controller.abort()
    if (reason === 'replacement') broker.revoke(session)
    if (reason === 'shutdown') broker.cancel()
    if (reason === 'timeout') t.mock.timers.tick(120000)
    await assert.rejects(result, /CANCELLED|EXPIRED/)
    assert(!broker.pending)
    assert.throws(() => broker.handle(session, { view, ticket, action: 'confirm' }))
  })
}

test('Workbench package staging rejects modified bytes and linked archives', async (t) => {
  const { stageReviewArchive } = await import('../../packages/services/review-archive.mjs')
  const fs = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = fs.mkdtempSync(join(tmpdir(), 'studio-archive-check-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, 'sample.tgz')
  fs.writeFileSync(path, 'sample')
  const input = { packageName: 'example' }
  const first = await stageReviewArchive(path, dir, input)
  fs.unlinkSync(join(dir, first.filename))
  fs.writeFileSync(path, 'changed')
  await assert.rejects(
    stageReviewArchive(path, dir, { ...input, integrity: first.integrity }),
    /INVALID_PACKAGE/,
  )
  fs.linkSync(path, join(dir, 'alias'))
  await assert.rejects(stageReviewArchive(path, dir, input), /INVALID_PACKAGE/)
})
