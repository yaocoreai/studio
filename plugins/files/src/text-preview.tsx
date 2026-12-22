import { currentText } from '@studio/sdk'
import { FileSummary } from './file-summary'
import { useState } from 'react'
import { useData, useStudio, readTextPreview, type TextPrefix, type Item } from '@studio/sdk'
import { IconButton, ErrorState, EmptyState } from '@studio/ui'
import { ListPlus, RefreshCw } from 'lucide-react'
import { FileFrame } from './file-frame'
import { PreviewControls, PreviewSlots } from './preview-slots'

export function TextPreview({ item, first }: { item: Item; first: TextPrefix }) {
  const { api } = useStudio()
  const [step, setStep] = useState(1)
  const { data, error } = useData<TextPrefix>(
    async (signal) => {
      if (step === 1) return first
      const next = await readTextPreview(api, item, { step, version: first.revision, signal })
      if (!next.preview || next.revision !== first.revision) throw Error("File changed. Reload it.")
      return next
    },
    [step, first, item.path, item.sourceBlob],
  )
  if (error === "Binary file") return <FileSummary item={item} />
  const current = data ?? first
  const { preview } = current
  const busy = !error && step !== preview.step
  return (
    <PreviewSlots>
      <FileFrame
        item={item}
        kind="text-prefix"
        bytes={preview.size}
        tools={null}
        readOnlyReason={current.readOnlyReason ?? "Read-only · Partial preview"}
      >
        <PreviewControls
          tools={
            <>
              <IconButton
                label={"Load more"}
                disabled={busy || !preview.more || !!error}
                onClick={() => setStep(step + 1)}
              >
                <ListPlus />
              </IconButton>
              <IconButton label={"Back to start"} disabled={step === 1} onClick={() => setStep(1)}>
                <RefreshCw />
              </IconButton>
            </>
          }
          status={
            busy
              ? "Loading…"
              : preview.more
                ? currentText("Loaded the first {size} KB").replace('{size}', String(preview.loaded / 1024))
                : currentText("Preview limit reached ({size} KB)").replace(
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
            aria-label={"Text segment"}
            className="scroll p-4 font-mono text-sm whitespace-pre-wrap break-all"
          >
            {current.text}
          </pre>
        )}
      </FileFrame>
    </PreviewSlots>
  )
}
