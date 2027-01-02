import fs from 'node:fs'
const disk = fs
import { homedir } from 'node:os'
import { join, resolve, isAbsolute, relative, sep, dirname, basename, extname } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { check } from '../contracts/index.mjs'
// Resolve OS aliases such as /var -> /private/var, never the .studio directory itself.
export const userStudioHome = (base = homedir()) => join(fs.realpathSync(base), '.studio')
export const streamRevision = (s) => [s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs].join('-')
export const hash = (x) => createHash('sha256').update(x).digest('hex')
export const exists = (p) => !!fs.lstatSync(p, { throwIfNoEntry: false })
// A folder named .studio alone does not opt a project into local configuration.
export function managedProjectEnvironment(home) {
  if (!exists(home)) return false
  check(
    fs.lstatSync(home).isDirectory(),
    'Folder .studio must be a directory, not a file or symbolic link',
  )
  const lock = join(home, 'extensions.lock.json')
  if (!exists(lock)) return false
  const stat = fs.lstatSync(lock)
  check(stat.isFile() && stat.nlink === 1, 'Linked configuration rejected')
  return true
}
export const mkdir = (p) => fs.mkdirSync(p, { recursive: true, mode: 0o700 })
export function json(p, fallback, fs = disk) {
  if (!fs.lstatSync(p, { throwIfNoEntry: false })) return fallback
  const stat = fs.lstatSync(p)
  check(
    stat.isFile() && stat.nlink === 1 && fs.realpathSync(p) === resolve(p),
    'Linked configuration rejected',
  )
  return JSON.parse(fs.readFileSync(p, 'utf8'))
}
export function atomic(p, data, fs = disk) {
  fs.mkdirSync(join(p, '..'), { recursive: true, mode: 0o700 })
  check(fs.realpathSync(join(p, '..')) === resolve(p, '..'), 'Linked path rejected')
  const tmp = p + '.studio-' + randomUUID()
  fs.writeFileSync(tmp, typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600,
  })
  fs.renameSync(tmp, p)
}
export const inside = (base, p) => {
  const rel = relative(base, p)
  return rel === '' || (!rel.startsWith('..' + sep) && rel !== '..' && !rel.startsWith(sep))
}
export const privateName =
  /^(?:\.studio|\.studio-distributions|\.studio-plugin-storage|\.studio-trust|\.protected|\.privacy|\.git|\.ssh|\.aws|\.env(?:\..*)?|id_rsa|id_ed25519|\.npmrc|\.gnupg)$|\.(?:secret|pem|key|studio-key|studio-ref)(?:[.-]|$)/i
export const gitName = (name) => name.toLowerCase() === '.git'
export const reservedName = (name) => privateName.test(name)

export class FilteredWriteError extends Error {
  constructor() {
    super('Filtering would change the content. Write canceled.')
  }
}
