import { eligible, permitted } from './comparison'
import { useEffect, useRef, useState } from 'react'
import { readTextPreview, useStudio, useData, type Item, type TextPreviewResult } from '@studio/sdk/react'
import { ActionTooltip, CodeEditor, Button, MoreMenu, LoadingState, ErrorState, useLabels } from '@studio/ui'
import { useReadStart } from './file-frame'

export function useReadingPosition(item: Item, mode: string) {
  const s = useStudio()
  const key = mode + ':' + item.path
  const positions = useRef(s.state.readingPositions)
  positions.current = s.state.readingPositions
  const initial = useRef(Number(positions.current?.[key]) || 0)
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const flush = useRef<(() => void) | undefined>(undefined)
  useEffect(
    () => () => {
      clearTimeout(pending.current)
      flush.current?.()
    },
    [key],
  )
  function record(top: number) {
    if (item.guarded || item.sourceBlob || item.toolbarInsets || item.readOnly || s.readonly) return
    initial.current = Math.round(top)
    clearTimeout(pending.current)
    flush.current = () => {
      flush.current = undefined
      const saved = Object.entries(positions.current || {})
        .filter(([k]) => k !== key)
        .slice(-99)
      s.set('readingPositions', { ...Object.fromEntries(saved), [key]: initial.current })
    }
    pending.current = setTimeout(flush.current, 300)
  }
  return { initial: initial.current, record }
}

export function useReview(item: Item, source?: TextPreviewResult, dirty = false, hidden = false) {
  const t = useLabels()
  const [target, choose] = useState<'previous' | 'disk'>()
  const [previous, remember] = useState<string>()
  const last = useRef<TextPreviewResult | undefined>(undefined)
  const enabled = eligible(item) && permitted(source) && !hidden
  useEffect(() => {
    if (!enabled) {
      last.current = undefined
      remember(undefined)
      choose(undefined)
      return
    }
    if (last.current && last.current.text !== source!.text) remember(last.current.text)
    last.current = source
  }, [enabled, source])
  useEffect(() => {
    if (!dirty && target === 'disk') choose(undefined)
  }, [dirty, target])
  const actions = [
    ...(dirty
      ? [{ title: t('Compare with disk'), run: () => choose('disk') }]
      : []),
    ...(previous !== undefined
      ? [{ title: t('Compare previous version'), run: () => choose('previous') }]
      : []),
  ]
  return {
    button: enabled && actions.length > 0 && <MoreMenu label={t('Compare files')} items={actions} />,
    panel: (draft?: () => string) =>
      enabled &&
      target && (
        <Comparison
          key={target}
          path={target === 'previous' ? undefined : item.path}
          original={previous}
          title={
            target === 'previous'
              ? t('Previous version')
              : t('Disk version')
          }
          name={dirty ? t('Draft') + ' · ' + item.path : item.path}
          value={draft?.() ?? source!.text}
          close={() => choose(undefined)}
        />
      ),
  }
}
function Comparison({
  path,
  original,
  title,
  name,
  value,
  close,
}: {
  path?: string
  original?: string
  title: string
  name: string
  value: string
  close: () => void
}) {
  const s = useStudio()
  const t = useLabels()
  const [version, refresh] = useState(0)
  const ready = useReadStart(
    { path: path ?? '' },
    (events) => {
      if (events.some((e) => e.type === 'reset' || e.path === path)) refresh((v) => v + 1)
    },
    !!path,
  )
  const { data, error } = useData(
    async (signal) => (path && ready ? readTextPreview(s.api, { path }, { signal }) : undefined),
    [path, ready, version],
  )
  const before = path ? data?.text : original
  return (
    <div
      className="absolute inset-0 z-10 flex flex-col bg-background"
      role="region"
      aria-label={t('Compare files')}
    >
      <div className="bar text-sm">
        <ActionTooltip label={title}>
          <span className="min-w-0 flex-1 truncate">
            {title}
          </span>
        </ActionTooltip>
        <ActionTooltip label={name}>
          <span className="min-w-0 flex-1 truncate">
            {name}
          </span>
        </ActionTooltip>
        <Button onClick={close}>{t('Close')}</Button>
      </div>
      {error || (data && !permitted(data)) || value.length > 512000 ? (
        <ErrorState>
          {error || t('Only short, unprotected text can be compared')}
        </ErrorState>
      ) : before === undefined ? (
        <LoadingState>{t('Loading…')}</LoadingState>
      ) : (
        <CodeEditor original={before} language="plaintext" value={value} locked update={() => {}} />
      )}
    </div>
  )
}
