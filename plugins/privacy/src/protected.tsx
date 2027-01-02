import { useState, useEffect } from 'react'
import { Slot, useData, useStudio, watchFiles, type Item } from '@studio/sdk/react'
import { InlineMessage, Disclosure, Button, Input, EmptyState, LoadingState, ErrorState } from '@studio/ui'
import { GlyphLockKeyhole as LockKeyhole } from '@studio/ui'
import { request } from './request'
import { deadline, useAccess, lockAccess } from './access'
import { Vault } from './vault'

export function Publish({
  id,
  name,
  token,
  text,
}: {
  id: string
  name: string
  token: string
  text?: string
}) {
  const { notice } = useStudio()
  const [path, change] = useState(name + '.studio-ref'),
    [message, show] = useState(''),
    [busy, wait] = useState(false)
  return (
    <Disclosure title={text === undefined ? "Add protected file" : "Publish redacted preview"}>
      <div className="grid gap-2 py-2">
        <small>
          Enter a new absolute or relative path in an existing folder. Existing files cannot be overwritten.
          {text === undefined
            ? "Show only the encrypted status when locked."
            : "Anyone can read this copy while locked. The preview is stored in plaintext. Check it first."}
          The source file will be kept.
        </small>
        <Input value={path} aria-label={"Protected file path"} onChange={(e) => change(e.target.value)} />
        <Button
          variant="outline"
          disabled={busy || !path.endsWith('.studio-ref') || (text !== undefined && !text.trim())}
          onClick={async () => {
            wait(true)
            show('')
            try {
              await request('publish', { token, id, path, preview: text, confirmed: true })
              notice("Published · " + path, 'success')
            } catch (e: any) {
              show(e.message)
              notice(e.message || "Operation failed", 'error')
            } finally {
              wait(false)
            }
          }}
        >
          {text === undefined ? "Show encrypted status only" : "Publish redacted copy"}
        </Button>
        {message && <InlineMessage as="small" kind="status">{message}</InlineMessage>}
      </div>
    </Disclosure>
  )
}

export function Protected({ item, requestedViewer }: { item: Item; requestedViewer?: string }) {
  const access = useAccess()
  const [version, bump] = useState(0)
  useEffect(
    () =>
      watchFiles((events) => {
        if (events.some((e) => e.path === item.path || e.type === 'reset')) bump((v) => v + 1)
      }),
    [item.path],
  )
  return (
    <Gate
      key={JSON.stringify([item.path, access?.id, version])}
      item={item}
      token={access?.token}
      expiresAt={access?.expiresAt}
      viewer={requestedViewer}
    />
  )
}
function Gate({
  item,
  token,
  expiresAt,
  viewer,
}: {
  item: Item
  token?: string
  expiresAt?: number
  viewer?: string
}) {
  const [prompt, ask] = useState(false)
  const s = useStudio()
  const { data, error } = useData(async () => {
    const ref = await request('reference', { path: item.path })
    if (!token) return { preview: ref.preview, original: null }
    const name = ref.sealed ? item.name : (await request('describe', { id: ref.id, token })).name
    const sourceBlob: Blob = ref.sealed
      ? await request('readSealed', { path: item.path, token })
      : await request('read', { id: ref.id, token })
    const ext = name.includes('.') ? '.' + name.split('.').pop().toLowerCase() : ''
    return {
      preview: '',
      original: {
        path: item.path,
        dir: false,
        readOnly: true,
        readOnlyReason: "Read-only · Decrypted preview",
        sourceBlob,
        name,
        ext,
      },
    }
  }, [item.path, token])
  if (error)
    return (
      <ErrorState action={token && <Button variant="outline" onClick={() => lockAccess(token)}>Lock</Button>}>
        {error}
      </ErrorState>
    )
  if (!data) return <LoadingState>Checking access…</LoadingState>
  if (data.original && expiresAt !== undefined) {
    return (
      <div className="column">
        <div className="bar">
          <small>Read-only original · {deadline(expiresAt)}</small>
          <Button variant="outline" onClick={() => lockAccess(token)}>Lock now</Button>
        </div>
        <Slot name="resource.views" first item={data.original} select={viewer}>
          <EmptyState>No file viewer available for this format</EmptyState>
        </Slot>
      </div>
    )
  }
  return (
    <div className="scroll p-5">
      <div className="flex flex-wrap items-center gap-3">
        <LockKeyhole size={19} />
        <b>{data.preview ? "Redacted preview" : "Encrypted"}</b>
        {!s.readonly && (
          <Button variant="primary" onClick={() => ask(!prompt)}>
            {prompt ? "Cancel" : "Unlock to view original"}
          </Button>
        )}
      </div>
      <p className="py-2 text-sm">Verify the master password and key to unlock this folder.</p>
      {prompt && (
        <div className="max-w-lg">
          <Vault unlockOnly />
        </div>
      )}
      {data.preview && (
        <pre className="whitespace-pre-wrap break-words border-t py-4">{data.preview}</pre>
      )}
    </div>
  )
}
