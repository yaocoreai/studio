import { createHash, createHmac } from 'node:crypto'
export const objectBase =
  /^https:\/\/[a-f0-9]{32}\.r2\.cloudflarestorage\.com\/[a-z0-9][a-z0-9-]{1,61}[a-z0-9]\/$/
const hex = (b) => createHash('sha256').update(b).digest('hex')
const sign = (k, v) => createHmac('sha256', k).update(v).digest()
const encode = (s) =>
  encodeURIComponent(s).replace(
    /[!'()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
  )
function check(ok) {
  if (!ok) throw Error('INVALID_INPUT')
}
const partial = new WeakMap()
export function objectRequest(base, grant, action, body, clock = new Date()) {
  check(
    objectBase.test(base) &&
      typeof body === 'string' &&
      Buffer.byteLength(body) < 262144,
  )
  const [id, secret] = grant.credential.split('.')
  check(/^[a-f0-9]{32}$/.test(id) && /^[a-f0-9]{64}$/.test(secret))
  const {
    key = '',
    cursor = '',
    offset = 0,
    chunk = '',
    etag = '',
    last,
    upload,
  } = JSON.parse(body)
  check(
    typeof key === 'string' &&
      Buffer.byteLength(key) <= 1024 &&
      !key.split('/').some((x) => x === '.' || x === '..') &&
      !/[\x00-\x1f\\]/.test(key),
  )
  const list = action === 'LIST'
  check(list || key)
  const url = new URL(base + (list ? '' : key.split('/').map(encode).join('/')))
  check(url.href.startsWith(base))
  const headers = { host: url.host }
  let method = 'GET',
    data = Buffer.alloc(0)
  check(Number.isSafeInteger(offset) && offset >= 0)
  if (list) {
    check(typeof cursor === 'string' && cursor.length < 4096)
    url.search =
      (cursor ? 'continuation-token=' + encode(cursor) + '&' : '') +
      'list-type=2&max-keys=100&prefix=' +
      encode(key)
  } else if (action === 'GET') {
    headers.range = 'bytes=' + offset + '-' + (offset + 131071)
    if (offset) {
      check(/^"[a-f0-9-]+"$/.test(etag))
      headers['if-match'] = etag
    }
  } else if (action === 'DELETE') {
    method = 'DELETE'
  } else {
    check(
      action === 'PUT' &&
        typeof chunk === 'string' &&
        typeof last === 'boolean' &&
        typeof upload === 'string' &&
        upload.length <= 64,
    )
    const part = Buffer.from(chunk, 'base64')
    check(
      part.toString('base64') === chunk &&
        part.length <= 131072 &&
        offset + part.length <= 33554432,
    )
    const state = offset
      ? partial.get(grant)
      : { key, upload, size: 0, parts: [] }
    check(
      state?.key === key &&
        state.upload === upload &&
        state.size === offset &&
        (last || part.length === 131072),
    )
    state.parts.push(part)
    state.size += part.length
    if (!last) {
      partial.set(grant, state)
      return null
    }
    partial.delete(grant)
    data = Buffer.concat(state.parts)
    method = 'PUT'
    headers['content-length'] = String(data.length)
    headers['content-type'] =
      {
        __proto__: null,
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        webp: 'image/webp',
        gif: 'image/gif',
        avif: 'image/avif',
        mp4: 'video/mp4',
        webm: 'video/webm',
        mp3: 'audio/mpeg',
        wav: 'audio/wav',
        pdf: 'application/pdf',
      }[key.split('.').pop()] || 'application/octet-stream'
  }
  const stamp = clock.toISOString().replace(/[:-]|\.\d{3}/g, ''),
    day = stamp.slice(0, 8)
  headers['x-amz-date'] = stamp
  headers['x-amz-content-sha256'] = hex(data)
  const keys = Object.keys(headers).sort(),
    names = keys.join(';')
  const canonical = [
    method,
    url.pathname,
    url.search.slice(1),
    keys.map((k) => k + ':' + headers[k] + '\n').join(''),
    names,
    hex(data),
  ].join('\n')
  const scope = day + '/auto/s3/aws4_request'
  const signing = scope.split('/').reduce(sign, 'AWS4' + secret)
  const signature = sign(
    signing,
    ['AWS4-HMAC-SHA256', stamp, scope, hex(canonical)].join('\n'),
  ).toString('hex')
  headers.authorization =
    'AWS4-HMAC-SHA256 Credential=' +
    id +
    '/' +
    scope +
    ', SignedHeaders=' +
    names +
    ', Signature=' +
    signature
  return { url, method, headers, data }
}
