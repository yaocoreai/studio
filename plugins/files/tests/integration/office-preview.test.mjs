import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Server } from 'node:net'
import { createHmac } from 'node:crypto'
import { activate, endpoint } from '../../../../plugins/files/server/index.mjs'
import { filesystem, hash } from '../../../../packages/services/files.mjs'

test('Office conversion restricts targets, credentials and paths', () => {
  assert.equal(endpoint(''), '')
  assert.equal(
    endpoint('https://office.example.com'),
    'https://office.example.com/converter/from-file',
  )
  assert.equal(
    endpoint('https://office.example.com/docs/'),
    'https://office.example.com/docs/converter/from-file',
  )
  assert.equal(endpoint('https://[2001:db8::1]'), 'https://[2001:db8::1]/converter/from-file')
  assert.equal(endpoint('http://localhost:8080'), 'http://127.0.0.1:8080/converter/from-file')
  assert.equal(
    endpoint('https://192.168.1.12/converter/from-file'),
    'https://192.168.1.12/converter/from-file',
  )
  for (const input of ['http://user@localhost', 'http://localhost/?key=a', 'file:///tmp/example'])
    assert.throws(() => endpoint(input))
})

test('Office uploads once without a listener, callback URL or result download', async (t) => {
  const keyBase = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'office-preview-'))
  const root = join(keyBase, 'work')
  fs.mkdirSync(root)
  const data = Buffer.from('PK\x03\x04fictional')
  const path = 'Sample.docx'
  fs.writeFileSync(join(root, path), data)
  const files = filesystem({ root, home: join(root, '.studio') })
  const service = activate({ keyBase })
  const origin = 'https://office.example.invalid'
  const listen = t.mock.method(Server.prototype, 'listen', () => {
    throw Error('Unexpected listener')
  })
  const saved = process.env.STUDIO_ONLYOFFICE_JWT_SECRET
  delete process.env.STUDIO_ONLYOFFICE_JWT_SECRET
  t.after(() => {
    if (saved === undefined) delete process.env.STUDIO_ONLYOFFICE_JWT_SECRET
    else process.env.STUDIO_ONLYOFFICE_JWT_SECRET = saved
    service.dispose()
    fs.rmSync(keyBase, { recursive: true, force: true })
  })
  const requests = []
  let response = () => new Response('%PDF-fixture')
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const request = new Request(url, options)
    requests.push(request)
    return response()
  })
  const call = (args, provider = service, explorer = files) =>
    provider.handle(explorer, JSON.stringify(args))
  const settings = { action: 'save', endpoint: origin, previous: '' }
  const job = {
    action: 'convert',
    job: 'fixture',
    path,
    revision: hash(data),
    confirmed: true,
    previous: origin + '/converter/from-file',
  }
  assert.deepEqual(await call({ action: 'settings' }), { endpoint: '' })
  await assert.rejects(call({ ...job, previous: '' }))
  await assert.rejects(call(settings, activate({ keyBase, readonly: true })))
  await call(settings)
  await assert.rejects(call(settings))
  await assert.rejects(call({ ...job, confirmed: false }))
  await assert.rejects(call({ ...job, revision: 'old' }))
  await assert.rejects(call(job, activate({ keyBase, readonly: true })))
  await assert.rejects(call({ ...job, path: '../Sample.docx' }))
  for (const slot of ['file.guard', 'file.beforeExport']) {
    const filtered = filesystem({
      root,
      home: join(root, '.studio'),
      filters: [{ slot, match: () => true, apply: () => Buffer.from('protected') }],
    })
    await assert.rejects(call(job, service, filtered))
  }
  assert.equal(requests.length, 0)
  assert.equal((await call(job)).toString(), '%PDF-fixture')
  assert.equal(requests.length, 1)
  const [request] = requests
  assert.equal(request.url, job.previous)
  assert.equal(request.method, 'POST')
  assert.equal(request.redirect, 'error')
  const form = await request.formData()
  assert.deepEqual([...form.keys()], ['params', 'file'])
  const params = JSON.parse(form.get('params'))
  assert.deepEqual(params, { async: false, filetype: 'docx', outputtype: 'pdf', key: params.key })
  assert.equal(form.get('file').name, 'document.docx')
  assert.deepEqual(Buffer.from(await form.get('file').arrayBuffer()), data)
  assert.deepEqual(fs.readdirSync(root), [path])
  const secret = 'fictional-only'
  process.env.STUDIO_ONLYOFFICE_JWT_SECRET = secret
  for (const ext of ['pptx', 'xlsx']) {
    const file = 'Private name.' + ext
    fs.writeFileSync(join(root, file), data)
    await call({ ...job, path: file })
    const signed = await requests.at(-1).formData()
    assert.deepEqual([...signed.keys()], ['token', 'file'])
    assert.equal(signed.get('file').name, 'document.' + ext)
    const [header, payload, signature] = signed.get('token').split('.')
    assert.equal(
      signature,
      createHmac('sha256', secret)
        .update(header + '.' + payload)
        .digest('base64url'),
    )
    const token = JSON.parse(Buffer.from(payload, 'base64url'))
    assert.deepEqual(token, {
      operation: 'converter',
      async: false,
      filetype: ext,
      outputtype: 'pdf',
      key: token.key,
    })
  }
  for (const failure of [
    () => Response.redirect(origin + '/redirect'),
    () => Response.json({ endConvert: true, fileUrl: origin + '/result.pdf' }),
    () => Response.json({ error: -7 }),
    () => new Response('unsupported', { status: 404 }),
    () => new Response('%PDF-fixture', { headers: { 'content-length': '70000000' } }),
  ]) {
    response = failure
    const before = requests.length
    await assert.rejects(call(job))
    assert.equal(requests.length, before + 1)
  }
  assert.equal(listen.mock.callCount(), 0)
  await call({ action: 'save', previous: job.previous, endpoint: '' })
  await assert.rejects(call(job))
})

