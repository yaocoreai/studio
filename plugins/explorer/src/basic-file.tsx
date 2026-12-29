import { useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  readTextPreview,
  watchFiles,
  useStudio,
  fileSystem,
  type TextPreviewResult,
  type Item,
} from '@studio/sdk'
import { ResourceStatus, ActionTooltip, Button, EmptyState, FileIcon, LoadingState, Spinner, Textarea, useLabels } from '@studio/ui'

export function BasicFile({ item }: { item: Item }) {
  const studio = useStudio()
  const t = useLabels()
  const [data, load] = useState<TextPreviewResult>()
  const [error, fail] = useState('')
  const [owner] = useState(() => crypto.randomUUID())
  const key = 'dirty:' + item.path
  const [draft, edit] = useState<string>()
  const [saving, busy] = useState(false)
  const generation = useRef(0)
  const canRefresh = useEffectEvent((changed: boolean) => {
    if (draft === undefined && !saving) return true
    if (changed && !saving) studio.notice(t('File changed on disk. Draft preserved.'), 'warning')
    return false
  })
  useEffect(() => {
    let pending: AbortController | undefined
    function refresh() {
      pending?.abort()
      pending = new AbortController()
      const { signal } = pending
      // Never move the draft's base revision forward when an older read completes.
      const version = generation.current
      readTextPreview(studio.api, item, { signal }).then(
        (source) => {
          if (signal.aborted || generation.current !== version) return
          fail('')
          load(source)
        },
        (e) => {
          if (signal.aborted || generation.current !== version) return
          load(undefined)
          fail(e.message)
        },
      )
    }
    const stop =
      !item.sourceBlob &&
      watchFiles((events) => {
        const changed = events.some((e) => e.path === item.path)
        if ((changed || events.some((e) => e.type === 'reset')) && canRefresh(changed)) refresh()
      })
    refresh()
    return () => {
      if (stop) stop()
      pending?.abort()
      generation.current++
    }
  }, [item.path, item.sourceBlob])
  const locked = !!(
    studio.readonly ||
    item.readOnly ||
    item.guarded ||
    item.sourceBlob ||
    !data?.editableText ||
    !data.revision ||
    data.preview ||
    (studio.state[key] && studio.state[key] !== owner)
  )
  async function save() {
    if (locked || saving || !data || data.preview || draft === undefined) return
    const version = generation.current
    busy(true)
    try {
      const result = await fileSystem(studio).write(item.path, draft, data.revision)
      load({ ...data, ...result, text: result.text ?? draft })
      if (generation.current === version) {
        edit(undefined)
        studio.set(key, false)
        studio.notice(t('File saved'), 'success')
      }
    } catch (e) {
      studio.notice((e as Error).message, 'error')
    } finally {
      busy(false)
    }
  }
  if (error)
    return (
      <EmptyState title={item.name} icon={<FileIcon item={item} size={32} />}>
        {error}
      </EmptyState>
    )
  if (!data) return <LoadingState>{t('Loading…')}</LoadingState>
  return (
    <div className="column min-w-0">
      <div className="bar">
        <ActionTooltip label={item.path}>
          <span className="min-w-0 grow truncate">
            {item.name}
          </span>
        </ActionTooltip>
        {locked ? (
          <small>
            {data.readOnlyReason ||
              t(data.preview ? 'Read-only · Partial preview' : 'Read-only · Preview')}
          </small>
        ) : (
          <Button disabled={saving || draft === undefined} onClick={save}>
            {t('Save')}
          </Button>
        )}
      </div>
      <Textarea
        className="min-h-0 grow resize-none font-mono"
        aria-label={t('Text content')}
        spellCheck={false}
        readOnly={locked}
        value={draft ?? data.text}
        onChange={(event) => {
          if (locked) return
          if (draft === undefined) studio.set(key, owner)
          generation.current++
          edit(event.currentTarget.value)
        }}
      />
      <footer className="flex shrink-0 border-t px-3 py-1">
        <ResourceStatus item={item}>
          {saving ? <span className="inline-flex items-center gap-1"><Spinner label={t('Saving…')} /><span aria-hidden>{t('Saving…')}</span></span> : draft !== undefined ? t('Unsaved') : locked ? t('Read only') : ''}
          <span>{item.ext.slice(1).toUpperCase()}</span>
        </ResourceStatus>
      </footer>
    </div>
  )
}
