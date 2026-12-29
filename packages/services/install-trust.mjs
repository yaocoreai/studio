import fs from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { randomUUID } from 'node:crypto'
import { check, idPattern } from '../contracts/index.mjs'
import { hash } from './files.mjs'
import { loadProvider } from './providers.mjs'
import { formatInstallPlan } from './terminal-plan.mjs'

// Credentials are hidden by default. The verifier may opt in to ordinary
// terminal echo for a non-sensitive confirmation.
export function approvalTerminal(input, output) {
  let echo = false
  const terminal = createInterface({
    input,
    output: new Writable({
      write(c, e, done) {
        if (echo) output.write(c, e)
        done()
      },
    }),
    terminal: true,
    historySize: 0,
  })
  terminal.on('SIGINT', () => terminal.close())
  async function prompt(label, options = {}) {
    echo = options.echo === true
    const visible = echo
    const question = label + ': '
    if (!visible) output.write(question)
    try {
      return await terminal.question(visible ? question : '')
    } finally {
      echo = false
      if (!visible) output.write('\n')
    }
  }
  return { terminal, prompt }
}

// Only a verifier from the installed distribution may handle credentials.
// An extension being staged never participates in this decision.
export async function authorizeInstall(catalog, plan, review) {
  const candidates = Object.values(catalog).filter((p) => p.server?.verifier === true)
  const file = new URL('../../dist/providers/verifier.json', import.meta.url)
  if (fs.existsSync(file)) {
    const id = JSON.parse(fs.readFileSync(file, 'utf8'))
    check(typeof id === 'string' && idPattern.test(id), 'Invalid verifier')
    candidates.push({ id, server: { verifier: true } })
  }
  check(candidates.length === 1, 'Exactly one trusted verifier required')
  if (review) {
    review.valid()
    check(
      plan.action === 'install' &&
        plan.members?.length === 1 &&
        plan.members[0].id === review.id &&
        !!plan.members[0].localBuild === review.localBuild &&
        review.id !== candidates[0].id,
      'Invalid installation request',
    )
  } else
    check(process.stdin.isTTY && process.stderr.isTTY, 'Install approval requires a local terminal')
  const { verifyInstall } = await loadProvider(candidates[0])
  check(typeof verifyInstall === 'function', 'Verifier unavailable')
  const digest = hash(JSON.stringify(plan))
  const challenge = randomUUID()
  const terminal = review ? undefined : approvalTerminal(process.stdin, process.stderr)
  try {
    if (!review && plan.members?.some((m) => m.runtime === 'native'))
      process.stderr.write(
        'Native code can run programs and access files and network with your OS privileges.\n',
      )
    const members = plan.members?.map(
      ({
        type,
        id,
        version,
        hash,
        packageName,
        runtime,
        permissions,
        consumes,
        consumesSettings,
        registry,
      }) => ({
        type,
        id,
        version,
        hash,
        packageName,
        runtime,
        permissions,
        consumes,
        consumesSettings,
        registry: registry && URL.canParse(registry) ? new URL(registry).origin : undefined,
      }),
    )
    const details = formatInstallPlan({ ...plan, members })
    if (!review) process.stderr.write(details + '\n')
    let repeated,
      prompted = false
    const permit = await verifyInstall({
      digest,
      challenge,
      prompt: async (label, options) => {
        if (!review)
          return terminal.prompt(label + (options?.echo === true ? '' : ' (input hidden)'), options)
        if (repeated && repeated.label === label) {
          const answer = repeated.value
          repeated = undefined
          return answer
        }
        const answer = await review.ask({
          stage: 'install',
          id: review.id,
          details,
          label,
          repeat: options?.repeat,
          native: members.some((m) => m.runtime === 'native'),
        })
        prompted = true
        if (options?.repeat) {
          repeated = { label: options.repeat, value: answer.repeat }
          return answer.value
        }
        return answer
      },
      root: plan.root,
      recovery: plan.action === 'restore',
    })
    check(
      (!review || prompted) &&
        permit?.digest === digest &&
        permit.challenge === challenge &&
        hash(JSON.stringify(plan)) === digest,
      'Install approval refused',
    )
    const expires = Date.now() + 30000
    let consumed = false
    return () => {
      review?.valid()
      check(
        !consumed && Date.now() < expires && hash(JSON.stringify(plan)) === digest,
        'Install approval expired',
      )
      consumed = true
    }
  } finally {
    terminal?.terminal.close()
  }
}
