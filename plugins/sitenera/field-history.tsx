import { EmptyState, InlineMessage } from '@studio/ui'
import { useState } from 'react'
import { Button, Textarea } from '@studio/ui'
import type labels from './languages/cloud.json'

type Backup = {
  id: string
  date: string
  model: string
  kind: string
  field: string
  from: string
  to: string
}
type Row = {
  id: string
  current: unknown
  original?: unknown
  keep?: unknown
  conflict: boolean
  added: boolean
  manual: boolean
}
type Preview = {
  version: string
  current: unknown
  original: unknown
  items: Row[]
  deleted: string[]
  changed: boolean
}

export function FieldHistory({
  t,
  disabled,
  call,
}: {
  t: typeof labels.en
  disabled: boolean
  call: (
    approval?: string,
    choice?: Record<string, unknown>,
  ) => Promise<{ approval?: string; comparison?: { history: Backup[] | Preview }; siteId?: string }>
}) {
  const [approval, review] = useState('')
  const [side, choose] = useState<'online' | 'local'>('online')
  const [list, load] = useState<Backup[]>()
  const [snapshot, show] = useState<{ backup: Backup; data: Preview }>()
  const [decisions, decide] = useState<Record<string, 'keep' | 'original'>>({})
  const [edits, edit] = useState<Record<string, string>>({})
  const [accepted, accept] = useState(false)
  const [message, notice] = useState('')
  const reset = () => {
    show(undefined)
    accept(false)
    decide({})
    edit({})
    notice('')
  }
  function close() {
    reset()
    load(undefined)
    review('')
  }
  async function open(next?: typeof side, backup?: Backup) {
    reset()
    try {
      if (!next) {
        review((await call()).approval!)
        return
      }
      choose(next)
      const result = await call(approval, {
        history: backup ? 'preview' : 'list',
        side: next,
        id: backup?.id,
      })
      const data = result.comparison!.history
      if (backup && !Array.isArray(data)) show({ backup, data })
      else if (Array.isArray(data)) load(data)
      else throw Error()
    } catch {
      close()
      notice(t.historyFailed)
    }
  }
  const selection = (item: Row) =>
    item.added ? 'keep' : item.conflict ? decisions[item.id] : 'original'
  const manual = (item: Row) => selection(item) === 'keep' && item.manual
  async function restore() {
    if (!snapshot) return
    const { backup, data } = snapshot
    let choices
    try {
      choices = data.items
        .filter((item) => item.conflict || manual(item))
        .map((item) => ({
          id: item.id,
          mode: selection(item),
          ...(manual(item) && {
            value: JSON.parse(edits[item.id], (_, v) => {
              if (
                typeof v === 'number' &&
                (!Number.isFinite(v) || (Number.isInteger(v) && !Number.isSafeInteger(v)))
              )
                throw Error()
              return v
            }),
          }),
        }))
    } catch {
      notice(t.invalidValue)
      return
    }
    try {
      const result = await call(approval, {
        side,
        history: 'restore',
        backup: true,
        id: backup.id,
        version: data.version,
        decisions: choices,
        acceptDefinition: accepted,
      })
      if (!result.siteId) throw Error()
      close()
      notice(t.restored + ' · ' + t[side])
    } catch {
      notice(t.historyFailed)
    }
  }
  const title = (b: Backup) =>
    [
      new Date(b.date).toLocaleString(),
      b.model,
      b.kind === '@entry' ? t.entryField : t.moduleField,
      b.field,
      b.from + ' → ' + b.to,
    ].join(' · ')
  const data = snapshot?.data
  return (
    <section className="grid min-w-0 gap-2 break-all">
      {!approval ? (
        <Button variant="outline" wrap disabled={disabled} onClick={() => open()}>
          {t.history}
        </Button>
      ) : (
        <>
          <strong>
            {t.history}
            {list ? ' · ' + t[side] : ''}
          </strong>
          {!list && (
            <p>
              {t.historyReview} · {approval.slice(0, 12)}
            </p>
          )}
          {!snapshot ? (
            <>
              <div className="flex flex-wrap gap-2">
                {(['online', 'local'] as const).map((s) => (
                  <Button variant="outline" wrap key={s} disabled={disabled} onClick={() => open(s)}>
                    {t[s]} · {t.history}
                  </Button>
                ))}
              </div>
              {list && (
                <div className="grid max-h-64 gap-2 overflow-auto">
                  {!list.length && <EmptyState compact>{t.noHistory}</EmptyState>}
                  {list.map((b) => (
                    <div key={b.id} className="grid gap-1 border-b pb-2">
                      <span>{title(b)}</span>
                      <Button variant="outline" wrap disabled={disabled} onClick={() => open(side, b)}>
                        {t.previewRestore}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}
          {snapshot && data && (
            <>
              <strong>{title(snapshot.backup)}</strong>
              <div className="max-h-72 overflow-auto">
                <p>
                  {t.current} · {JSON.stringify(data.current)}
                </p>
                <p>
                  {t.original} · {JSON.stringify(data.original)}
                </p>
                {data.changed && (
                  <Button variant="outline" wrap disabled={disabled} onClick={() => accept(!accepted)}>
                    {accepted ? '✓ ' : ''}
                    {t.acceptDefinition}
                  </Button>
                )}
                {data.items.map((item) => (
                  <div key={item.id} className="grid min-w-0 gap-1 border-t py-2">
                    <strong>
                      {item.id}
                      {item.added ? ' · ' + t.added : item.conflict ? ' · ' + t.needsInput : ''}
                    </strong>
                    <div>
                      {t.current} · {JSON.stringify(item.current)}
                    </div>
                    {!item.added && (
                      <div>
                        {t.original} · {JSON.stringify(item.original)}
                      </div>
                    )}
                    {item.conflict && (
                      <div className="flex flex-wrap gap-2">
                        {(['keep', 'original'] as const).map((mode) => (
                          <Button
                            key={mode}
                            disabled={disabled}
                            onClick={() => decide({ ...decisions, [item.id]: mode })}
                          >
                            {decisions[item.id] === mode ? '✓ ' : ''}
                            {mode === 'keep' ? t.keepCurrent : t.useBackup}
                          </Button>
                        ))}
                      </div>
                    )}
                    {manual(item) ? (
                      <label>
                        {t.replacement}
                        <Textarea
                          disabled={disabled}
                          value={edits[item.id] ?? ''}
                          onChange={(e) => edit({ ...edits, [item.id]: e.target.value })}
                        />
                      </label>
                    ) : (
                      selection(item) && (
                        <div>
                          {t.result} ·{' '}
                          {JSON.stringify(selection(item) === 'keep' ? item.keep : item.original)}
                        </div>
                      )
                    )}
                  </div>
                ))}
                {data.deleted.length > 0 && (
                  <p>
                    {t.deleted} · {data.deleted.join(', ')}
                  </p>
                )}
              </div>
              <p>{t.backupNote}</p>
              <Button
                variant="primary" wrap
                disabled={
                  disabled ||
                  (data.changed && !accepted) ||
                  data.items.some(
                    (item) => !selection(item) || (manual(item) && !edits[item.id]?.trim()),
                  )
                }
                onClick={restore}
              >
                {t.restoreBackup} · {t[side]}
              </Button>
              <Button variant="outline" wrap disabled={disabled} onClick={reset}>
                {t.history}
              </Button>
            </>
          )}
          <Button variant="outline" wrap disabled={disabled} onClick={close}>
            {t.close}
          </Button>
        </>
      )}
      {message && <InlineMessage as="p" kind="status">{message}</InlineMessage>}
    </section>
  )
}
