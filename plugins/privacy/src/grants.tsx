import { useEffect, useRef, useState } from 'react'
import { usePublicAction, useTranslation } from '@studio/sdk/react'
import { Button, EmptyState, Input, Modal, PreferenceGroup } from '@studio/ui'
import { useAccess } from './access'
import { request } from './request'
import { Vault } from './vault'

type Item = {
  source: string
  id: string
  scope: string
  title: string
  mode: string
  minutes: number
}
type Prompt = Item & { finish: (allow: boolean) => void }

function AccessLabel({ item }: { item: Item }) {
  const t = useTranslation()
  return (
    <div className="break-all">
      <span>{t(item.source)} · </span>
      <strong>{item.id}</strong> · {item.scope} <bdi>{item.title || t(item.scope)}</bdi>
      <p>
        {t(item.mode)} {item.mode === 'timed' && item.minutes + ' min'}
      </p>
    </div>
  )
}

export function GrantDialog() {
  const t = useTranslation()
  const access = useAccess()
  const token = useRef(access?.token)
  token.current = access?.token
  const [prompt, set] = useState<Prompt | null>(null)
  const credential=useRef('')
  useEffect(()=>{if(!token.current)credential.current=''},[access?.token])
  const pending = useRef<(() => void) | null>(null)
  useEffect(() => () => pending.current?.(), [])
  usePublicAction('privacy.approve-grant', async ({ ticket }, caller, signal) => {
    const item = await request('grantPreview', { ticket })
    if (item.id !== caller || signal.aborted || pending.current) {
      await request('grantDecision', { ticket, confirmed: false })
      return false
    }
    return new Promise<boolean>((resolve, reject) => {
      const cancel = () => finish(false)
      function finish(confirmed: boolean) {
        if (pending.current !== cancel) return
        pending.current = null
        signal.removeEventListener('abort', cancel)
        set(null)
        const value=credential.current
        credential.current=''
        request('grantDecision', { ticket, token: token.current, confirmed, ...(confirmed&&item.scope==='bearer'?{credential:value}:{}) }).then(resolve, reject)
      }
      pending.current = cancel
      signal.addEventListener('abort', cancel, { once: true })
      set({ ...item, finish })
    })
  })
  if (!prompt) return null
  return (
    <Modal title="Plugin authorization" open onOpenChange={() => prompt.finish(false)}>
      <div className="scroll space-y-4 p-5">
        <AccessLabel item={prompt} />
        {prompt.scope === 'decrypt' && (
          <p>{t('Allow this plugin to read its own decrypted data.')}</p>
        )}
        {access && prompt.scope==='transfer' && <p>{t('Allow JSON POST and file PUT for 15 minutes at this address without an API token.')}</p>}
        {access && prompt.scope==='bearer' && <>
          <p>{new URL(prompt.title).hostname.endsWith('.r2.cloudflarestorage.com')?t('R2 access for 15 minutes including overwrite and delete. Enter access key ID and secret separated by a dot.'):t('Allow binary uploads, downloads and JSON reads, writes and deletes for 15 minutes. Enter a token only for the address shown above.')}</p>
          <Input type="password" autoComplete="off" aria-label={t('API token')} onChange={e=>{credential.current=e.target.value}}/>
        </>}
        {!access && <Vault unlockOnly />}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => prompt.finish(false)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!access} onClick={() => prompt.finish(true)}>
            Allow
          </Button>
        </div>
      </div>
    </Modal>
  )
}

type List = {
  grants: (Item & { until: number; handle: string })[]
  usage: { owner: string; bytes: number }[]
  log: (Item & { event: string; time: number })[]
}
export function GrantSettings({ token }: { token: string }) {
  const [data, set] = useState<List>()
  const t = useTranslation()
  useEffect(() => {
    let timer: number | undefined
    let controller: AbortController | undefined
    const refresh = async () => {
      clearTimeout(timer)
      controller?.abort()
      if (document.hidden) return
      controller = new AbortController()
      const { signal } = controller
      try {
        const value: List = await request('grantList', { token }, undefined, signal)
        if (signal.aborted) return
        set(value)
        const expiry = Math.min(...value.grants.map(item => item.until || Infinity))
        if (Number.isFinite(expiry)) timer = window.setTimeout(refresh, Math.max(100, expiry - Date.now()))
      } catch {
        if (!signal.aborted) set(undefined)
      }
    }
    const channel = new BroadcastChannel('studio.privacy.grants')
    channel.onmessage = refresh
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    void refresh()
    return () => {
      channel.close()
      controller?.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [token])
  return (
    <PreferenceGroup title="Plugin authorization" card={false}>
      {data && (
        <div className="space-y-3 break-all">
          {!data.grants.length && <EmptyState compact>{t('No active grants')}</EmptyState>}
          {data.grants.map((item) => (
            <div key={item.handle}>
              <AccessLabel item={item} />
              {item.until && new Date(item.until).toLocaleString()}
              <Button
                variant="outline"
                onClick={async () => {
                  await request('grantRevoke', { token, handle: item.handle })
                }}
              >
                Revoke
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            disabled={!data.grants.length}
            onClick={async () => {
              await request('grantClear', { token })
            }}
          >
            Revoke all grants
          </Button>
          <p>{t('Encrypted storage')}</p>
          {!data.usage.length && <EmptyState compact>{t('No encrypted data')}</EmptyState>}
          {data.usage.map((row) => (
            <div key={row.owner}>
              {row.owner.slice(0, -65)} · {row.bytes} B
            </div>
          ))}
          <p>{t('Authorization history')}</p>
          {!data.log.length && <EmptyState compact>{t('No authorization history')}</EmptyState>}
          {data.log.map((row, i) => (
            <div key={i}>
              {new Date(row.time).toLocaleString()} · {row.id} · {row.scope} · {t(row.event)}
            </div>
          ))}
        </div>
      )}
    </PreferenceGroup>
  )
}
