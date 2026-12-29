import test from 'node:test'
import assert from 'node:assert/strict'
import { objectRequest } from '../../plugins/privacy/server/object-store.mjs'
import { sendBearer } from '../../plugins/privacy/server/bearer.mjs'
test('bucket grants bind requests to the approved origin, key and upload session', async () => {
  const base = 'https://' + 'a'.repeat(32) + '.r2.cloudflarestorage.com/demo/'
  const grant = { credential: 'b'.repeat(32) + '.' + 'c'.repeat(64) }
  const sign = (method, data) =>
    objectRequest(base, grant, method, JSON.stringify(data))
  const key = 'a b/\u56fe.jpg'
  const first = {
    key,
    upload: 'u',
    chunk: Buffer.alloc(131072, 4).toString('base64'),
    last: false,
  }
  assert.equal(sign('PUT', first), null)
  const last = { key, upload: 'u', chunk: 'AA==', offset: 131072, last: true }
  assert.throws(() => sign('PUT', { ...last, upload: 'x' }))
  const req = sign('PUT', last)
  assert.equal(req.data.length, 131073)
  assert.equal(req.url.href, base + 'a%20b/%E5%9B%BE.jpg')
  assert.match(req.headers.authorization, /auto\/s3\/aws4_request/)
  assert.equal(sign('DELETE', { key }).method, 'DELETE')
  assert.equal(sign('GET', { key }).headers.range, 'bytes=0-131071')
  assert.match(sign('LIST', { key: 'test/' }).url.search, /prefix=test%2F/)
  assert.throws(() => sign('GET', { key: '../foo' }))
  assert.throws(() => sign('PUT', last))
  await assert.rejects(
    sendBearer(
      base,
      grant,
      { address: base, method: 'DELETE', body: JSON.stringify({ key }) },
      () => {
        throw Error('revoked')
      },
    ),
    /revoked/,
  )
})
