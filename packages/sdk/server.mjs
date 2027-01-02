export { matchesResourceViewer } from '../contracts/mappings.mjs'
export { createResourceId, formValues } from '../contracts/forms.mjs'
// Server-only SDK for product providers and authorized npm workers.
export { check } from '../contracts/index.mjs'
export { hash, inside, userStudioHome } from '../services/files.mjs'
export { keychain } from '../services/keychain.mjs'
export { privateStorage } from '../services/private-storage.mjs'

// Named exports remain the module boundary, with contextual types for provider authors.
export const defineServer = module => module

export { parseResourceRange, formatResourceRange, readTextRange, replaceTextRange } from '../contracts/uri.mjs'

export {idPattern} from '../contracts/index.mjs'
import {realpathSync,statSync,readFileSync,createReadStream} from 'node:fs'
export const hostReader=Object.freeze({realpathSync,statSync,readFileSync,createReadStream})

// Serve this static script or insert it into a provider-owned script node under its existing CSP.
export function embedRuntimeScript() {
  return readFileSync(new URL(import.meta.studioEmbedPath ?? '../../dist/embed.js', import.meta.url), 'utf8')
}
