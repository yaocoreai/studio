import { randomUUID } from 'node:crypto'
import { check } from '../contracts/index.mjs'
import { hash } from './files.mjs'
import { loadProvider } from './providers.mjs'

export async function describeVerifier(meta, forVerification = false) {
  const module = await loadProvider(meta)
  check(
    typeof module.verify === 'function' && typeof module.capabilities === 'function',
    'Verifier unavailable',
  )
  const info = await module.capabilities({ forVerification })
  check(
    typeof info?.method === 'string' &&
      ['system', 'prompt', 'external'].includes(info.interaction) &&
      typeof info.available === 'boolean' &&
      Array.isArray(info.methods),
    'Invalid verifier capabilities',
  )
  const ids = new Set()
  const methods = info.methods.map(({ id, title, available }) => {
    check(
      typeof id === 'string' &&
        id &&
        typeof title === 'string' &&
        title &&
        typeof available === 'boolean',
      'Invalid verification method',
    )
    check(!ids.has(id) && id.length <= 80, 'Invalid verification method')
    ids.add(id)
    return { id, title, available }
  })
  return {
    module,
    info,
    public: { provider: meta.id, method: info.method, available: info.available, methods },
  }
}

export async function authenticate(
  meta,
  plan,
  { review, prompt, details, id, worker = false, method } = {},
) {
  const { module, info } = await describeVerifier(meta, method === undefined)
  check(info.available, 'Authentication unavailable')
  if (method !== undefined)
    check(
      info.methods.some((m) => m.id === method && m.available),
      'Unavailable verification method',
    )
  const challenge = randomUUID(),
    digest = hash(JSON.stringify(plan))
  const expires = Date.now() + 120000
  const valid = () => {
    review?.valid()
    check(Date.now() < expires && hash(JSON.stringify(plan)) === digest, 'Authorization expired')
  }
  const fields = {
    stage:
      plan.action.startsWith('server.') || plan.action === 'development.trust'
        ? 'trust'
        : method === undefined
          ? 'install'
          : 'authorization',
    id: id ?? meta.id,
    details,
    worker,
  }
  let repeated,
    approved = false
  const ask = async (label, options) => {
    valid()
    if (!review) return prompt(label, options)
    if (repeated && label === repeated.label) {
      const value = repeated.value
      repeated = undefined
      return value
    }
    const answer = await review.ask({ ...fields, label, repeat: options?.repeat })
    approved = true
    if (options?.repeat) {
      repeated = { label: options.repeat, value: answer.repeat }
      return answer.value
    }
    return answer
  }
  if (review && info.interaction !== 'prompt') {
    await review.ask(fields)
    approved = true
  }
  valid()
  const result = await module.verify({
    action: plan.action,
    scope: plan.scope ?? 'global',
    root: plan.root,
    details,
    permissions: plan.permissions ?? plan.members?.flatMap((m) => m.permissions ?? []) ?? [],
    challenge,
    digest,
    recovery: plan.action === 'restore',
    prompt: ask,
    method,
    capability: info,
    valid,
    signal: review?.signal,
  })
  valid()
  check(
    (!review || approved) && result?.challenge === challenge && result.digest === digest,
    'Install approval refused',
  )
  return digest
}
