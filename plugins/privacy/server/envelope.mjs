import { check } from '@studio/sdk/server.mjs'

const magic = Buffer.from('STUDIO-ENCRYPTED\0')
export const prefixSize = magic.length + 24
export function fileEnvelope(id, ciphertext) {
  return Buffer.concat([magic, Buffer.from(id, 'hex'), ciphertext])
}
export function identify({ stat, prefix }) {
  if (!stat?.isFile() || stat.size < magic.length || stat.nlink !== 1) return
  const bytes = prefix(prefixSize)
  if (!bytes.subarray(0, magic.length).equals(magic)) return
  check(bytes.length === prefixSize && stat.size >= prefixSize + 4112, "Incomplete encrypted file")
  return { id: bytes.subarray(magic.length).toString('hex'), preview: '', sealed: true, exportable: true }
}
