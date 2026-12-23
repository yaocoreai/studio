import { useEffect, useRef, useState } from 'react'
import { ConfirmDialog, DialogActions } from './dialog-actions'
import {
  useCommand,
  useExtensionActions,
  usePublicAction,
  useStudio,
  useTranslation,
} from '@studio/sdk'
import { Input, Modal, SelectField } from './index'

type Prompt = {
  title: string
  message?: string
  confirm: string
  input?: { label: string; placeholder: string; value?: string }
  select?: { label: string; items: { value: string; label: string }[] }
  disabled?: boolean
  preview?: { label: string; before: string; after: string }[]
  destructive?: boolean
  busy?: boolean
  error?: string
}
type Result = { value: string; choice: string }

// Only pass display-safe values. Never forward protected content. The caller owns the operation.
type PromptProps = Prompt & {
  onError?: (error: Error) => void
  onCancel: () => void
  onConfirm: (result: Result) => void
}

export function GlobalPrompt(props: PromptProps) {
  return <PromptRequest {...props} external={false} />
}

// Internal only. Open the exact URL displayed by the layout while the confirmation
// click still has user activation, even if the original document click has expired.
export function ExternalLinkPrompt({ url, close }: { url: string; close: () => void }) {
  return (
    <PromptRequest
      external
      title="Open"
      confirm="Open"
      message={url}
      onCancel={close}
      onConfirm={close}
    />
  )
}

function PromptRequest({
  onCancel,
  onConfirm,
  onError,
  external,
  ...options
}: PromptProps & { external: boolean }) {
  const { run, commandBridge } = useStudio()
  const actions = useExtensionActions()
  const callbacks = useRef({ onConfirm, onCancel, onError, actions })
  callbacks.current = { onConfirm, onCancel, onError, actions }
  const [id] = useState(() => crypto.randomUUID())
  useCommand('prompt.reply.' + id, (result: Result | null) => {
    if (!commandBridge || options.busy) return
    if (!result) onCancel()
    else if (!options.disabled) onConfirm(result)
  })
  const payload = JSON.stringify(options)
  useEffect(() => {
    const { busy, disabled, ...input } = JSON.parse(payload)
    if (commandBridge) {
      run('layout.prompt', { id, options: JSON.parse(payload), external })
      return
    }
    if (busy || disabled) return
    const controller = new AbortController()
    const { signal } = controller
    const request = callbacks.current.actions.run('layout.show-prompt', input, { signal })
    request.then(
      (result: unknown) => {
        if (signal.aborted) return
        const { confirmed, value, choice } = result as Result & { confirmed: boolean }
        if (confirmed) callbacks.current.onConfirm({ value, choice })
        else callbacks.current.onCancel()
      },
      (error: Error) => {
        if (signal.aborted) return
        const { onCancel, onError } = callbacks.current
        if (onError) onError(error)
        else onCancel()
      },
    )
    return () => controller.abort()
  }, [run, id, payload, commandBridge, external])
  useEffect(
    () => () => {
      if (commandBridge) run('layout.prompt', { id })
    },
    [run, id, commandBridge],
  )
  return null
}

type Entry = {
  id: string
  external?: boolean
  options: Prompt
  finish?: (result: Result | null) => void
}

