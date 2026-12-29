import { randomUUID } from 'node:crypto'
import { check } from '../contracts/index.mjs'

// The shell sees only a change marker. Tickets, plans and answers stay on the
// distribution reviewer's origin. An answer is consumed by exactly one prompt.
export function installReview() {
  let active
  function cancel(reason = 'REVIEW_CANCELLED') {
    const job = active
    if (!job) return
    active = undefined
    clearTimeout(job.timer)
    job.signal?.removeEventListener('abort', job.abort)
    job.controller.abort()
    job.reject?.(Error(reason))
    job.next?.({ failed: true })
  }
  async function run(session, signal, operation) {
    check(!active, 'REVIEW_BUSY')
    check(session && !signal?.aborted, 'REVIEW_UNAVAILABLE')
    const job = { session, signal, controller: new AbortController() }
    active = job
    job.abort = () => {
      if (active === job) cancel()
    }
    signal?.addEventListener('abort', job.abort, { once: true })
    job.expires = Date.now() + 120000
    job.timer = setTimeout(() => cancel('REVIEW_EXPIRED'), 120000)
    const valid = () => check(job === active && Date.now() < job.expires, 'REVIEW_EXPIRED')
    function ask(fields) {
      valid()
      check(!job.prompt, 'REVIEW_BUSY')
      job.prompt = { ...fields, ticket: randomUUID(), expires: job.expires }
      job.next?.(job.prompt)
      job.next = undefined
      return new Promise((resolve, reject) => Object.assign(job, { resolve, reject }))
    }
    try {
      const result = await operation({ ask, valid, signal: job.controller.signal })
      valid()
      job.next?.(null)
      job.next = undefined
      return result
    } finally {
      if (active === job) cancel()
    }
  }
  function handle(session, input) {
    const job = active
    check(
      job &&
        job.session === session &&
        typeof input?.view === 'string' &&
        /^[a-f0-9-]{36}$/.test(input.view),
      'REVIEW_UNAVAILABLE',
    )
    const { view, ticket, action, value } = input
    check(!job.view || job.view === view, 'REVIEW_BUSY')
    check(Date.now() < job.expires, 'REVIEW_EXPIRED')
    if (action === 'pending') {
      if (job.prompt) job.view = view
      return job.prompt ?? null
    }
    check(
      job.view === view &&
        ((job.prompt?.ticket === ticket && job.prompt) ||
          (action === 'cancel' && job.previous && job.previous === ticket)),
      'REVIEW_EXPIRED',
    )
    if (action === 'cancel') {
      cancel()
      return true
    }
    check(
      action === 'confirm' &&
        (job.prompt.label
          ? typeof value === 'string' && value.length > 0 && value.length <= 4096
          : value === undefined),
      'INVALID_INPUT',
    )
    check(
      job.prompt.repeat
        ? typeof input.repeat === 'string' && value === input.repeat
        : input.repeat === undefined,
      'INVALID_INPUT',
    )
    job.previous = ticket
    const finish = job.resolve
    job.resolve = job.reject = job.prompt = undefined
    const next = new Promise((resolve) => {
      job.next = resolve
    })
    finish(input.repeat === undefined ? value : { value, repeat: input.repeat })
    return next
  }
  return {
    run,
    handle,
    cancel,
    get pending() {
      return !!active?.prompt
    },
    revoke(session) {
      if (active && session === active.session) cancel()
    },
  }
}
