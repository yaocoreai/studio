import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  useViewRetention,
  watchFiles,
  type Change,
  type TextPreviewResult,
  copyText,
  Slot,
  useStudio,
  type Item,
} from '@studio/sdk'
import { Eye, Pencil } from 'lucide-react'
import { Button, IconButton, Toolbar, useLabels } from '@studio/ui'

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
    })
    return () => {
      clearTimeout(timer)
      stop()
      setReady(false)
    }
  }, [item.path, item.sourceBlob, enabled])
  return enabled && (ready || !!item.sourceBlob)
}

export function useSmallView(item: Item, source: TextPreviewResult | undefined, allowed: boolean) {
  useViewRetention(
    !!(
      allowed &&
      source &&
      !item.guarded &&
      !item.sourceBlob &&
      !source.preview &&
      !source.protectedFields &&
      !source.readOnlyReason &&
      source.text.length <= 64 * 1024
    ),
  )
}

const PreviewAction = createContext<(() => void) | undefined>(undefined)
export const usePreviewAction = () => useContext(PreviewAction)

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
  if (s.readonly || item.readOnly || item.sourceBlob || item.guarded) return null
  return (
    <IconButton
      label={"Edit"}
      onClick={onClick}
      disabled={disabled || !!s.state['dirty:' + item.path]}
    >
      <Pencil />
    </IconButton>
  )
}

export function SourceView({ item, back }: { item: Item; back: () => void }) {
  const s = useStudio()
  const preview = (
    <IconButton label={"Preview"} disabled={!!s.state['dirty:' + item.path]} onClick={back}>
      <Eye />
    </IconButton>
  )
  return (
    <PreviewAction.Provider value={back}>
      <Slot
        name="resource.views"
        select="text-editor"
        sourceOwner="files"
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
  leading?: ReactNode
  busy?: boolean
  suspended?: boolean
  readOnlyReason?: string
  bytes?: number
}

export function FileFrame({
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
  leading,
}: Props) {
  const s = useStudio()
  const t = useLabels()
  const measured = useTextStats(item.sourceBlob ? undefined : text).counts
  const stats = counts ?? measured ?? { bytes, characters: undefined }
  async function copy() {
    try {
      await copyText(item.path)
      s.notice(t('Path copied'), 'success')
    } catch {
      s.notice(
        t('Could not copy. Check clipboard permissions.'),
        'error',
      )
    }
  }
  // Never forward a decrypted Blob or draft to a contributed view.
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
          <b
            className={item.toolbarInsets ? 'min-w-0 truncate' : 'min-w-0 truncate pl-0!'}
            title={item.name}
          >
            {item.name}
          </b>
          <Toolbar className="min-w-0 max-w-[80%] shrink-0 overflow-x-auto [&_button:disabled]:pointer-events-auto">
            {leading}
            <Slot
              name="file.toolbar"
              {...context}
              editor={editor}
              editing={!!editor}
              sourceOwner={item.sourceBlob ? 'files' : undefined}
            />
            {tools}
          </Toolbar>
        </div>
      )}
      {children}
      {!suspended && (
        <footer className="flex shrink-0 items-center gap-3 border-t pl-2 pr-4 py-1 text-xs text-[var(--muted)] whitespace-nowrap overflow-x-auto">
          <Button
            size="xs"
            className="min-w-8 shrink justify-start font-normal"
            title={item.path}
            aria-label={t('Copy relative path') + ' ' + item.path}
            onClick={copy}
          >
            <span className="truncate">{item.path}</span>
          </Button>
          <div className="ml-auto flex shrink-0 items-center gap-3">
            {readOnlyReason && <span role="status">{readOnlyReason}</span>}
            <Slot
              name="file.status"
              {...context}
              sourceOwner={item.sourceBlob ? 'files' : undefined}
            />
            {stats.characters !== undefined && (
              <span>
                {stats.characters} {t('characters')}
              </span>
            )}
            {stats.bytes !== undefined && <span>{stats.bytes.toLocaleString()} B</span>}
          </div>
        </footer>
      )}
    </div>
  )
}
