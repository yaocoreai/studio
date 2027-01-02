import { currentText } from '@studio/sdk/react'
import { GlyphScanText as ScanText, GlyphLockKeyhole as LockKeyhole, GlyphLockKeyholeOpen as LockKeyholeOpen, GlyphTrash2 as Trash2 } from '@studio/ui'
import { useEffect, useState } from 'react'
import { useCommand, useData, useStudio, type Item } from '@studio/sdk/react'
import {
  InlineMessage,
  DialogActions,
  Modal,
  IconButton,
  Button,
  useLabels,
  LoadingState,
  ErrorState,
} from '@studio/ui'
import { AiReview } from './ai'
import { useAccess } from './access'
import { request } from './request'
import { EncryptSelection } from './encrypt-selection'
import { Vault } from './vault'

export type ProjectContext = { path: string; type: string; owner: string }
type Range = { start: number; end: number }
type Target = { project?: ProjectContext; path: string; revision?: string; selection?: Range; reveal: boolean; manual?: boolean }
export function SelectionTool({
  item,
  editor,
  reveal,
  manual,
}: {
  item: Item
  editor: { revision: string; selection?: Range }
  reveal: boolean
  manual?: boolean
}) {
  const s = useStudio()
  const t = useLabels()
  return (
    <IconButton
      label={reveal ? "Decrypt selection" : manual ? "Encrypt selected text" : "Redact selection"}
      onClick={() => {
        if (!editor?.selection) {
          s.notice(
            t(
              'Select text and wait for any edits to save',
            ),
          )
          return
        }
        s.run('privacy.selection', { path: item.path, ...editor, reveal, manual })
      }}
    >
      {reveal ? <LockKeyholeOpen /> : manual ? <LockKeyhole /> : <ScanText />}
    </IconButton>
  )
}

export function SelectionDialog() {
  const [target, set] = useState<Target>()
  const access = useAccess()
  useCommand('privacy.selection', (next: Target) => {
    if (next?.selection && typeof next.path === 'string' && typeof next.revision === 'string')
      set(next)
  })
  if (!target) return null
  const Content = target.manual && !target.reveal ? EncryptSelection : Review
  return (
    <Modal
      open
      title={target.reveal ? "Decrypt selection" : target.manual ? "Encrypt selected text" : "Redact selection"}
      onOpenChange={(open) => {
        if (!open) set(undefined)
      }}
    >
      <div className="scroll space-y-3 p-5">
        <p className="break-all">{target.path}</p>
        {access ? (
          <Content
            key={JSON.stringify(target) + access.id}
            target={target}
            token={access.token}
            close={() => set(undefined)}
          />
        ) : (
          <Vault />
        )}
      </div>
    </Modal>
  )
}

export function Review({
  target,
  token,
  close,
}: {
  target: Target
  token: string
  close: () => void
}) {
  const s = useStudio()
  const [extra, select] = useState<{ label: string; value: string }[]>([])
  const [message, show] = useState('')
  const [busy, wait] = useState(false)
  const [excluded, omit] = useState<number[]>([])
  const [original, display] = useState<string>()
  const { data, error } = useData(async () => {
    const response = await request('previewFields', { ...target, token, extra })
    const unmatched = target.selection && !target.reveal && response.count === 0
    const keepOpen = unmatched && (await request('modelSettings', { token })).aiEnabled
    return { ...response, extra, unmatched, keepOpen }
  }, [token, target.path, target.revision, target.selection, target.reveal, extra])
  const t = useLabels()
  useEffect(() => {
    if (!data?.unmatched || data.extra !== extra) return
    s.notice(t('No sensitive text found in the selection'))
    if (!data.keepOpen) close()
  }, [data])
  if (error || !data)
    return error ? <ErrorState>{error}</ErrorState> : <LoadingState>Checking selection…</LoadingState>
  if (original !== undefined)
    return (
      <>
        <pre className="max-h-48 overflow-auto rounded-md bg-muted p-3 whitespace-pre-wrap break-all">
          {original}
        </pre>
        <small>Temporary view only. The saved file and AI input stay redacted.</small>
        <div className="flex justify-end">
          <Button variant="primary" onClick={close}>Done</Button>
        </div>
      </>
    )
  const current = data.extra === extra
  const count = data.count - excluded.length
  const scope = currentText(target.selection ? "Selection" : "Files")
  async function confirm() {
    if (!current || !count || busy) return
    wait(true)
    try {
      if (s.state['dirty:' + target.path]) throw Error("Wait for autosave, then select again")
      const result = await request(target.reveal ? 'revealFields' : 'protectFields', {
        ...target,
        token,
        extra,
        count,
        revision: data.revision,
        review: data.review,
        excluded,
        confirmed: true,
      })
      if (target.reveal) display(result.text)
      else {
        s.notice("Encrypted " + result.count + " fields", 'success')
        close()
      }
    } catch (e: any) {
      show(e.message)
      s.notice(e.message || "Operation failed", 'error')
    } finally {
      wait(false)
    }
  }
  return (
    <>
      {!current ? (
        <LoadingState compact>Checking selection…</LoadingState>
      ) : (
        <InlineMessage as="p" kind="status">
          {target.reveal
            ? count
              ? "Found " + count + " redacted passages. Decrypt temporarily?"
              : "No redacted text in selection."
            : count
              ? "Found " + count + " sensitive passages. Encrypt and redact?"
              : excluded.length
                ? "All matches removed. The file will stay unchanged."
                : scope + " contains no detected sensitive text."}
        </InlineMessage>
      )}
      <small>
        {target.reveal
          ? "The original is visible only here and will not be saved."
          : "Only listed items are processed. Removed items remain in plaintext. Source text and rules are not deleted."}
      </small>
      {!target.reveal && (
        <>
          {!!data.matches.length && (
            <div className="grid gap-2">
              <div className="flex items-center justify-between text-sm">
                <strong>Text to redact ({count}）</strong>
                {!!excluded.length && (
                  <Button variant="outline" disabled={busy} onClick={() => omit([])}>
                    Restore all
                  </Button>
                )}
              </div>
              <ol
                className="max-h-56 divide-y overflow-auto rounded-md border px-3"
                aria-label={"Text to redact"}
              >
                {data.matches.map((hit: { label: string; value: string }, index: number) =>
                  excluded.includes(index) ? null : (
                    <li key={index} className="flex min-w-0 items-center gap-2 py-2 text-sm">
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {index + 1} · {hit.label}
                      </span>
                      <span className="min-w-0 flex-1 whitespace-pre-wrap break-all">
                        {hit.value}
                      </span>
                      <IconButton
                        label={"Remove match " + (index + 1)}
                        disabled={busy || !current}
                        onClick={() => omit((prev) => [...prev, index])}
                      >
                        <Trash2 />
                      </IconButton>
                    </li>
                  ),
                )}
              </ol>
            </div>
          )}
          <AiReview
            path={target.selection ? undefined : target.path}
            token={token}
            source={data.text}
            apply={() => {}}
            onSelection={(rows) => {
              if (JSON.stringify(rows) === JSON.stringify(extra)) return
              if (excluded.length) show("Detection scope changed. Review the list again.")
              omit([])
              select(rows)
            }}
            scanned
          />
        </>
      )}
      {message && <InlineMessage as="p" kind="alert">{message}</InlineMessage>}
      <DialogActions
        busy={busy}
        disabled={!current || !count}
        onCancel={close}
        onConfirm={confirm}
        confirm={target.reveal ? "Confirm decryption" : target.selection ? "Confirm redaction" : "Redact and save"}
      />
    </>
  )
}
