import fs from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { randomUUID } from 'node:crypto'
import { check, idPattern } from '../contracts/index.mjs'
import { hash } from './files.mjs'
import { loadProvider } from './providers.mjs'

// Only a verifier from the installed distribution may handle credentials.
// An extension being staged never participates in this decision.
export async function authorizeInstall(catalog, plan) {
  const candidates = Object.values(catalog).filter((p) => p.server?.verifier === true)
  const file = new URL('../../dist/providers/verifier.json', import.meta.url)
  if (fs.existsSync(file)) {
    const id = JSON.parse(fs.readFileSync(file, 'utf8'))
    check(typeof id === 'string' && idPattern.test(id), 'Invalid verifier')
    candidates.push({ id, server: { verifier: true } })
  }
  check(candidates.length === 1, 'Exactly one trusted verifier required')
  check(process.stdin.isTTY && process.stderr.isTTY, 'Install approval requires a local terminal')
  const { verifyInstall } = await loadProvider(candidates[0])
  check(typeof verifyInstall === 'function', 'Verifier unavailable')
  const digest = hash(JSON.stringify(plan))
  const challenge = randomUUID()
  const terminal = createInterface({
    input: process.stdin,
    output: new Writable({
      write(c, e, done) {
        done()
      },
    }),
    terminal: true,
    historySize: 0,
  })
  terminal.on('SIGINT', () => terminal.close())
  async function prompt(label) {
    process.stderr.write(label + ' ')
    const answer = await terminal.question('')
    process.stderr.write('\n')
    return answer
  }
  try {
    if (plan.members?.some((m) => m.runtime === 'native'))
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
    process.stderr.write(JSON.stringify({ ...plan, members }, null, 2) + '\n')
    const permit = await verifyInstall({
      digest,
      challenge,
      prompt,
      root: plan.root,
      recovery: plan.action === 'restore',
    })
    check(
      permit?.digest === digest &&
        permit.challenge === challenge &&
        hash(JSON.stringify(plan)) === digest,
      'Install approval refused',
    )
    const expires = Date.now() + 30000
    let consumed = false
    return () => {
      check(
        !consumed && Date.now() < expires && hash(JSON.stringify(plan)) === digest,
        'Install approval expired',
      )
      consumed = true
    }
  } finally {
    terminal.close()
  }
}
