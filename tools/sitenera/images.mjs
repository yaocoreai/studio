import { createHash } from 'node:crypto'

// Only raster formats supported by both the theme and storage upload APIs.
export function imageName(data) {
  if (!Buffer.isBuffer(data) || data.length < 24 || data.length > 8388608)
    throw Error('Invalid image size')
  const head = data.subarray(0, 12).toString('hex')
  const ext =
    head.startsWith('89504e470d0a1a0a0000000d') && data.toString('ascii', 12, 16) === 'IHDR'
      ? 'png'
      : head.startsWith('ffd8ff') && data.readUInt16BE(data.length - 2) === 0xffd9
        ? 'jpg'
        : /^47494638(37|39)61/.test(head)
          ? 'gif'
          : /^52494646........57454250/.test(head)
            ? 'webp'
            : /^........6674797061766966/.test(head)
              ? 'avif'
              : ''
  if (!ext) throw Error('Unsupported image signature')
  return 'selected-' + createHash('sha256').update(data).digest('hex') + '.' + ext
}
