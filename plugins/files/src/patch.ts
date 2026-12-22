type Edit = { start: number; end: number; text: string }

// Keep the full draft in the editor. Only changed spans belong in the confirmation.
export function preparePatch(source: string, edits: Edit[], rangeLabel: string) {
  const preview = []
  let offset = 0
  const parts: string[] = []
  for (const { start, end, text } of edits) {
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < offset ||
      end < start ||
      end > source.length
    )
      return
    const before = source.slice(start, end)
    if (before !== text)
      preview.push({ label: rangeLabel + ' ' + start + '–' + end, before, after: text })
    parts.push(source.slice(offset, start), text)
    offset = end
  }
  if (!preview.length) return
  parts.push(source.slice(offset))
  const text = parts.join('')
  if (text !== source) return { text, preview }
}
