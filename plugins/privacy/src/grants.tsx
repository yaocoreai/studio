import { useEffect, useRef, useState } from 'react'
import { usePublicAction, useTranslation } from '@studio/sdk'
import { Button, Modal, PreferenceGroup } from '@studio/ui'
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
        request('grantDecision', { ticket, token: token.current, confirmed }).then(resolve, reject)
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
        {!access && <Vault unlockOnly />}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => prompt.finish(false)}>
            Cancel
          </Button>
          <Button disabled={!access} onClick={() => prompt.finish(true)}>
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
    let active = true
    const refresh = () =>
      request('grantList', { token })
        .then((value) => {
          if (active) set(value)
        })
        .catch(() => {
          if (active) set(undefined)
        })
    void refresh()
    const timer = setInterval(refresh, 5000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [token])
  return (
    <PreferenceGroup title="Plugin authorization" card={false}>
      {data && (
        <div className="space-y-3 break-all">
          {data.grants.map((item) => (
            <div key={item.handle}>
              <AccessLabel item={item} />
              {item.until && new Date(item.until).toLocaleString()}
              <Button
                variant="outline"
                onClick={async () => {
                  await request('grantRevoke', { token, handle: item.handle })
                  set(await request('grantList', { token }))
                }}
              >
                Revoke
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            onClick={async () => {
              await request('grantClear', { token })
              set(await request('grantList', { token }))
            }}
          >
            Revoke all grants
          </Button>
          <p>{t('Encrypted storage')}</p>
          {data.usage.map((row) => (
            <div key={row.owner}>
              {row.owner.slice(0, -65)} · {row.bytes} B
            </div>
          ))}
          <p>{t('Authorization history')}</p>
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
