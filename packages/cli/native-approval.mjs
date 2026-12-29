import { createInterface } from 'node:readline/promises'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import { join } from 'node:path'
import { check } from '../contracts/index.mjs'
import { hash } from '../services/files.mjs'

// Native execution is opt-in for each session. A signature alone is insufficient.
export async function nativeApproval(entries, source, root, readonly) {
  return approveNativeFiles(entries, meta => join(source, 'extensions', meta.id, meta.host), root, readonly)
}

export async function approveNativeFiles(entries, hostPath, root, readonly) {
  const grants = new Map()
  const hosts = entries.filter((e) => e.meta.runtime === 'native')
  if (!hosts.length) return grants
  check(!readonly, 'Native execution is unavailable in read-only sessions')
  check(process.platform !== 'win32', 'Managed process groups unavailable')
  check(process.stdin.isTTY && process.stderr.isTTY, 'Native execution requires a local terminal')
  for (const { meta } of hosts) {
    grants.set(meta.id, hash(fs.readFileSync(hostPath(meta))))
  }
  const challenge = randomBytes(4).toString('hex')
  const terminal = createInterface({ input: process.stdin, output: process.stderr, historySize: 0 })
  try {
    process.stderr.write(
      'Native code runs with your full OS account privileges, including file, network and process access.\n' +
        JSON.stringify({ root, hosts: [...grants] }) +
        '\n',
    )
    check(
      (await terminal.question('Type ' + challenge + ' to allow this session: ')) === challenge,
      'Native execution declined',
    )
  } finally {
    terminal.close()
  }
  return grants
}
