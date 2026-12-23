import type { API, Item } from './index'
import { decodePreview, textPreviewRange } from '../contracts/text-preview.mjs'

type TextSource = {
  text: string
  revision: string
  readOnlyReason?: string
  protectedFields?: boolean
  editableText?: boolean
}
export type TextPrefix = TextSource & {
  editableText: false
  preview: { size: number; step: number; loaded: number; more: boolean }
}
export type TextPreviewResult = (TextSource & { preview?: undefined }) | TextPrefix

/** Preview only. Never send a private, already authorized Blob back through a path API. */
export async function readTextPreview(
  api: API['api'],
  item: Pick<Item, 'path' | 'sourceBlob' | 'readOnlyReason'>,
  { step = 1, version, signal }: { step?: number; version?: string; signal?: AbortSignal } = {},
): Promise<TextPreviewResult> {
  signal?.throwIfAborted()
  const blob = item.sourceBlob
  if (!blob) return api('read', { path: item.path, previewStep: step, version }, signal)
  const preview = textPreviewRange(blob.size, step)
  const bytes = new Uint8Array(await blob.slice(0, preview?.loaded ?? blob.size).arrayBuffer())
  signal?.throwIfAborted()
  const text = decodePreview(bytes, !!preview)
  const result = {
    text,
    readOnlyReason: item.readOnlyReason,
    revision: 'readonly',
    editableText: false as const,
  }
  return preview ? { ...result, preview } : result
}
