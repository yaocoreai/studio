export function textPreviewRange(size: number, step: number): {
  step: number
  size: number
  loaded: number
  more: boolean
} | undefined

export function decodePreview(bytes: Uint8Array, partial: boolean): string
