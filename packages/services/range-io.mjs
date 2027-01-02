import fs from 'node:fs'
import { dirname, join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { check } from '../contracts/index.mjs'
import {
  formatResourceRange,
  rangeScanner,
  rangeReplacement,
  readTextRange,
  replaceTextRange,
} from '../contracts/uri.mjs'

const limit = 4 * 1024 * 1024
const flags = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
const stale = 'File modified elsewhere. Reopen it.'
const bom = Buffer.from([239, 187, 191])
const stamp = (s) => [s.dev, s.ino, s.size, s.ctimeNs, s.mtimeNs].join(':')
const version = (uri, hash) =>
  'range:' +
  createHash('sha256')
    .update(uri + '\0' + hash)
    .digest('hex')

function receipt(uri, range, text, hash) {
  const { startLine, startColumn } = range
  const lines = text.split(/\r\n?|\n/)
  const next =
    startColumn || !text
      ? {
          startLine,
          startColumn: startColumn ?? 1,
          endLine: startLine + lines.length - 1,
          endColumn: (lines.length === 1 ? (startColumn ?? 1) : 1) + lines.at(-1).length,
        }
      : { startLine, endLine: startLine + lines.length - 1 - Number(!lines.at(-1)) }
  const address = formatResourceRange(uri, next)
  return { uri: address, range: next, revision: version(address, hash) }
}

// Decode complete UTF-8 characters, carry a trailing CR, and retain only byte offsets.
// Hash the entire snapshot, even when the selected text is near the beginning.
async function inspect(chunks, range, guards) {
  const scan = range && rangeScanner(range)
  const digest = createHash('sha256')
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  let carry = '',
    units = 0,
    bytes = 0,
    start,
    end
  function feed(text, final) {
    for (const guard of guards) check(guard(text, final) === true, 'RANGE_FILTER_REJECTED')
    if (!scan || end !== undefined) return
    scan.feed(text, final)
    const position = (index) => bytes + Buffer.byteLength(text.slice(0, index - units))
    if (start === undefined && scan.start !== undefined) start = position(scan.start)
    if (scan.end !== undefined) end = position(scan.end)
    units += text.length
    bytes += Buffer.byteLength(text)
  }
  let first = true
  for await (const chunk of chunks) {
    check(!chunk.includes(0), 'Binary file')
    digest.update(chunk)
    let text = carry + decoder.decode(chunk, { stream: true })
    if (first && text.startsWith('\ufeff')) {
      bytes = bom.length
      text = text.slice(1)
    }
    carry = text.endsWith('\r') ? '\r' : ''
    feed(carry ? text.slice(0, -1) : text, false)
    if (text) first = false
  }
  feed(carry + decoder.decode(), true)
  const hash = digest.digest('hex')
  if (!scan) return { hash }
  const bounds = scan.finish()
  check(end - start <= limit, 'RANGE_TOO_LARGE')
  return { hash, bounds, start, end }
}

async function* blocks(source, from, to) {
  const buffer = Buffer.allocUnsafe(Math.min(65536, to - from))
  while (from < to) {
    const { bytesRead } = await source.read(buffer, 0, Math.min(buffer.length, to - from), from)
    check(bytesRead > 0, stale)
    yield buffer.subarray(0, bytesRead)
    from += bytesRead
  }
}

const disk=fs
export async function rangeIO({
  driver:fs=disk,
  path,
  uri,
  range,
  write,
  payload,
  validate,
  locate,
  readSnapshot,
  filter,
  save,
  hooks,
  readonly,
}) {
  const { p, managed, protectedPath } = locate(path, write)
  const stat = fs.lstatSync(p, { bigint: true })
  check(stat.isFile() && stat.nlink === 1n, 'Invalid file')
  const verify = () => {
    validate()
    check(
      locate(path, write).p === p && stamp(fs.lstatSync(p, { bigint: true })) === stamp(stat),
      stale,
    )
  }
  const expected = (hash) => check(payload.revision === version(uri, hash), stale)
  if (write) {
    validate()
    check(
      typeof payload.text === 'string' && Buffer.byteLength(payload.text) <= limit,
      'INVALID_TEXT',
    )
  }
  if (stat.size <= BigInt(limit)) {
    const { value: current, body } = readSnapshot(path, { range: true })
    verify()
    const prefix = body.subarray(0, 3).equals(bom)
    const hash = createHash('sha256').update(body).digest('hex')
    const editableText =
      !!current.editableText &&
      !current.protectedFields &&
      !current.readOnlyReason &&
      current.revision === hash &&
      body.subarray(prefix ? 3 : 0).equals(Buffer.from(current.text))
    const revision = version(uri, hash)
    const text = readTextRange(current.text, range)
    check(Buffer.byteLength(text) <= limit, 'RANGE_TOO_LARGE')
    if (!write) {
      verify()
      return { uri, range, text, revision, editableText }
    }
    expected(hash)
    check(current.editableText && !current.protectedFields, 'READ_ONLY')
    check(editableText, 'FILTER_CHANGED')
    const next = replaceTextRange(current.text, range, payload.text)
    check(Buffer.byteLength(next) + (prefix ? 3 : 0) <= limit, 'RANGE_FILTER_LIMIT')
    verify()
    const result = save(
      { path, text: next, revision: current.revision },
      {
        requireUnchangedText: true,
        preserveBom: prefix,
        verifyFilteredText: (value) => {
          const checked = filter(
            'file.afterRead',
            path,
            {
              text: value,
              editableText: true,
              revision: createHash('sha256').update(value).digest('hex'),
            },
            { range: true },
          )
          verify()
          return (
            checked.text === value &&
            checked.editableText &&
            !checked.protectedFields &&
            !checked.readOnlyReason
          )
        },
      },
    )
    return receipt(uri, range, payload.text, result.revision)
  }

  // Large files require a fresh, fail-closed stream validator for every matching hook.
  const active = (slot) => hooks.filter((h) => h.slot === slot && h.match(p))
  const readers = active('file.afterRead')
  const writers = active('file.beforeWrite')
  const guards = (list) =>
    list.map((h) => {
      check(typeof h.createRangeGuard === 'function', 'RANGE_FILTER_LIMIT')
      const guard = h.createRangeGuard(p)
      check(typeof guard === 'function', 'RANGE_FILTER_LIMIT')
      return guard
    })
  const same = (a, b) => a.length === b.length && a.every((h, i) => h === b[i])
  const source = await fs.promises.open(p, flags)
  try {
    check(stamp(await source.stat({ bigint: true })) === stamp(stat), stale)
    const size = Number(stat.size)
    const { hash, bounds, start, end } = await inspect(
      blocks(source, 0, size),
      range,
      guards(readers),
    )
    const revision = version(uri, hash)
    if (!write) {
      const result = Buffer.alloc(end - start)
      let count = 0
      while (count < result.length) {
        const { bytesRead } = await source.read(result, count, result.length - count, start + count)
        check(bytesRead > 0, stale)
        count += bytesRead
      }
      verify()
      check(same(readers, active('file.afterRead')), stale)
      return {
        uri,
        range,
        revision,
        text: result.toString(),
        editableText:
          !readonly && !managed && !protectedPath && writers.every((h) => h.createRangeGuard),
      }
    }
    expected(hash)
    const insert = rangeReplacement(bounds, payload.text)
    async function* edited() {
      yield* blocks(source, 0, start)
      if (insert) yield Buffer.from(insert)
      yield* blocks(source, end + Buffer.byteLength(bounds.separator), size)
    }
    // Validate the proposed stream before writing even a temporary copy.
    const next = await inspect(edited(), null, guards([...readers, ...writers]))
    verify()
    const tmp = join(dirname(p), '.studio-transfer-' + randomUUID())
    const output = await fs.promises.open(tmp, 'wx', 0o600)
    let committed = false
    try {
      const digest = createHash('sha256')
      for await (const block of edited()) {
        digest.update(block)
        await output.writeFile(block)
      }
      check(digest.digest('hex') === next.hash, stale)
      const written = await output.stat({ bigint: true })
      verify()
      check(
        same(readers, active('file.afterRead')) && same(writers, active('file.beforeWrite')),
        stale,
      )
      check(stamp(fs.lstatSync(tmp, { bigint: true })) === stamp(written), stale)
      fs.renameSync(tmp, p)
      committed = true
      return receipt(uri, range, payload.text, next.hash)
    } finally {
      try {
        await output.close()
      } finally {
        if (!committed) fs.rmSync(tmp, { force: true })
      }
    }
  } finally {
    await source.close()
  }
}
