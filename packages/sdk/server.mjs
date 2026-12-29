export { matchesResourceViewer } from '../contracts/mappings.mjs'
export { createResourceId, formValues } from '../contracts/forms.mjs'
// Server-only SDK for trusted providers shipped with the program.
export { check } from '../contracts/index.mjs'
export { hash, inside, userStudioHome } from '../services/files.mjs'
export { keychain } from '../services/keychain.mjs'
export { privateStorage } from '../services/private-storage.mjs'

// Named exports remain the module boundary, with contextual types for provider authors.
export const defineServer = module => module

export { parseResourceRange, formatResourceRange, readTextRange, replaceTextRange } from '../contracts/uri.mjs'
