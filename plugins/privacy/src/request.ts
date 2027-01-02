import { requestProvider } from '@studio/sdk/react'

export async function request(action: string, args: object = {}, file?: File, signal?: AbortSignal) {
  const headers = new Headers()
  if (file) headers.set('X-Vault', encodeURIComponent(JSON.stringify({ ...args, name: file.name })))
  const res = await requestProvider('/vault', {
    headers, signal,
    body: file || JSON.stringify({ ...args, action }),
    keepalive: action === 'lock',
  })
  if (['grantDecision', 'grantClear', 'grantRevoke'].includes(action)) {
    const channel = new BroadcastChannel('studio.privacy.grants')
    channel.postMessage('changed')
    channel.close()
  }
  if (action === 'import') {
    // Vault-only imports do not appear in the explorer file watch.
    const channel = new BroadcastChannel('studio.privacy.statistics')
    channel.postMessage('updated')
    channel.close()
  }
  return ['read', 'readSealed'].includes(action) ? res.blob() : res.json()
}
