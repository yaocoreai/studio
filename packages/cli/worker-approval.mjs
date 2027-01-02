import { approvalTerminal } from '../services/install-trust.mjs'
import { authenticate } from '../services/verification.mjs'
import { randomBytes } from 'node:crypto'
import { digest } from '../services/extension-store.mjs'
import { check } from '../contracts/index.mjs'
export async function approveWorkers(entries, directory, root, readonly, verifier) {
  const grants = new Map()
  const workers = entries.filter((e) => e.meta.runtime === 'server')
  if (!workers.length) return grants
  check(!readonly, 'Worker execution is unavailable in read-only sessions')
  check(process.platform !== 'win32', 'Managed process groups unavailable')
  check(process.stdin.isTTY && process.stderr.isTTY, 'Worker execution requires a local terminal')
  for (const { meta } of workers) {
    grants.set(meta.id, digest(directory(meta)))
  }
  const challenge = randomBytes(4).toString('hex')
  check(verifier, 'Verifier unavailable')
  const { terminal, prompt } = approvalTerminal(process.stdin, process.stderr)
  try {
    process.stderr.write(
      'Worker code runs with your full OS account privileges, including file, network and process access.\n' +
        JSON.stringify({ root, workers: [...grants] }) +
        '\n',
    )
    check(
      (await prompt('Type ' + challenge + ' to allow this session', { echo: true })) === challenge,
      'Worker execution declined',
    )
    const plan = {
      action: 'server.session',
      scope: 'once',
      root,
      workers: [...grants],
      permissions: ['system.native.run'],
    }
    await authenticate(verifier, plan, { prompt, details: JSON.stringify(plan) })
  } finally {
    terminal.close()
  }
  return grants
}
