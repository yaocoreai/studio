import { resolve, dirname, basename } from 'node:path'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { check, userStudioHome } from '@studio/sdk/server'
import { vault } from './vault.mjs'

export async function rotate(
  root,
  args,
  { prompt, readInput, checkOutput, createOutput, translate = (text) => text },
) {
  check(
    args.length === 4 && process.stdin.isTTY && process.stderr.isTTY,
    "In a local terminal run studio extension run privacy rotate NEW_VAULT OLD_RECOVERY_KEY NEW_DAILY_KEY NEW_RECOVERY_KEY",
  )
  const [destination, old, a, b] = args.map((p) => resolve(p))
  check(
    dirname(destination) === join(userStudioHome(), 'privacy') &&
      !['vault', 'stats'].includes(basename(destination)),
    "Use a separate directory under ~/.studio/privacy/",
  )
  check(a !== b)
  for (const p of [destination, a, b]) checkOutput(p)
  const factor = readInput(old, 8192)
  check(
    (await prompt("Stop the service and back up first. Only the vault will be migrated. Copy documents separately. Type ROTATE to confirm", {echo:true})) ===
      'ROTATE',
    "Canceled",
  )
  const password = await prompt("Current master password"),
    code = await prompt("Authentication code (press Enter if disabled)"),
    next = await prompt("New master password")
  check(
    next.length >= 12 && next === (await prompt("Repeat new master password")),
    "Passwords differ or contain fewer than 12 characters",
  )
  const generate = (kind, path) => {
    const key = {
      version: 2,
      kind,
      id: randomBytes(16).toString('base64url'),
      key: randomBytes(32).toString('base64url'),
    }
    return createOutput(path, key)
  }
  const result = vault({ root }).rotate({
    destination,
    password,
    code,
    next,
    factor,
    daily: generate('file', a),
    recovery: generate('recovery', b),
  })
  return { status: translate("Vault rotated and verified. Encrypted files"), files: result.files }
}
