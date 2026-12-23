import { atomic, streamRevision as revision } from './files.mjs'
import fs from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { createHash, randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { check } from '../contracts/index.mjs'

const flags = fs.constants
export function transport(files, singleFile) {
  // Only watch directories validated by the folder resolver. Cap descriptor
  // use and reconcile periodically for network volumes and dropped events.
  const watchers = new Map()
  let dirty = false
  function schedule() {
    if (!clients.size) return
    if (running) {
      dirty = true
      return
    }
    clearTimeout(timer)
    timer = setTimeout(scan, 90)
  }
  function observe(dir, p) {
    if (watchers.has(dir) || watchers.size >= 128) return
    try {
      const watcher = fs.watch(p, { persistent: false }, schedule)
      watchers.set(dir, watcher)
      watcher.on('error', () => {
        watcher.close()
        watchers.delete(dir)
        schedule()
      })
    } catch {}
  }
  function clear() {
    clearTimeout(timer)
    prior = null
    for (const w of watchers.values()) w.close()
    watchers.clear()
  }
  const clients = new Set()
  let timer,
    prior, priorRules,
    running = false
  async function scan() {
    if (running || !clients.size) return
    running = true
    dirty = false
    try {
      const rules = files.indexRulesKey()
      const next = new Map(),
        queue = [''],
        dirs = new Set()
      while (queue.length && clients.size) {
        const dir = queue.pop()
        let children, directory
        try {
          const { p } = files.locate(dir)
          directory = p
          dirs.add(dir)
          observe(dir, p)
          children = await fs.promises.readdir(p, { withFileTypes: true })
        } catch {
          continue
        }
        for (const child of children) {
          const name = child.name
          if (singleFile && (name !== singleFile || !child.isFile())) continue
          if (!clients.size) return
          if (name.startsWith('.studio-transfer-') || files.indexExcluded(name, child.isDirectory())) continue
          const path = join(singleFile ? directory : dir, name)
          try {
            if (files.applies('file.reference', path)) {
              const ref = files.reference(path)
              const st = await fs.promises.lstat(ref)
              if (st.isFile() && !files.indexExcluded(name, false)) next.set(path, revision(st))
              continue
            }
            const { p, managed } = files.locate(path, false, true)
            if (managed) continue
            const st = await fs.promises.lstat(p)
            if (files.indexExcluded(name, st.isDirectory())) continue
            if (st.isDirectory()) queue.push(path)
            else if (!st.isFile()) continue
            next.set(path, revision(st))
          } catch {}
        }
      }
      for (const [dir, w] of watchers)
        if (!dirs.has(dir)) {
          w.close()
          watchers.delete(dir)
        }
      // A rule change is not a deletion. Rebuild the baseline and invalidate subscribers.
      if (rules !== files.indexRulesKey()) {
        dirty = true
        return
      }
      if (rules !== priorRules) {
        priorRules = rules
        prior = null
        for (const client of clients) client.reset = true
      }
      const events = []
      if (prior) {
        for (const [path, key] of next)
          if (prior.get(path) !== key)
            events.push({ path, type: prior.has(path) ? 'change' : 'create' })
        for (const path of prior.keys()) if (!next.has(path)) events.push({ path, type: 'delete' })
      }
      prior = next
      for (const client of clients) {
        if (client.res.writableNeedDrain) {
          client.reset = true
          continue
        }
        if (client.reset || events.length) {
          client.res.write(
            JSON.stringify(
              client.reset || events.length > 2048 ? [{ path: '', type: 'reset' }] : events,
            ) + '\n',
          )
          client.reset = false
        }
      }
    } finally {
      running = false
      if (clients.size) timer = setTimeout(scan, dirty ? 90 : watchers.size >= 128 ? 1800 : 12000)
      else clear()
    }
  }
  return Object.assign(handle, { schedule })
  async function handle(path, req, res, reply, verifySite) {
    if (path === '/watch') {
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson',
        'Cache-Control': 'no-store',
      })
      res.flushHeaders()
      // An existing snapshot already covers subsequent changes. Do not make
      // late subscribers wait for another complete directory scan.
      const client = { res, reset: !prior }
      if (prior) res.write(JSON.stringify([{ path: '', type: 'reset' }]) + '\n')
      clients.add(client)
      res.on('close', () => {
        clients.delete(client)
        if (!clients.size) clear()
      })
      if (clients.size === 1) void scan()
      else schedule()
      return
    }
    const url = new URL(req.url, 'http://localhost')
    const file = url.searchParams.get('path')
    check(
      typeof file === 'string' &&
        file &&
        !file.split('/').some((n) => n.startsWith('.studio-transfer-')),
      "Invalid file path",
    )
    const write = path === '/upload'
    const guarded = !write && url.searchParams.get('guarded') === '1'
    const { p, guard } = files.locate(file, write, guarded, false)
    if (guarded) check(guard?.exportable === true, "This file does not support protected export")
    if (!write) {
      check(fs.lstatSync(p).isFile(), "Regular files only")
      const handle = await fs.promises.open(p, flags.O_RDONLY | flags.O_NOFOLLOW | flags.O_NONBLOCK)
      try {
        const st = await handle.stat()
        check(st.isFile() && st.nlink === 1, "Invalid file")
        if (guarded) {
          const opened = files.filter('file.guard', file, null, {
            stat: st,
            prefix(size) {
              check(Number.isSafeInteger(size) && size >= 0 && size <= 4096)
              const bytes = Buffer.alloc(size)
              return bytes.subarray(0, fs.readSync(handle.fd, bytes, 0, size, 0))
            },
          })
          check(opened?.exportable === true, "File changed")
        }
        const start = Number(url.searchParams.get('start') || 0)
        const end = Number(url.searchParams.get('end') ?? st.size)
        check(
          Number.isSafeInteger(start) &&
            Number.isSafeInteger(end) &&
            start >= 0 &&
            end >= start &&
            end <= st.size,
          "Invalid range",
        )
        verifySite()
        const transform = files.exportChunks(file)
        if (end === start) transform(Buffer.alloc(0))
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Cache-Control': 'no-store',
          'Content-Length': end - start,
          'X-Revision': revision(st),
          'X-Size': st.size,
        })
        if (end === start) return res.end()
        await pipeline(
          handle.createReadStream({ start, end: end - 1, autoClose: false }),
          async function* (source) {
            for await (const bytes of source) yield transform(bytes)
          },
          res,
        )
      } finally {
        await handle.close()
      }
      return
    }
    const expected = req.headers['x-revision']
    function verify() {
      verifySite()
      check(files.writeTarget(file) === p, "Path changed")
      const st = fs.lstatSync(p, { throwIfNoEntry: false })
      check(st ? st.isFile() && expected === revision(st) : !expected, "File changed")
    }
    verify()
    // Filter small structured uploads in memory. Never stage their cleartext on disk.
    const slot = expected ? 'file.beforeWrite' : 'file.beforeImport'
    if (files.applies(slot, file)) {
      let size = 0
      const chunks = []
      for await (const block of req) {
        size += block.length
        check(size <= 4194304, "Automatic processing is limited to 4 MB. Encrypt the entire file instead.")
        chunks.push(block)
      }
      check(req.complete, "Transfer interrupted")
      verify()
      const text = new TextDecoder('utf-8', {
        fatal: true,
        ignoreBOM: true,
      }).decode(Buffer.concat(chunks))
      const body = Buffer.from(files.filter(slot, file, text))
      check(body.length <= 4194304, "Processed text too large")
      verify()
      if (expected) atomic(p, body.toString())
      else fs.writeFileSync(p, body, { flag: 'wx', mode: 0o600 })
      return reply({
        revision: revision(fs.statSync(p)),
        sha256: createHash('sha256').update(body).digest('hex'),
      })
    }
    const temp = join(dirname(p), '.studio-transfer-' + randomUUID())
    const handle = await fs.promises.open(temp, 'wx', 0o600)
    try {
      const digest = createHash('sha256')
      const output = handle.createWriteStream()
      req.on('data', (chunk) => digest.update(chunk))
      await pipeline(req, output)
      check(req.complete, "Transfer interrupted")
      verify()
      if (expected) fs.renameSync(temp, p)
      else {
        fs.linkSync(temp, p)
        fs.unlinkSync(temp)
      }
      reply({
        revision: revision(fs.statSync(p)),
        sha256: digest.digest('hex'),
      })
    } finally {
      await handle.close()
      fs.rmSync(temp, { force: true })
    }
  }
}
