import { createContext, useContext, type ReactNode } from 'react'
import { GlyphFileArchive as FileArchive } from '@studio/ui'
import { readStream, useQuery, type Item } from '@studio/sdk/react'
import { ErrorState, FileIcon, LoadingState } from '@studio/ui'
import { FileFrame } from './file-frame'

export const PreviewFallback = createContext<ReactNode>(null)
export function UnsupportedFile() {
  return useContext(PreviewFallback)
}

export function FileDetails({ item, size }: { item: Item; size: number }) {
  const unit = size < 1024 ? 0 : Math.min(4, Math.floor(Math.log2(size) / 10))
  const label = (size / 1024 ** unit).toFixed(unit ? 1 : 0) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][unit]
  return (
    <div className="scroll h-full" data-file-summary>
      <div className="flex min-h-full flex-col items-center justify-center gap-2 p-5 text-center">
        <span className="mb-2 text-muted-foreground">
          {item.ext === '.zip' ? <FileArchive size={48} strokeWidth={1.5} /> : <FileIcon item={item} size={48} />}
        </span>
        <strong className="max-w-full break-all text-base">{item.name}</strong>
        <span className="text-sm text-muted-foreground">{label}</span>
      </div>
    </div>
  )
}

export function FileSummary({ item, kind = 'file' }: { item: Item; kind?: string }) {
  const { data, error } = useQuery({
    key: ['file-size', item.path],
    enabled: !item.sourceBlob,
    files: [item.path],
    query: async signal => (await readStream(item.path, { end: 0, signal })).size,
  })
  const size = item.sourceBlob?.size ?? data
  if (error) return <ErrorState>{error}</ErrorState>
  if (size == null) return <LoadingState>Reading…</LoadingState>
  return (
    <FileFrame item={item} kind={kind} bytes={size} tools={null}>
      <FileDetails item={item} size={size} />
    </FileFrame>
  )
}
