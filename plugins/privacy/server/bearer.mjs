import { transferPart } from './transfer.mjs'
import { objectBase, objectRequest } from './object-store.mjs'
import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { isIP } from 'node:net'

function requireValid(value) {
  if (!value) throw Error('INVALID_INPUT')
}
export function bearerBase(value) {
  requireValid(typeof value === 'string' && value.length <= 200)
  const url = new URL(value)
  requireValid(
    url.protocol === 'https:' &&
      !url.port &&
      !isIP(url.hostname) &&
      url.hostname.includes('.') &&
      !url.hostname.endsWith('.') &&
      /^[a-z0-9.-]+$/.test(url.hostname) &&
      /^\/(?:[a-zA-Z0-9_-]+\/)*$/.test(url.pathname) &&
      value === url.origin + url.pathname,
  )
  return value
}
function publicIPv4(address) {
  if (isIP(address) !== 4) return false
  const [a, b, c] = address.split('.').map(Number)
  return !(
    [0, 10, 127].includes(a) ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  )
}
// Connect to the checked IP while preserving the hostname for TLS and Host.
// No redirects, cookies, caller-supplied headers or ambient proxy configuration.
export async function sendBearer(
  base,
  token,
  { address, method, body },
  validate,
  transport = { lookup, request },
) {
  bearerBase(base)
  requireValid(
    typeof address === 'string' &&
      address.length <= 8192 &&
      address.startsWith(base),
  )
  const transfer = token?.transfer === true
  const binary = !transfer && objectBase.test(base)
  let object
  if (transfer && method === 'PUT') {
    const url = new URL(address)
    requireValid(url.href === address && !url.hash && !/%(?:2e|2f|5c)/i.test(url.pathname))
    validate()
    object = transferPart(token, address, body)
    if (!object) return { status: 202, text: '{}' }
  } else if (binary) {
    requireValid(address === base)
    validate()
    object = objectRequest(base, token, method, body)
    if (!object) return { status: 202, text: '{}' }
  } else {
    const url = new URL(address)
    requireValid(
      url.href === address &&
        !url.hash &&
        /^[A-Za-z0-9_/-]+$/.test(url.pathname),
    )
    requireValid(
      (transfer ? method === 'POST' : ['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) &&
        typeof body === 'string' &&
        Buffer.byteLength(body) <= 262144 &&
        (method === 'GET' ? !body : !!JSON.parse(body)),
    )
  }
  const url = object?.url ?? new URL(address)
  const { address: ip } = await transport.lookup(url.hostname, { family: 4 })
  requireValid(publicIPv4(ip))
  validate()
  return new Promise((resolve, reject) => {
    const fail = () => reject(Error('REQUEST_FAILED'))
    const req = transport.request(
      url,
      {
        method: object?.method ?? method,
        agent: false,
        family: 4,
        autoSelectFamily: false,
        lookup: (_host, _options, done) => done(null, ip, 4),
        headers: object?.headers ?? {
          'user-agent': 'Studio-JSON',
          ...(transfer ? {} : { authorization: 'Bearer ' + token }),
          ...(method === 'DELETE' ? { 'content-length': String(Buffer.byteLength(body)) } : {}),
          accept: 'application/json',
          'content-type': 'application/json',
        },
        signal: AbortSignal.timeout(15000),
      },
      (res) => {
        const chunks = []
        let length = 0
        res.on('error', fail)
        res.on('data', (chunk) => {
          length += chunk.length
          if (length > 512 * 1024) {
            res.destroy()
            fail()
          } else chunks.push(chunk)
        })
        res.on('end', () => {
          try {
            validate()
            const status = res.statusCode
            requireValid(
              status >= 200 && (status < 300 || status >= 400) && status <= 599,
            )
            if (status >= 400) return resolve({ status, text: '{}' })
            if (transfer && object) return resolve({status,text:JSON.stringify({etag:res.headers?.etag})})
            if (binary) {
              const bytes = Buffer.concat(chunks)
              return resolve({
                status,
                text: JSON.stringify({
                  data: bytes.toString('base64'),
                  etag: res.headers?.etag,
                  range: res.headers?.['content-range'],
                }),
              })
            }
            const text = JSON.stringify(
              JSON.parse(Buffer.concat(chunks).toString('utf8')),
            )
            requireValid(transfer || !text.includes(token))
            resolve({ status, text })
          } catch {
            fail()
          }
        })
      },
    )
    req.on('error', fail)
    req.end(object?.data ?? (body || undefined))
  })
}
