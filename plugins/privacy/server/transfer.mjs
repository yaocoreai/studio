const partial = new WeakMap()
function valid(value) {
  if (!value) throw Error('INVALID_INPUT')
}
export function transferPart(grant, url, body) {
  valid(typeof body === 'string' && Buffer.byteLength(body) <= 262144)
  const { offset, upload, chunk, last, headers } = JSON.parse(body)
  valid(Number.isSafeInteger(offset) && offset >= 0 && typeof upload === 'string' &&
    upload.length > 0 && upload.length <= 64 && typeof last === 'boolean' && typeof chunk === 'string')
  const part = Buffer.from(chunk, 'base64')
  valid(part.length && part.length <= 131072 && part.toString('base64') === chunk &&
    offset + part.length <= 33554432)
  const state = offset ? partial.get(grant) : { upload, url, size: 0, parts: [] }
  valid(state?.url === url && state.upload === upload && state.size === offset && state.parts.length < 256)
  state.parts.push(part)
  state.size += part.length
  if (!last) {
    partial.set(grant, state)
    if (!offset) {
      const owner = new WeakRef(grant)
      const timer = setTimeout(() => {
        const key = owner.deref()
        if (key && partial.get(key)?.timer === timer) partial.delete(key)
      }, 60000)
      timer.unref()
      state.timer = timer
    }
    return
  }
  clearTimeout(state.timer)
  partial.delete(grant)
  const safe = { 'content-length': String(state.size) }
  valid(headers && typeof headers === 'object' && !Array.isArray(headers))
  for (const [name, value] of Object.entries(headers)) {
    valid((name === 'if-none-match' && value === '*' || /^x-amz-meta-[a-z0-9-]+$/.test(name) ||
      name === 'content-type') && typeof value === 'string' && /^[ -~]{1,1024}$/.test(value))
    safe[name] = value
  }
  return { method: 'PUT', data: Buffer.concat(state.parts), headers: safe }
}