export function PromptHost({ action = 'layout.show-prompt' }: { action?: string } = {}) {
  const { run } = useStudio()
  const t = useTranslation()
  const [queue, set] = useState<Entry[]>([])
  const pending = useRef(new Map<string, () => void>())
  useEffect(
    () => () => {
      for (const close of pending.current.values()) close()
    },
    [],
  )
  usePublicAction(action, (input: Prompt, caller, signal) => {
    // The action schema rejects arbitrary fields. Restrict the remaining UI surface too.
    const { title, confirm, input: field, select, preview } = input
    if (
      signal.aborted ||
      pending.current.has(caller) ||
      !title.trim() ||
      !confirm.trim() ||
      title.length > 120 ||
      confirm.length > 60 ||
      JSON.stringify(input).length > 65536 ||
      (preview && (!preview.length || preview.length > 100 || field || select)) ||
      (select &&
        (!select.items.length ||
          select.items.length > 100 ||
          select.items.some((item) => !item.value.trim() || !item.label.trim()) ||
          new Set(select.items.map((item) => item.value)).size !== select.items.length))
    )
      throw Error('Invalid or duplicate prompt')
    const id = crypto.randomUUID()
    const options = { ...input, title: caller + ' · ' + title }
    return new Promise((resolve) => {
      const cancel = () => finish(null)
      const timer = window.setTimeout(cancel, 60000)
      function finish(result: Result | null) {
        if (pending.current.get(caller) !== cancel) return
        pending.current.delete(caller)
        clearTimeout(timer)
        signal.removeEventListener('abort', cancel)
        set((old) => old.filter((entry) => entry.id !== id))
        resolve({ confirmed: !!result, value: result?.value ?? '', choice: result?.choice ?? '' })
      }
      pending.current.set(caller, cancel)
      signal.addEventListener('abort', cancel, { once: true })
      set((old) => [...old, { id, options, finish }])
    })
  })
  const current = queue[0]
  useCommand('layout.prompt', ({ id, options, external }) => {
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) return
    set((old) => {
      if (!options) return old.filter((entry) => entry.id !== id)
      if (external === true) {
        const url = options.message
        if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || !URL.canParse(url)) return old
        const parsed = new URL(url)
        if (parsed.href !== url || parsed.username || parsed.password) return old
        options = { title: 'Open', confirm: 'Open', message: url }
      }
      const next = { id, options, external: external === true }
      return old.some((entry) => entry.id === id)
        ? old.map((entry) => (entry.id === id ? next : entry))
        : [...old, next]
    })
  })
  if (!current) return null
  const {
    id,
    options: { title, message, confirm, input, select, busy, disabled, preview, error },
  } = current
  const reply = (result: Result | null) => {
    if (busy || (result && disabled)) return
    if (result && current.external && message && navigator.userActivation.isActive)
      window.open(message, '_blank', 'noopener,noreferrer')
    if (current.finish) current.finish(result)
    else run('prompt.reply.' + id, result)
  }
  if (preview)
    return (
      <Modal key={id} title={title} open onOpenChange={(open) => !open && reply(null)} wide>
        <div data-change-preview="" className="min-h-0 overflow-auto p-5 space-y-4">
          {preview.map(({ label, before, after }, index) => (
            <section key={index} className="min-w-0 space-y-2">
              <h3 className="text-sm font-medium wrap-anywhere">{label}</h3>
              <div className="overflow-hidden rounded-md border font-mono text-sm whitespace-pre-wrap wrap-anywhere">
                {before && <del className="block bg-destructive/10 p-3">− {before}</del>}
                {after && <ins className="block bg-emerald-500/10 p-3 no-underline">+ {after}</ins>}
              </div>
            </section>
          ))}
        </div>
        <div className="shrink-0 border-t p-4">
          {message && <p className="mb-3 text-sm text-muted-foreground wrap-anywhere">{message}</p>}
          {error && (
            <p className="text-destructive wrap-anywhere" role="alert">
              {error}
            </p>
          )}
          <DialogActions
            destructive={current.options.destructive}
            confirm={confirm}
            disabled={disabled}
            busy={busy}
            onCancel={() => reply(null)}
            onConfirm={() => reply({ value: '', choice: '' })}
          />
        </div>
      </Modal>
    )
  if (!input && !select)
    return (
      <ConfirmDialog
        key={id}
        title={t(title)}
        confirm={t(confirm)}
        busy={busy}
        disabled={disabled}
        error={error}
        destructive={current.options.destructive}
        onCancel={() => reply(null)}
        onConfirm={() => reply({ value: '', choice: '' })}
      >
        {message}
      </ConfirmDialog>
    )
  return (
    <Modal
      key={id}
      open
      title={title}
      onOpenChange={(v) => {
        if (!v) reply(null)
      }}
    >
      <form
        className="grid gap-4 p-5"
        onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          reply({
            value: String(form.get('value') ?? ''),
            choice: String(form.get('choice') ?? ''),
          })
        }}
      >
        {message && <p className="wrap-anywhere">{message}</p>}
        {select && (
          <div className="grid gap-2">
            <span className="text-sm font-medium wrap-anywhere">{t(select.label)}</span>
            <SelectField
              label={select.label}
              name="choice"
              className="w-full"
              items={select.items}
              defaultValue={select.items[0]?.value}
            />
          </div>
        )}
        {input && (
          <label className="grid gap-2 min-w-0">
            <span className="text-sm font-medium wrap-anywhere">{t(input.label)}</span>
            <Input
              name="value"
              aria-label={input.label}
              placeholder={input.placeholder}
              defaultValue={input.value}
              required
            />
          </label>
        )}
        {error && (
          <small className="text-destructive wrap-anywhere" role="alert">
            {error}
          </small>
        )}
        <DialogActions
          destructive={current.options.destructive}
          submit
          disabled={disabled}
          confirm={confirm}
          busy={busy}
          onCancel={() => reply(null)}
        />
      </form>
    </Modal>
  )
}
