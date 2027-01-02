import { createHmac, randomUUID } from 'node:crypto'
import { zipSync, strToU8 } from 'fflate'
import { join } from 'node:path'
import { check, hash, privateStorage, userStudioHome } from '@studio/sdk/server'

const limit = 64 * 1024 * 1024
export function endpoint(raw) {
  if (raw === '') return ''
  check(typeof raw === 'string' && !/[?#@\\]/.test(raw))
  const url = new URL(raw.includes('://') ? raw : 'http://' + raw)
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1'
  check(
    ['http:', 'https:'].includes(url.protocol) && url.hostname && !url.username && !url.password,
  )
  const base = url.pathname.replace(/\/+$/, '').replace(/\/converter(?:\/from-file)?$/, '')
  url.pathname = base + '/converter/from-file'
  return url.href
}

async function receive(url, options, max) {
  const response = await fetch(url, { ...options, redirect: 'error' })
  if (!response.ok || Number(response.headers.get('content-length')) > max) {
    await response.body?.cancel()
    throw Error('ONLYOFFICE')
  }
  const chunks = []
  let length = 0
  for await (const part of response.body) {
    length += part.length
    check(length <= max)
    chunks.push(part)
  }
  return Buffer.concat(chunks)
}

function sign(payload, secret) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const data = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode(payload)
  return data + '.' + createHmac('sha256', secret).update(data).digest('base64url')
}

async function convert(target, filetype, bytes, signal, secret) {
  const params = { async: false, filetype, outputtype: 'pdf', key: randomUUID() }
  const body = new FormData()
  // Docs 10 requires the signed conversion parameters before the file part.
  if (secret) body.append('token', sign({ ...params, operation: 'converter' }, secret))
  else body.append('params', JSON.stringify(params))
  body.append('file', new Blob([bytes]), 'document.' + filetype)
  const output = await receive(target, { method: 'POST', body, signal }, limit)
  check(output.subarray(0, 5).toString() === '%PDF-')
  return output
}

// A standalone one-page DOCX. Tests never read a explorer file.
function sample() {
  return zipSync({
    '[Content_Types].xml': strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    '_rels/.rels': strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ),
    'word/document.xml': strToU8(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Studio conversion test</w:t></w:r></w:p></w:body></w:document>',
    ),
  })
}

function summary({ endpoint, encrypted }) {
  return { endpoint, ...(encrypted && { keyRevision: hash(encrypted) }) }
}

function documentBytes(files, args) {
  const type = /\.(docx|pptx|xlsx)$/i.exec(args.path)?.[1].toLowerCase()
  check(type && !files.locate(args.path).protectedPath)
  const { bytes, revision } = files.snapshot(args.path, limit)
  check(revision === args.revision && bytes.readUInt32LE() === 0x04034b50)
  const filtered = files.filter('file.beforeExport', args.path, bytes)
  check(Buffer.isBuffer(filtered) && hash(filtered) === revision)
  return { type, bytes: filtered }
}

export function activate({ keyBase, readonly, dryRun, preview }) {
  const path = join(userStudioHome(keyBase), 'office-preview.json')
  const storage = privateStorage([path])
  function current() {
    const saved = storage.json(path)
    const encrypted = saved?.encrypted
    check(encrypted === undefined || (typeof encrypted === 'string' && encrypted.length > 0))
    return { endpoint: endpoint(saved?.endpoint ?? ''), encrypted, provider: saved?.provider }
  }
  const jobs = new Map()
  function dispose() {
    for (const job of jobs.values()) job.abort()
    jobs.clear()
  }
  return {
    filters: [],
    requestLimit: 32768,
    uploadLimit: 0,
    dispose,
    async handle(files, body, upload, call) {
      const args = JSON.parse(body)
      if (args.action === 'settings') return summary(current())
      if (args.action === 'cancel') {
        jobs.get(args.job)?.abort()
        return {}
      }
      check(!dryRun && !preview && !readonly)
      const saved = current()
      const unchanged = () => {
        const state = current()
        check(state.endpoint === args.previous && summary(state).keyRevision === args.keyRevision)
      }
      unchanged()
      const testing = args.action === 'test'
      const saving = args.action === 'save'
      const target = testing || saving ? endpoint(args.endpoint) : saved.endpoint
      const input = args.secret ?? ''
      check(typeof input === 'string' && Buffer.byteLength(input) <= 4096)
      check(!input || (target && !args.remove && (saving || testing)))
      check(!args.remove || saving || testing)
      if (saved.encrypted && !input && !args.remove) check(target === saved.endpoint)
      if (saving) {
        let { encrypted, provider } = saved
        if (input) {
          const data = Buffer.from(JSON.stringify({ target, secret: input })).toString('base64')
          const result = await call({ contract: 'privacy.encrypt', version: 1 }, { data }, 1)
          provider = result.provider
          encrypted = result.value
          check(typeof provider === 'string' && provider)
          check(typeof encrypted === 'string' && encrypted.length > 0 && encrypted !== data)
        } else if (args.remove) encrypted = undefined
        unchanged()
        const next = { endpoint: target, encrypted, provider: encrypted ? provider : undefined }
        storage.atomic(path, next)
        dispose()
        return summary(next)
      }
      check(
        target &&
          (testing || args.action === 'convert') &&
          args.confirmed === true &&
          typeof args.job === 'string' &&
          !jobs.has(args.job) &&
          jobs.size < 3,
      )
      const { type, bytes } = testing
        ? { type: 'docx', bytes: sample() }
        : documentBytes(files, args)
      const controller = new AbortController()
      jobs.set(args.job, controller)
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(60000)])
      try {
        let secret = input || process.env.STUDIO_ONLYOFFICE_JWT_SECRET
        if (saved.encrypted && !input && !args.remove) {
          check(typeof saved.provider === 'string' && saved.provider)
          const { value: payload } = await call({ contract: 'privacy.decrypt', version: 1 },
            { data: saved.encrypted }, 1, saved.provider)
          const record = JSON.parse(Buffer.from(payload, 'base64').toString())
          check(record.target === target && typeof record.secret === 'string' && record.secret)
          secret = record.secret
        }
        unchanged()
        signal.throwIfAborted()
        const pdf = await convert(target, type, bytes, signal, secret)
        signal.throwIfAborted()
        unchanged()
        return pdf
      } catch {
        throw Error('ONLYOFFICE')
      } finally {
        jobs.delete(args.job)
      }
    },
  }
}
