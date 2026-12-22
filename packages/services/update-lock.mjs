import fs from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { check } from '../contracts/index.mjs'
import { exists, hash, json } from './files.mjs'

const busy = 'Environment update in progress'
const invalid = 'Missing update lock owner. Check the environment.'

function stopped(pid) {
  check(Number.isSafeInteger(pid) && pid > 0 && pid <= 2147483647, invalid)
  try {
    process.kill(pid, 0)
  } catch (error) {
    if (error.code === 'ESRCH') return
    throw error
  }
  throw Error(busy)
}

// A nonempty directory cannot replace another nonempty directory by rename.
// Publish the owner together with its lock, never an empty lock or a partial PID.
function publish(mutex, destination) {
  const temp = fs.mkdtempSync(join(dirname(mutex), '.studio-lock-'))
  const owner = { pid: process.pid, token: randomUUID() }
  try {
    fs.writeFileSync(join(temp, 'owner.json'), JSON.stringify(owner), { mode: 0o600 })
    fs.renameSync(temp, destination)
    return owner.token
  } catch (error) {
    fs.rmSync(temp, { recursive: true, force: true })
    if (['EEXIST', 'ENOTEMPTY', 'ENOENT'].includes(error.code)) throw Error(busy)
    throw error
  }
}

export function acquireWriter(mutex) {
  publish(mutex, mutex)
}

// Each generation has a single possible successor. Never remove an abandoned
// generation to claim it: another writer could otherwise win the gap.
function currentOwner(mutex) {
  let owner = json(join(mutex, 'owner.json'), null)
  const seen = new Set()
  for (;;) {
    check(owner && Number.isSafeInteger(owner.pid) && owner.pid > 0, invalid)
    const key = hash(JSON.stringify(owner))
    check(!seen.has(key), invalid)
    seen.add(key)
    const claim = join(mutex, 'claim-' + key)
    if (!exists(claim)) return { owner, claim }
    owner = json(join(claim, 'owner.json'))
  }
}

export function acquireRecovery(mutex) {
  const { owner, claim } = currentOwner(mutex)
  stopped(owner.pid)
  const token = publish(mutex, claim)
  check(currentOwner(mutex).owner.token === token, busy)
  for (const name of fs.readdirSync(mutex)) {
    const worker = /^worker-(\d+)$/.exec(name)
    if (worker) stopped(Number(worker[1]))
  }
}

// A coordinator killed while waiting for a child does not kill that child.
// Register before touching the staged tree or the project skill index.
export function registerWorker(mutex) {
  const parent = process.ppid
  const { pid, token } = currentOwner(mutex).owner
  check(pid === parent && token, invalid)
  const marker = join(mutex, 'worker-' + process.pid)
  fs.writeFileSync(marker, '', { flag: 'wx' })
  check(process.ppid === parent && currentOwner(mutex).owner.token === token, invalid)
  process.on('exit', () => {
    try {
      fs.unlinkSync(marker)
    } catch {
      /* PID check handles a stale marker. */
    }
  })
}

export function retireWriter(mutex) {
  // Remove the entire generation from contention before recursive cleanup.
  const retired = join(dirname(mutex), '.studio-retired-' + randomUUID())
  fs.renameSync(mutex, retired)
  fs.rmSync(retired, { recursive: true, force: true })
}
