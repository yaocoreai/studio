import fs from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { check, idPattern } from '../contracts/index.mjs'
import { hash } from './files.mjs'
import { authenticate } from './verification.mjs'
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

// Verifiers come from the pre-authorized host profile or the distribution, never the candidate.
// An extension being staged never participates in this decision.
export async function authorizeInstall(catalog, plan, review) {
  const candidates = Object.values(catalog).filter((p) => p.server?.verifier === true)
  const file = new URL('../../dist/providers/verifier.json', import.meta.url)
  if (!candidates.length && fs.existsSync(file)) {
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
  const terminal = review ? undefined : approvalTerminal(process.stdin, process.stderr)
  try {
    if (!review && plan.members?.some((m) => m.runtime === 'server'))
      process.stderr.write(
        'Worker code can run programs and access files and network with your OS privileges.\n',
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
        source, repository, tag, asset, registry,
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
        source, repository, tag, asset,
        registry: registry && URL.canParse(registry) ? new URL(registry).origin : undefined,
      }),
    )
    const details = formatInstallPlan({ ...plan, members })
    if (!review) process.stderr.write(details + '\n')
    const digest=await authenticate(candidates[0],plan,{
      review,prompt:terminal?.prompt,details,id:review?.id,worker:members?.some(m=>m.runtime==='server')
    })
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
