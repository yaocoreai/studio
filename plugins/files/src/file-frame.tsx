import { SelectField } from '@studio/ui'
import { returnViewResult } from '@studio/sdk/react'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  useViewRetention,
  watchFiles,
  type Change,
  type TextPreviewResult,
  useExtensionActions,
  Slot,
  useStudio,
  type Item,
} from '@studio/sdk/react'
import { GlyphEye as Eye, GlyphPencil as Pencil } from '@studio/ui'
import {
  ResourceStatus,
  ActionTooltip,
  InlineMessage,
  IconButton,
  Toolbar,
  useLabels,
} from '@studio/ui'

// Subscribe first. The initial reset doubles as the first load, with a
// bounded fallback for slow scans, unavailable watches and already-live streams.
export function useReadStart(
  item: Pick<Item, 'path' | 'sourceBlob'>,
  onChange: (batch: Change[]) => void,
  enabled = true,
) {
  const [ready, setReady] = useState(false)
  const latest = useRef(onChange)
  latest.current = onChange
  useEffect(() => {
    if (!enabled || item.sourceBlob) return
    let started = false
    function start() {
      started = true
      setReady(true)
    }
    const timer = setTimeout(start, 24)
    const stop = watchFiles((batch) => {
      if (!started) {
        clearTimeout(timer)
        start()
      } else latest.current(batch)
    }, { paths: [item.path] })
    return () => {
      clearTimeout(timer)
      stop()
      setReady(false)
    }
  }, [item.path, item.sourceBlob, enabled])
  return enabled && (ready || !!item.sourceBlob)
}

export function useFileRetention(item: Item, source: Pick<TextPreviewResult, 'protectedFields' | 'readOnlyReason'> | undefined, allowed: boolean) {
  useViewRetention(
    !!(
      allowed &&
      source &&
      !item.guarded &&
      !item.sourceBlob &&
      !source.protectedFields &&
      !source.readOnlyReason
    ),
  )
}

const PreviewAction = createContext<(() => void) | undefined>(undefined)
export const usePreviewAction = () => useContext(PreviewAction)

export function sourceEditor(s: ReturnType<typeof useStudio>, item: Item) {
  const result = s.registry.resolve('resource.views', { item }, s.config.slotAssociations)
  const eligible = (row: any) => row?.role === 'editor' && row.viewerCapabilities?.edit &&
    row.viewerCapabilities?.embed !== false && row.view
  return eligible(result.preferred) ? result.preferred : result.choices.find(eligible)
}

export function EditSourceButton({
  item,
  onClick,
  disabled,
}: {
  item: Item
  onClick: () => void
  disabled?: boolean
}) {
  const s = useStudio()
  if (s.readonly || item.readOnly || item.sourceBlob || item.guarded || !sourceEditor(s,item)) return null
  return (
    <IconButton
      label={'Edit'}
      onClick={onClick}
      disabled={disabled || !!s.state['dirty:' + item.path]}
    >
      <Pencil />
    </IconButton>
  )
}

export function SourceView({ item, back }: { item: Item; back: () => void }) {
  const s = useStudio()
  const editor = sourceEditor(s,item)
  const preview = (
    <IconButton label={'Preview'} disabled={!!s.state['dirty:' + item.path]} onClick={back}>
      <Eye />
    </IconButton>
  )
  if (!editor) return preview
  return (
    <PreviewAction.Provider value={back}>
      <Slot
        name="resource.views"
        select={editor.id}
        selectOwner={editor.owner}
        onViewResult={(value:unknown)=>{
          if (s.state['dirty:'+item.path]) return
          if (value === 'return-to-preview') back()
          else if (item.presentationContext?.selector?.options.some(o=>o.value===value)) returnViewResult(value)
        }}
        item={{ ...item, viewer: undefined, viewerOwner: undefined }}
      >
        {preview}
      </Slot>
    </PreviewAction.Provider>
  )
}

