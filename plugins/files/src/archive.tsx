import { useStudio, type Item } from '@studio/sdk/react'
import { EmptyState } from '@studio/ui'
import { FileSummary } from './file-summary'

const actions = [
  { title: "Extract here", command: 'explorer.extract' },
  { title: "Extract to “{stem}”", command: 'explorer.extractFolder' },
]
export const extractMenu = {
  slot: 'file.menu',
  id: 'files.extract',
  title: "Extract",
  condition: { 'item.ext': '.zip', 'item.guarded': false, 'item.blocked': false },
  requiresWrite: true,
  actions,
}

export function Archive({ item }: { item: Item }) {
  const s = useStudio()
  if (s.config['preview.zip'] === false) return <EmptyState>Preview is disabled for this format</EmptyState>
  return <FileSummary item={item} kind="zip" />
}
