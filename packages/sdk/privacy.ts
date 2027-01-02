import { useStudio, useExtensionActions, useExtensionServices } from './index'
import type { StorageValue } from './storage'

export type GrantOptions = { mode?: 'once' | 'session' } | { mode: 'timed'; minutes: number }
const target = (name: string) => ({ contract: 'privacy.' + name, version: 1 })
function usePrivacyCall() {
  const services = useExtensionServices()
  return <T>(name: string, payload: object) =>
    services.callContract('privacy.' + name, 1, payload) as Promise<T>
}

/** Ask the selected provider for a scoped grant. Status is advisory, never proof of authorization.
 * @example
 * const auth = useAuthorization()
 * const approve = () => auth.request('encrypt')
 */
export function useAuthorization() {
  const call = usePrivacyCall()
  const actions = useExtensionActions()
  return {
    async request(scope: string, options: GrantOptions = {}): Promise<boolean> {
      const ticket = await call<string>('prepare-grant', {
        scope,
        mode: options.mode ?? 'once',
        minutes: options.mode === 'timed' ? options.minutes : 0,
      })
      return actions.run(target('approve-grant'), { ticket }, { version: 1, timeout: 120000 })
    },
    status: (scope: string) => call<boolean>('grant-status', { scope }),
    revoke: (scope: string) => call<boolean>('revoke-grant', { scope }),
    consume: (scope: string) => call<boolean>('consume-grant', { scope }),
  }
}

function encode(bytes: Uint8Array) {
  if (bytes.length > 1048576) throw Error('INVALID_INPUT')
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}

/** Encrypt JSON or bytes within the calling installation. Requires separate encrypt and decrypt grants.
 * @example
 * const encryption = useEncryption()
 * const save = () => encryption.encrypt({ draft: true })
 */
export function useEncryption() {
  const studio = useStudio()
  function bound(method: string, value: string, provider: string) {
    if (!provider) throw Error('PROVIDER_INACTIVE')
    return studio.api('callService', {
      id: target(method), payload: { data: value }, expectedProvider: provider,
    }) as Promise<string>
  }
  return {
    async encrypt(value: StorageValue) {
      const binary = value instanceof Uint8Array
      const bytes = binary ? value : new TextEncoder().encode(JSON.stringify(value))
      const provider = studio.contractCatalog?.find(d =>
        d.contract === 'privacy.encrypt' && d.version === 1)?.active?.[0]
      if (!provider) throw Error('PROVIDER_INACTIVE')
      const ciphertext = await bound('encrypt', encodeRecord(binary, bytes), provider)
      return JSON.stringify({ provider, version: 1, ciphertext })
    },
    async decrypt(data: string): Promise<StorageValue> {
      const { provider, version, ciphertext } = JSON.parse(data)
      if (version !== 1 || typeof provider !== 'string' || typeof ciphertext !== 'string')
        throw Error('INVALID_INPUT')
      const result = await bound('decrypt', ciphertext, provider)
      const bytes = Uint8Array.from(atob(result), (c) => c.charCodeAt(0))
      if (bytes[0] === 1) return bytes.slice(1)
      if (bytes[0] !== 0) throw Error('INVALID_INPUT')
      return JSON.parse(new TextDecoder().decode(bytes.subarray(1)))
    },
  }
}

function encodeRecord(binary: boolean, bytes: Uint8Array) {
  const record = new Uint8Array(bytes.length + 1)
  record[0] = Number(binary)
  record.set(bytes, 1)
  return encode(record)
}

/** Store credentials in the vault. Only presence and revisions are returned.
 * @example
 * const secrets = useSecrets()
 * const exists = () => secrets.has('apiKey')
 */
export function useSecrets() {
  const call = usePrivacyCall()
  const inspect = (key: string) =>
    call<{ exists: boolean; revision: string }>('secret-has', { key })
  return {
    inspect,
    has: async (key: string) => (await inspect(key)).exists,
    set: (key: string, value: string, revision: string | null = null) =>
      call<string>('secret-set', { key, value, revision: revision ?? '' }),
    remove: (key: string, revision: string) => call<boolean>('secret-remove', { key, revision }),
  }
}

/** Inspect protection or apply built-in masking without accessing vault contents.
 * @example
 * const privacy = usePrivacy()
 * const inspect = () => privacy.inspectResource('notes.md')
 */
export function usePrivacy() {
  const call = usePrivacyCall()
  const actions = useExtensionActions()
  return {
    inspectResource: (path: string) => call<{ guarded: boolean }>('inspect-resource', { path }),
    inspectText: (text: string) => call<{ matched: boolean }>('inspect-text', { text }),
    redactText: (text: string) =>
      call<{ text: string; redacted: boolean }>('redact-text', { text }),
    validateRedaction: (text: string) => call<{ matched: boolean }>('validate-redaction', { text }),
    openProtection: (path: string) => actions.run(target('open-protection'), { path }),
    openRedaction: (path: string) => actions.run(target('open-redaction'), { path }),
  }
}
