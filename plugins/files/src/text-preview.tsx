import { currentText, resourceAddress, fileSelection } from '@studio/sdk/react'
import { FileSummary } from './file-summary'
import { useState, useRef, useEffect } from 'react'
import { useData, useStudio, readTextPreview, type TextPrefix, type Item } from '@studio/sdk/react'
import { Spinner, IconButton, ErrorState, EmptyState } from '@studio/ui'
import { GlyphListPlus as ListPlus, GlyphRefreshCw as RefreshCw } from '@studio/ui'
import { FileFrame } from './file-frame'
import { PreviewControls, PreviewSlots } from './preview-slots'

export function TextPreview({ item, first }: { item: Item; first: TextPrefix }) {
  const { api, root } = useStudio()
  const segment = useRef<HTMLPreElement>(null)
  const [selectionUri, select] = useState<string>()
  const [step, setStep] = useState(1)
  const { data, error } = useData<TextPrefix>(
    async (signal) => {
      if (step === 1) return first
      const next = await readTextPreview(api, item, { step, version: first.revision, signal })
      if (!next.preview || next.revision !== first.revision) throw Error('File changed. Reload it.')
      return next
    },
    [step, first, item.path, item.sourceBlob],
  )

  const current = data ?? first
  const { preview } = current
  const busy = !error && step !== preview.step
  useEffect(() => {
    select(undefined)
    const uri = resourceAddress(item, root)?.uri
    if (
      busy ||
      error ||
      current.protectedFields ||
      current.readOnlyReason ||
      !uri?.startsWith('studio://file/')
    )
      return
    const node = segment.current?.firstChild
    if (!node) return
    function update() {
      const selection = window.getSelection()
      if (!selection?.rangeCount || selection.isCollapsed) return select(undefined)
      const range = selection.getRangeAt(0)
      if (range.startContainer !== node || range.endContainer !== node) return select(undefined)
      // A truncated preview cannot establish that its last visible line is complete.
      select(fileSelection(uri!, current.text + '…', range.startOffset, range.endOffset).uri)
    }
    document.addEventListener('selectionchange', update)
    return () => document.removeEventListener('selectionchange', update)
  }, [item, root, current, busy, error])
  if (error === 'Binary file') return <FileSummary item={item} />
  return (
    <PreviewSlots>
      <FileFrame
        item={item}
        selectionUri={selectionUri}
        kind="text-prefix"
        bytes={preview.size}
        tools={null}
        readOnlyReason={current.readOnlyReason ?? 'Read-only · Partial preview'}
      >
        <PreviewControls
          tools={
            <>
              <IconButton
                label={'Load more'}
                disabled={busy || !preview.more || !!error}
                onClick={() => setStep(step + 1)}
              >
                <ListPlus />
              </IconButton>
              <IconButton label={'Back to start'} disabled={step === 1} onClick={() => setStep(1)}>
                <RefreshCw />
              </IconButton>
            </>
          }
          status={
            busy
              ? <span className="inline-flex items-center gap-1"><Spinner label={currentText('Loading…')} /><span aria-hidden>{currentText('Loading…')}</span></span>
              : preview.more
                ? currentText('Loaded the first {size} KB').replace(
                    '{size}',
                    String(preview.loaded / 1024),
                  )
                : currentText('Preview limit reached ({size} KB)').replace(
                    '{size}',
                    String(preview.loaded / 1024),
                  )
          }
        />
        {error ? (
          <ErrorState>{error}</ErrorState>
        ) : !current.text ? (
          <EmptyState>No complete content to display in this section</EmptyState>
        ) : (
          <pre
            ref={segment}
            aria-label={'Text segment'}
            className="scroll p-4 font-mono text-sm whitespace-pre-wrap break-all"
          >
            {current.text.replace(/\r\n?/g, '\n')}
          </pre>
        )}
      </FileFrame>
    </PreviewSlots>
  )
}
