import { useEffect, useState } from 'react'
import { useCommand, useStudio, useTranslation } from '@studio/sdk'
import { Button, DialogForm, SelectField } from '@studio/ui'

type Request = {
  id: string
  targets: string[]
  initial: string
  removable: boolean
  busy: boolean
  disabled: boolean
  error: string
}
type Reply = { target: string; remove: boolean }

// Keep the revision, source text and file operation in the originating page.
export function HotspotPrompt({
  onCancel,
  onSave,
  ...options
}: Omit<Request, 'id'> & {
  onCancel: () => void
  onSave: (target: string, remove: boolean) => void
}) {
  const { run } = useStudio()
  const [id] = useState(() => crypto.randomUUID())
  useCommand('ux.hotspot.reply.' + id, (reply: Reply | null) => {
    if (options.busy) return
    if (!reply) onCancel()
    else if (!options.disabled && (!reply.remove || options.removable))
      onSave(reply.target, reply.remove)
  })
  const payload = JSON.stringify(options)
  useEffect(() => {
    run('ux.hotspot', { ...JSON.parse(payload), id })
  }, [run, id, payload])
  useEffect(
    () => () => {
      run('ux.hotspot', { id })
    },
    [run, id],
  )
  return null
}

export function HotspotHost() {
  const [request, set] = useState<Request>()
  useCommand('ux.hotspot', (next: Request) => {
    if (!next.targets) set((old) => (old?.id === next.id ? undefined : old))
    else set(next)
  })
  return request ? <HotspotDialog key={request.id} {...request} /> : null
}

function HotspotDialog({ id, initial, targets, removable, busy, disabled, error }: Request) {
  const { run } = useStudio(),
    t = useTranslation()
  const [target, select] = useState(initial)
  function reply(result: Reply | null) {
    run('ux.hotspot.reply.' + id, result)
  }
  return (
    <DialogForm
      title="Target page"
      confirm="Save"
      onCancel={() => reply(null)}
      onSubmit={() => reply({ target, remove: false })}
      extra={
        removable ? (
          <Button
            type="button"
            disabled={busy || disabled}
            variant="danger"
            onClick={() => reply({ target, remove: true })}
          >
            {t('Delete')}
          </Button>
        ) : undefined
      }
      busy={busy}
      disabled={disabled || !targets.includes(target)}
      error={error}
    >
      <SelectField
        label="Target page"
        items={targets.map((value) => ({ value, label: value }))}
        value={target}
        onValueChange={select}
      />
    </DialogForm>
  )
}
