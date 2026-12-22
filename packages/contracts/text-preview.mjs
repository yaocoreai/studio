// Both the file service and an already authorized local Blob use this byte budget.
export function textPreviewRange(size, step) {
  if (!Number.isInteger(step) || step < 1 || step > 4) throw Error("Invalid preview range")
  if (size <= 1024 * 1024) return undefined
  return { step, size, loaded: step * 65536, more: step < 4 }
}

export function decodePreview(bytes, partial) {
  if (bytes.includes(0)) throw Error("Binary file")
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: partial })
  } catch {
    throw Error("Binary file")
  }
}
