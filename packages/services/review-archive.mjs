import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { check } from '../contracts/index.mjs'

// Finder-launched hosts need no npm executable or registry access. Freeze the
// exact bytes under a private staging directory before inspecting the archive.
export async function stageReviewArchive(source, tmp, review) {
  check(typeof review?.packageName === 'string' && review.packageName.length > 0, 'INVALID_PACKAGE')
  return stageLocalArchive(source, tmp, review)
}

export async function stageLocalArchive(source, tmp, review = {}) {
  const filename = 'review.tgz'
  const digest = createHash('sha512')
  const github = review.release && createHash('sha256')
  const max = 68 * 1024 * 1024
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants
  const handle = await fs.promises.open(source, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
  try {
    const stat = await handle.stat()
    check(stat.isFile() && stat.nlink === 1 && stat.size <= max, 'INVALID_PACKAGE')
    let size = 0
    await pipeline(
      handle.createReadStream({ autoClose: false }),
      async function* (input) {
        for await (const bytes of input) {
          size += bytes.length
          check(size <= max, 'INVALID_PACKAGE')
          github?.update(bytes)
          digest.update(bytes)
          yield bytes
        }
      },
      fs.createWriteStream(join(tmp, filename), { flags: 'wx', mode: 0o600 }),
      { signal: review.signal },
    )
    check(size === stat.size, 'INVALID_PACKAGE')
    const integrity = 'sha512-' + digest.digest('base64')
    if (github) check('sha256:' + github.digest('hex') === review.release.digest, 'GitHub release SHA-256 mismatch')
    if (review.integrity) check(review.integrity === integrity, 'INVALID_PACKAGE')
    return { filename, integrity, name: review.packageName }
  } finally {
    await handle.close()
  }
}
