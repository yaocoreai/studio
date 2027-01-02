import { downloadFile as download } from '@studio/ui'
import {
  InlineMessage,
  Disclosure,
  PreferenceGroup,
  Shadcn as UiKit,
  EmptyState,
  LoadingState,
  ErrorState,
  Input,
  Button,
} from '@studio/ui'
import { Restore } from './fields'
import { deadline, updateAccess, useAccess, grant, lockAccess } from './access'
import { Publish } from './protected'
import { request } from './request'
import { AiReview } from './ai'
import { DocumentReview } from './document-review'
import { Review } from './review'
import { useEffect, useId, useRef, useState } from 'react'
import { useData, useStudio } from '@studio/sdk/react'
type Key = { kind: string; id: string; key: string }
type RecordInfo = { id: string; name: string; size: number }
function KeyInput({ label, accept }: { label: string; accept: (key: Key | null) => void }) {
  return (
    <label className="grid gap-1">
      {label}
      <UiKit.FileControl
        accept=".studio-key,.json"
        onChange={async (e) => {
          const file = e.target.files?.[0]
          accept(null)
          try {
            if (!file || file.size > 8192) throw Error()
            const key = JSON.parse(await file.text())
            if (!key.id || !key.key) throw Error()
            accept(key)
          } catch {
            accept(null)
          }
        }}
      />
    </label>
  )
}
export function Vault({
  settings = false,
  unlockOnly = false,
  onGranted,
}: { settings?: boolean; unlockOnly?: boolean; onGranted?: () => void } = {}) {
  const s = useStudio()
  const passwordHint = useId()
  const [refresh, bump] = useState(0)
  // The previous status can still describe an empty vault after creation.
  const { data: status, error } = useData(
    async () => ({ refresh, value: await request('status') }),
    [refresh],
  )
  const data = status?.refresh === refresh ? status.value : undefined
  const [busy, wait] = useState(false),
    [message, show] = useState('')
  const [factor, select] = useState<Key | null>(null)
  const [recovering, recover] = useState(false)
  const access = useAccess(),
    token = access?.token || ''
  const [items, list] = useState<RecordInfo[]>([])
  const [preview, view] = useState<RecordInfo>(),
    [text, redact] = useState('')
  const [media, inspect] = useState<{ name: string; blob: Blob; id: string }>()
  const live = useRef('')
  function clear() {
    live.current = ''
    inspect(undefined)

    lockAccess(token)
    view(undefined)
    redact('')
    list([])
    select(null)
    recover(false)
    show('')
    bump((n) => n + 1)
  }
  useEffect(() => {
    if (!token) {
      if (live.current) clear()
      return
    }
    live.current = token
    if (!unlockOnly) void load(token).catch(() => lockAccess(token))
  }, [token])
  async function run(fn: () => Promise<void>) {
    if (busy) return
    wait(true)
    show('')
    try {
      await fn()
    } catch (e: any) {
      show(e.message)
      s.notice(e.message || "Operation failed", 'error')
    } finally {
      wait(false)
    }
  }
  async function load(id: string) {
    const rows = await request('list', { token: id })
    if (live.current === id) list(rows)
  }
  if (s.readonly) return <EmptyState>Read-only window</EmptyState>
  if (!data)
    return error ? <ErrorState>{error}</ErrorState> : <LoadingState>Reading…</LoadingState>
  if (!data.ready)
    return (
      <ErrorState>
        Cannot load the SQLCipher driver installed with Studio. Check the system architecture and reinstall Studio. Existing data is unchanged.
      </ErrorState>
    )
  const create = !data.exists
  const device = !create && !data.local && data.mac && data.device
  const manual = !create && (recovering || (!data.local && !device))
  if (unlockOnly && create) return <EmptyState>Create a vault in Settings → Plugins → Privacy first.</EmptyState>
  if (unlockOnly && token) return null
  const account = !token ? (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        void run(async () => {
          if (create && form.get('password') !== form.get('repeat'))
            throw Error("Passwords do not match")
          const password = form.get('password')
          const result = create
            ? await request('create', { password })
            : await request('unlock', {
                password,
                factor: manual ? factor : undefined,
                device: device && !manual,
                register: manual,
                code: form.get('code'),
              })
          live.current = result.token
          grant(result)
          onGranted?.()
          select(null)
          recover(false)
        })
      }}
    >
      {create && (
        <small>
          All windows share the vault at ~/.studio/privacy/vault/. Keys are stored in ~/.studio/keys/. Only your master password is needed for daily use. Back up both folders. Recovery is impossible if you lose all keys or your master password.
        </small>
      )}
      {manual && (
        <>
          <small>Verify an existing key once to register this device under ~/.studio/keys/.</small>
          <KeyInput label={"Daily or recovery key"} accept={select} />
        </>
      )}
      <div className="grid gap-1">
        <Input
          name="password"
          required
          autoComplete="off"
          type="password"
          placeholder={create ? "Master password" : "Vault master password"}
          aria-describedby={create ? undefined : passwordHint}
        />
        {!create && <small id={passwordHint}>Enter the password you set when you created the vault.</small>}
      </div>
      {create ? (
        <Input required type="password" autoComplete="off" name="repeat" placeholder={"Confirm master password"} />
      ) : (
        <Disclosure title={"Authenticator and key recovery"}>
          <div className="grid gap-2 py-2">
            <Input name="code" autoComplete="off" placeholder={"Authentication or one-time recovery code (if enabled)"} />
            {(data.local || device) && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  select(null)
                  recover(!recovering)
                }}
              >
                {recovering ? "Use local credentials" : "Use backup key"}
              </Button>
            )}
          </div>
        </Disclosure>
      )}
      <Button type="submit" variant="primary" disabled={busy || (manual && !factor)}>
        {create ? "Create vault" : "Unlock vault"}
      </Button>
    </form>
  ) : (
    <div className="flex gap-2 items-center">
      <Button variant="default" onClick={clear}>
        Lock
      </Button>
      <small>{deadline(access!.expiresAt)}</small>
    </div>
  )
  return (
    <div className={settings ? 'preference-stack' : 'space-y-3'}>
      {message && <InlineMessage as="p" kind="alert">{message}</InlineMessage>}
      {settings ? (
        <PreferenceGroup title={"Privacy protection"} card={false}>
          <Disclosure title={"Vault"} defaultOpen>
            {account}
            {access && (
              <form
                className="mt-3 grid gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  const minutes = Number(new FormData(event.currentTarget).get('minutes'))
                  void run(async () => {
                    await updateAccess(token, minutes)
                    s.notice("Expiration saved", 'success')
                  })
                }}
              >
                <label className="grid gap-1">
                  Idle timeout (minutes)
                  <Input
                    key={access.id + access.idleMinutes}
                    name="minutes"
                    type="number"
                    required
                    min={0}
                    step={1}
                    defaultValue={access.idleMinutes}
                  />
                </label>
                <small>Measured from the last interaction. Default: 30 minutes. Set to 0 to lock manually.</small>
                <Button variant="outline" type="submit" disabled={busy}>
                  Save timeout
                </Button>
              </form>
            )}
          </Disclosure>
        </PreferenceGroup>
      ) : (
        <>
          <h4 className="font-bold">Vault</h4>
          {account}
        </>
      )}
      {settings && token && (
        <>
          <PreferenceGroup title={"File management"} card={false}>
            <Disclosure title={"Encrypted copy"}>
              <div className="grid min-w-0 gap-3">
                <label className="grid gap-2">
                  Import encrypted copy and retain original (64 MB maximum)
                  <UiKit.FileControl
                    multiple
                    disabled={busy}
                    onChange={(e) => {
                      const files = Array.from(e.target.files || [])
                      e.target.value = ''
                      void run(async () => {
                        try {
                          for (const file of files) {
                            if (file.size > 67108864) throw Error("File too large")
                            await request('import', { token }, file)
                          }
                        } finally {
                          await load(token)
                        }
                      })
                    }}
                  />
                </label>
                {items.map((row) => (
                  <div className="setting flex-wrap" key={row.id}>
                    <span className="truncate">{row.name}</span>
                    <div className="flex flex-wrap gap-2">
                      {/[.](docx|pptx|xlsx|png|jpe?g|webp|gif|mp4|m4v|mov|webm|wav|mp3|ogg|m4a|flac)$/i.test(
                        row.name,
                      ) && (
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              const blob = await request('read', { token, id: row.id })
                              if (live.current === token)
                                inspect({ blob, name: row.name, id: row.id })
                            })
                          }
                        >
                          Preview and mask
                        </Button>
                      )}
                      {/[.](txt|csv|md|json|log)$/i.test(row.name) && (
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              const blob = await request('read', { token, id: row.id })
                              const contents = await blob.text()
                              if (live.current === token) {
                                view(row)
                                redact(contents)
                              }
                            })
                          }
                        >
                          Redact text
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            const blob = await request('read', { token, id: row.id })
                            if (live.current === token) download(blob, row.name)
                          })
                        }
                      >
                        Download plaintext copy
                      </Button>
                    </div>
                    <Restore token={token} id={row.id} name={row.name} />
                    <Publish token={token} id={row.id} name={row.name} />
                  </div>
                ))}
                {media &&
                  (/\.(docx|xlsx|pptx)$/i.test(media.name) ? (
                    <DocumentReview
                      token={token}
                      key={media.id}
                      blob={media.blob}
                      name={media.name}
                      save={download}
                    />
                  ) : (
                    <Review
                      token={token}
                      detect={async (image, model, endpoint, prompt) =>
                        (
                          await request('model', {
                            image,
                            endpoint,
                            prompt,
                            model,
                            provider: 'ollama',
                            token,
                            confirmed: true,
                            vision: true,
                          })
                        ).result
                      }
                      key={media.id}
                      blob={media.blob}
                      name={media.name}
                      save={download}
                    />
                  ))}
                {preview && (
                  <div className="grid gap-2">
                    <p>Check and edit the copy. Automatic replacements use local scripts and custom rules.</p>
                    <UiKit.Textarea
                      aria-label={"Vault text copy"}
                      className="border w-full p-3"
                      rows={8}
                      value={text}
                      onChange={(e) => {
                        redact(e.target.value)
                      }}
                    />
                    <Button
                      variant="outline"
                      onClick={() =>
                        run(async () => {
                          const { matches } = await request('scan', { token, content: text })
                          let masked = text
                          for (const m of matches)
                            masked = masked.replaceAll(m.text, () => '[' + m.category + ']')
                          redact(masked)
                        })
                      }
                    >
                      Replace common sensitive data
                    </Button>
                    <AiReview
                      token={token}
                      source={text}
                      apply={(replace) => redact(replace(text))}
                    />
                    <Button variant="outline" onClick={() => download(new Blob([text]), 'review-' + preview.name)}>
                      Download reviewed copy
                    </Button>
                    <Publish
                      key={preview.id}
                      token={token}
                      id={preview.id}
                      name={preview.name}
                      text={text}
                    />
                  </div>
                )}
              </div>
            </Disclosure>
          </PreferenceGroup>
          <PreferenceGroup title={"Account security"} card={false}>
            <Disclosure title={"Pair authenticator"}>
              <Button
                variant="default"
                className="w-full"
                disabled={busy}
                onClick={() => s.run('privacy.enroll')}
              >
                Generate authenticator key
              </Button>
            </Disclosure>
            <Disclosure title={"Change master password"}>
              <form
                className="grid gap-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  const form = new FormData(e.currentTarget)
                  void run(async () => {
                    if (form.get('next') !== form.get('repeat')) throw Error("Passwords do not match")
                    await request('password', {
                      token,
                      password: form.get('password'),
                      next: form.get('next'),
                      code: form.get('code'),
                    })
                    s.notice("Password changed and vault locked", 'success')
                    clear()
                  })
                }}
              >
                <Input required type="password" name="password" placeholder={"Current password"} />
                <Input required type="password" name="next" placeholder={"New password"} />
                <Input required type="password" name="repeat" placeholder={"Confirm new password"} />
                <Input name="code" placeholder={"Authentication or recovery code"} />
                <Button variant="default" disabled={busy} type="submit">
                  Save and lock
                </Button>
              </form>
            </Disclosure>
          </PreferenceGroup>
        </>
      )}
    </div>
  )
}
