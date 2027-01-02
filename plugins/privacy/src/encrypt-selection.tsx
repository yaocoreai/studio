import { useData, useStudio } from '@studio/sdk/react'
import {
  InlineMessage,
  DialogActions,
  ErrorState,
  IconButton,
  LoadingState,
  Shadcn as UI,
  useLabels,
} from '@studio/ui'
import { GlyphTrash2 as Trash2 } from '@studio/ui'
import { useState } from 'react'
import { request } from './request'

export function EncryptSelection({
  target,
  token,
  close,
}: {
  target: { path: string }
  token: string
  close: () => void
}) {
  const s = useStudio()
  const t = useLabels()
  const [input, setInput] = useState<string>()
  const [history, setHistory] = useState<string[]>()
  const [open, setOpen] = useState(false)
  const [busy, wait] = useState(false)
  const [errorText, show] = useState('')
  const { data, error } = useData(
    () => request('inspectSelection', { ...target, token }),
    [target, token],
  )
  if (error || !data)
    return error ? (
      <ErrorState>{error}</ErrorState>
    ) : (
      <LoadingState>Checking selection…</LoadingState>
    )
  const recent: string[] = history ?? data.recent
  const label = input ?? recent[0] ?? t('EncryptedText')
  const items = [...new Set<string>([...recent, ...data.common])]
  const valid = /^[\p{L}\d_-]{1,20}$/u.test(label)

  async function submit(remove = false) {
    if (busy || !valid) return
    wait(true)
    show('')
    try {
      if (remove) {
        const result = await request('forgetLabel', { token, label })
        setHistory(result.recent)
        setInput(undefined)
        return
      }
      if (s.state['dirty:' + target.path]) throw Error(t('Wait for autosave, then select again'))
      const result = await request('encryptSelection', { ...target, token, label, confirmed: true })
      s.notice(
        result.remembered
          ? t('Selection encrypted')
          : t('Encrypted, but label history was not saved'),
      )
      close()
    } catch (e: any) {
      show(e.message)
    } finally {
      wait(false)
    }
  }

  return (
    <>
      <p>
        {t('Selected characters')} · {data.length}
      </p>
      <p>{t('Label')}</p>
      <div className="grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-2">
        <UI.Combobox<string>
          inline
          open={open}
          onOpenChange={setOpen}
          items={items}
          inputValue={label}
          disabled={busy}
          value={items.includes(label) ? label : null}
          onInputValueChange={(next, details) => {
            if (details.reason === 'input-change') setInput(next)
          }}
          onValueChange={(value) => value && setInput(value)}
          filter={(item, query) =>
            input === undefined ||
            items.includes(query) ||
            item.toLowerCase().includes(query.toLowerCase())
          }
        >
          <UI.ComboboxInput
            className="min-w-0 flex-1"
            aria-label={t('Label')}
            autoComplete="off"
            onFocus={(e) => e.target.select()}
          />
          {open && (
            <UI.ComboboxList className="col-span-2 row-start-2 mt-1 max-h-36 rounded-md border empty:hidden">
              {(item: string) => (
                <UI.ComboboxItem key={item} value={item}>
                  {item}
                  <small className="ml-auto">
                    {t(recent.includes(item) ? 'Recent labels' : 'Rule labels')}
                  </small>
                </UI.ComboboxItem>
              )}
            </UI.ComboboxList>
          )}
        </UI.Combobox>
        {recent.includes(label) && (
          <IconButton
            label="Remove from label history"
            disabled={busy}
            onClick={() => submit(true)}
          >
            <Trash2 />
          </IconButton>
        )}
      </div>
      {valid ? (
        <code className="block break-all">⟦privacy:{label}:…⟧</code>
      ) : (
        <InlineMessage as="p" kind="alert">{t('Use 1–20 letters, digits, underscores or hyphens.')}</InlineMessage>
      )}
      <p className="text-sm">{t('The label is public. Do not include sensitive information.')}</p>
      {errorText && <InlineMessage as="p" kind="alert">{errorText}</InlineMessage>}
      <DialogActions
        busy={busy}
        disabled={!valid}
        onCancel={close}
        onConfirm={() => submit()}
        confirm="Encrypt selected text"
      />
    </>
  )
}
