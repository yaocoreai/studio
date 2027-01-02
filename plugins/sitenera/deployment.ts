import { pluginStorage } from '@studio/sdk/react'

export async function digest(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('')
}
export const validRun = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id)
type Store = ReturnType<typeof pluginStorage>
export async function pagesTicket(store: Store, project: string, text: string) {
  const key = 'pages-' + (await digest(JSON.stringify([project, text])))
  const record = await store.read(key)
  const data = record?.value as
    { runId?: string; sending?: boolean; fingerprint?: string } | undefined
  if (record && !validRun(data?.runId)) throw Error('stale')
  return {
    key,
    revision: record?.revision ?? null,
    runId: data?.runId,
    sending: data?.sending === true,
    fingerprint: data?.fingerprint,
  }
}