test('Office renderers receive only screened OOXML parts', async () => {
  const { officePackage } = await import('../../../../plugins/files/src/office-package.ts')
  const { zipSync, unzipSync, strToU8 } = await import('fflate')
  const word = 'word/document.xml'
  const xml = strToU8('<document/>')
  const input = zipSync({
    [word]: xml,
    'word/media/photo.png': new Uint8Array([1, 2]),
    'word/vbaProject.bin': xml,
    'word/../other.xml': xml,
    'word/altChunk.html': xml,
    'xl/workbook.xml': xml,
  })
  assert.deepEqual(Object.keys(unzipSync(officePackage(input, 'word').archive)).sort(), [
    word,
    'word/media/photo.png',
  ])
  assert.deepEqual(Object.keys(unzipSync(officePackage(input, 'xl').archive)), ['xl/workbook.xml'])
  assert.throws(() => officePackage(zipSync({ [word]: strToU8('<!DOCTYPE test>') }), 'word'))
  assert.throws(() => officePackage(zipSync({ [word]: xml }), 'xl'))
  const many = Object.fromEntries(Array.from({ length: 5001 }, (_, i) => [String(i), xml]))
  assert.throws(() => officePackage(zipSync(many, { level: 0 }), 'word'), /Too many/)
})

test('Office credentials require the declared encryption service and cannot follow a changed target', async (t) => {
  const keyBase = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'office-key-'))
  const service = activate({ keyBase })
  t.after(() => {
    service.dispose()
    fs.rmSync(keyBase, { recursive: true, force: true })
  })
  const target = 'https://example.invalid/converter/from-file'
  const save = { action: 'save', endpoint: target, previous: '', secret: 'fixture-signing-key' }
  const call = (args, invoke) => service.handle(null, JSON.stringify(args), undefined, invoke)
  let requests = 0
  t.mock.method(globalThis, 'fetch', async () => {
    requests++
    throw Error('unexpected network')
  })
  await assert.rejects(call(save))
  const denied = async () => {
    throw Error('PERMISSION_DENIED')
  }
  await assert.rejects(call(save, denied))
  assert.deepEqual(await call({ action: 'settings' }), { endpoint: '' })
  const stored = await call(save, async (id, { data }, version) => {
    assert.deepEqual(id, { contract: 'privacy.encrypt', version: 1 })
    assert.equal(version, 1)
    assert.deepEqual(JSON.parse(Buffer.from(data, 'base64').toString()), {
      target,
      secret: save.secret,
    })
    return { provider: 'testvault', value: 'mock-ciphertext' }
  })
  assert.deepEqual(stored, { endpoint: target, keyRevision: hash('mock-ciphertext') })
  const testJob = { ...stored, previous: target, action: 'test', confirmed: true, job: 'fixture' }
  await assert.rejects(call(testJob))
  await assert.rejects(call(testJob, denied))
  await assert.rejects(call({ ...testJob, confirmed: false }, denied))
  await assert.rejects(call({ ...testJob, keyRevision: 'stale' }))
  await assert.rejects(call({ ...testJob, endpoint: 'https://other.invalid' }))
  await assert.rejects(
    call(testJob, async (id, input, version, provider) => {
      assert.equal(provider, 'testvault')
      assert.deepEqual(id, {contract: 'privacy.decrypt', version: 1})
      return { provider, value: Buffer.from(JSON.stringify({
        target: 'https://other.invalid', secret: 'invalid',
      })).toString('base64') }
    }),
  )
  await assert.rejects(
    call({ ...testJob, action: 'save', secret: 'replacement' }, async () => {
      await call({ ...testJob, action: 'save', remove: true })
      return 'stale-ciphertext'
    }),
  )
  assert.deepEqual(await call({ action: 'settings' }), { endpoint: target })
  assert.equal(requests, 0)
})