export function useTextStats(text?: string, reset = 0, snapshot?: () => string, editable = false) {
  const worker = useRef<Worker | null>(null)
  const [counts, set] = useState<{ bytes: number; characters: number }>()
  useEffect(() => {
    if (text === undefined) return
    const task = new Worker('/stats.js', { type: 'module' })
    worker.current = task
    task.onmessage = ({ data }) => {
      set(data)
      if (!editable) task.terminate()
    }
    task.postMessage(snapshot?.() ?? text)
    return () => {
      worker.current = null
      task.terminate()
    }
  }, [text, reset, editable])
  return {
    counts: text === undefined ? undefined : counts,
    apply: (changes: unknown) => worker.current?.postMessage(changes),
  }
}

type Props = {
  chooseOption?: (value: string) => void
  item: Item
  kind: string
  tools: ReactNode
  children: ReactNode
  text?: string
  counts?: { bytes: number; characters: number }
  editor?: {
    revision: string
    dirty?: boolean
    selection?: { start: number; end: number }
  }
  selectionUri?: string
  status?: ReactNode
  leading?: ReactNode
  busy?: boolean
  suspended?: boolean
  readOnlyReason?: string
  bytes?: number
}

export function FileFrame({
  chooseOption,
  item,
  kind,
  tools,
  children,
  text,
  counts,
  bytes,
  busy,
  suspended,
  readOnlyReason,
  editor,
  selectionUri,
  status,
  leading,
}: Props) {
  const s = useStudio()
  const t = useLabels()
  const measured = useTextStats(item.sourceBlob ? undefined : text).counts
  const stats = counts ?? measured ?? { bytes, characters: undefined }
  const actions = useExtensionActions()
  const reveal = () =>
    actions
      .run({contract:'resource.reveal',version:1}, { path: item.path })
      .catch((e) => s.notice(e.message, 'error'))
  // Never forward a decrypted Blob or draft to a contributed view.
  const presentation = item.presentationContext
  const selector = presentation?.selector
  const context = { item, kind, details: { kind, ...stats } }
  return (
    <div className="column" aria-busy={busy}>
      {!suspended && (
        <div
          className={item.toolbarInsets ? 'bar select-none' : 'bar pl-[9px]!'}
          style={
            item.toolbarInsets && {
              paddingLeft: item.toolbarInsets.left,
              paddingRight: item.toolbarInsets.right,
            }
          }
        >
          <ActionTooltip label={item.name}>
            <b className={item.toolbarInsets ? 'min-w-0 truncate' : 'min-w-0 truncate pl-0!'}>
              {presentation?.title || item.name}
            </b>
          </ActionTooltip>
          <Toolbar className="min-w-0 max-w-[80%] shrink-0 overflow-x-auto [&_button:disabled]:pointer-events-auto">
            {selector && <SelectField label={selector.label} items={selector.options}
              value={selector.value} onValueChange={chooseOption ?? returnViewResult} />}
            {leading}
            <Slot name="file.toolbar" {...context} editor={editor} editing={!!editor} />
            {tools}
          </Toolbar>
        </div>
      )}
      {children}
      {!suspended && (
        <footer className="flex min-w-0 shrink-0 border-t px-3 py-1">
          <ResourceStatus item={item} reveal={reveal} selectionUri={selectionUri}>
            {status}
            {item.readOnly && !readOnlyReason && <span>{t('Read only')}</span>}
            {readOnlyReason && (
              <InlineMessage as="span" kind="status">
                {readOnlyReason}
              </InlineMessage>
            )}
            <Slot name="file.status" {...context} />
            {stats.characters !== undefined && (
              <span>
                {stats.characters} {t('characters')}
              </span>
            )}
            {stats.bytes !== undefined && <span>{stats.bytes.toLocaleString()} B</span>}
            <span>{item.ext?.slice(1).toUpperCase() || kind}</span>
          </ResourceStatus>
        </footer>
      )}
    </div>
  )
}
