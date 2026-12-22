import { spawnSync } from 'node:child_process'
import { check } from '../contracts/index.mjs'
export function keychain(id, slot, key, run = spawnSync) {
  check(
    [id, slot].every((x) => /^[a-zA-Z0-9_-]{22}$/.test(x)),
    "Invalid credentials",
  )
  const service = 'ai.yaocore.studio.v2',
    account = id + '.' + slot
  function command(args, input) {
    const result = run('/usr/bin/security', args, {
      input,
      encoding: 'utf8',
      timeout: 30000,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    check(result.status === 0, "Cannot access system keychain")
    return result.stdout.trim()
  }
  if (key !== undefined) {
    check(/^[a-zA-Z0-9_-]{43}$/.test(key), "Invalid credentials")
    command(['-i'], 'add-generic-password -s ' + service + ' -a ' + account + ' -w "' + key + '"\n')
  }
  const value = command(['find-generic-password', '-s', service, '-a', account, '-w'])
  check(!key || value === key, "Keychain verification failed")
  return { id: slot, kind: 'keychain', key: value }
}
