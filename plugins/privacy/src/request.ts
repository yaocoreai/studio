import { requestProvider } from '@studio/sdk'

export async function request(action: string, args: object = {}, file?: File) {
  const headers = new Headers()
  if (file) headers.set('X-Vault', encodeURIComponent(JSON.stringify({ ...args, name: file.name })))
  const res = await requestProvider('/vault', {
    headers,
    body: file || JSON.stringify({ ...args, action }),
    keepalive: action === 'lock',
  })
  if (action === 'import') {
    // Vault-only imports do not appear in the workspace file watch.
    const channel = new BroadcastChannel('studio.privacy.statistics')
    channel.postMessage('updated')
    channel.close()
  }
  return ['read', 'readSealed'].includes(action) ? res.blob() : res.json()
}
