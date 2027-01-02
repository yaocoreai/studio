import { layerRef, deferDialogEscape, dialogEscape } from './layers'
import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from 'react'
import { getEmbedRuntime, useTranslation } from '@studio/sdk/react'
import { AlertDialog } from 'radix-ui'
import { GlyphLoaderCircle as LoaderCircle } from './glyphs'
import { Button, Modal } from './index'
import { useLabels } from './workbench'

// A nested form may be the only component that knows a submission is pending.
export const DialogPending = createContext<((delta: number) => void) | null>(null)

type Actions = {
  confirm: ReactNode
  onCancel: () => void
  busy?: boolean
  disabled?: boolean
  destructive?: boolean
} & ({ submit: true; onConfirm?: never } | { submit?: false; onConfirm: () => void })

const actionSize = 'h-auto min-h-9 min-w-20 max-w-full whitespace-normal wrap-anywhere'

export function DialogActions({
  confirm,
  onCancel,
  busy,
  disabled,
  destructive,
  submit,
  onConfirm,
}: Actions) {
  const t = useLabels()
  const pending = useContext(DialogPending)
  useLayoutEffect(() => {
    if (!busy || !pending) return
    pending(1)
    return () => pending(-1)
  }, [busy, pending])
  return (
    <div data-dialog-actions="" className="flex flex-wrap items-stretch justify-end gap-2">
      <Button variant="outline" className={actionSize} disabled={busy} onClick={onCancel}>
        {t('Cancel')}
      </Button>
      <Button
        type={submit ? 'submit' : 'button'}
        variant={destructive ? 'danger' : 'primary'}
        className={actionSize}
        disabled={busy || disabled}
        aria-busy={!!busy}
        onClick={onConfirm}
      >
        {busy && <LoaderCircle aria-hidden className="motion-safe:animate-spin" />}
        {confirm}
      </Button>
    </div>
  )
}

export function ConfirmDialog({
  title,
  children,
  error,
  ...actions
}: Omit<Actions, 'submit' | 'onConfirm'> & {
  title: string
  children?: ReactNode
  error?: string
  onConfirm: () => void
}) {
  const translate = useTranslation()

  // Delegate only ordinary text decisions. Keep custom actions and destructive forms local.
  const delegate = getEmbedRuntime()?.state.capabilities.includes('confirm') &&
    !actions.busy && !actions.disabled && !actions.destructive && !error &&
    actions.confirm === 'Confirm' && (!children || typeof children === 'string')
  const message = delegate ? [translate(title), children].filter(Boolean).join(' — ') : ''
  const remote = delegate && message.length <= 500
  const callbacks = useRef(actions)
  callbacks.current = actions
  useLayoutEffect(() => {
    if (!remote) return
    const controller = new AbortController()
    void getEmbedRuntime()!.ui.confirm(message, controller.signal).catch(() => false).then(ok => {
      if (!controller.signal.aborted) (ok ? callbacks.current.onConfirm : callbacks.current.onCancel)()
    })
    return () => controller.abort()
  }, [remote, message])
  if (remote) return null
  return (
    <AlertDialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !actions.busy) actions.onCancel()
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="veil" />
        <AlertDialog.Content
          ref={layerRef}
          onEscapeKeyDown={deferDialogEscape}
          className="modal grid gap-4 p-5 wrap-anywhere"
          onKeyDown={(event) => {
            if (dialogEscape(event) && !actions.busy) {
              event.preventDefault()
              actions.onCancel()
            }
          }}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            ;(event.target as HTMLElement)
              .querySelector<HTMLButtonElement>('[data-dialog-actions] button')
              ?.focus()
          }}
        >
          <AlertDialog.Title className="text-base font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="min-w-0 text-sm text-muted-foreground">{children || title}</div>
          </AlertDialog.Description>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {translate(error)}
            </p>
          )}
          <DialogActions {...actions} />
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

/**
 * A modal form with a scrollable field area and persistent actions.
 * @example
 * <DialogForm title="New file" confirm="Create" onCancel={close} onSubmit={save}><Field label="Name"><Input /></Field></DialogForm>
 */
export function DialogForm({
  title,
  confirm,
  onCancel,
  onSubmit,
  children,
  extra,
  busy,
  disabled,
  error,
}: {
  title: string
  confirm: string
  onCancel: () => void
  onSubmit: () => void | Promise<void>
  children: ReactNode
  extra?: ReactNode
  busy?: boolean
  disabled?: boolean
  error?: string
}) {
  const t = useTranslation()
  return (
    <Modal
      title={title}
      open
      onOpenChange={(open) => {
        if (!open && !busy) onCancel()
      }}
    >
      <form
        data-dialog-form=""
        className="flex min-h-0 flex-col"
        onSubmit={(event) => {
          event.preventDefault()
          if (!busy && !disabled) void onSubmit()
        }}
      >
        <div className="min-h-0 overflow-y-auto px-5 pt-5 pb-2">
          <fieldset disabled={busy} className="grid min-w-0 gap-4">
            {children}
          </fieldset>
        </div>
        <div className="shrink-0 px-5 pt-3 pb-5">
          {error && (
            <p role="alert" className="mb-3 text-sm text-destructive wrap-anywhere">
              {t(error)}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-3">
            {extra && <div className="mr-auto min-w-0">{extra}</div>}
            <DialogActions
              submit
              confirm={t(confirm)}
              onCancel={onCancel}
              busy={busy}
              disabled={disabled}
            />
          </div>
        </div>
      </form>
    </Modal>
  )
}
