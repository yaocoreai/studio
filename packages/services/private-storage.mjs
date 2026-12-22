import fs from 'node:fs'
import { dirname, resolve } from 'node:path'
import { check } from '../contracts/index.mjs'
import { exists, inside, json, atomic } from './files.mjs'

// Private provider state is outside the ordinary workspace file API.
export function privateStorage(roots, directories = []) {
  const allowed = new Set(roots)
  function path(p, directory = false) {
    check(
      resolve(p) === p &&
        ((directory && directories.includes(p)) || [...allowed].some((root) => inside(root, p))),
      "Invalid storage scope",
    )
    let parent = dirname(p)
    while (!exists(parent)) parent = dirname(parent)
    check(fs.realpathSync(parent) === parent, "Linked folder rejected")
    const stat = fs.lstatSync(p, { throwIfNoEntry: false })
    check(!stat || stat.isDirectory() || (stat.isFile() && stat.nlink === 1), "Linked file rejected")
    return p
  }
  return {
    exists: (p) => exists(path(p, true)),
    json: (p) => json(path(p)),
    atomic: (p, data) => atomic(path(p), data),
    stat: (p) => fs.lstatSync(path(p, true)),
    canonical: (p) => fs.realpathSync(path(p, true)),
    list: (p) => fs.readdirSync(path(p)),
    mkdir: (p) => fs.mkdirSync(path(p, true), { mode: 0o700 }),
    create: (p, bytes) => fs.writeFileSync(path(p), bytes, { flag: 'wx', mode: 0o600 }),
    read: (p) => fs.readFileSync(path(p)),
    append: (p, bytes) => fs.appendFileSync(path(p), bytes),
    remove: (p) => fs.unlinkSync(path(p)),
    rmdir: (p) => fs.rmdirSync(path(p)),
    commit(p, target) {
      fs.linkSync(path(p), path(target))
      fs.unlinkSync(p)
    },
    reader(p) {
      const fd = fs.openSync(path(p), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
      return {
        read: (buf, offset) => fs.readSync(fd, buf, 0, buf.length, offset),
        close: () => fs.closeSync(fd),
      }
    },
  }
}
