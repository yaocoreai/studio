import { useState } from 'react'
import { useKeybinding, useStudio, useData, workspaceFiles, type Item } from '@studio/sdk'
import { QuickList, useLabels } from '@studio/ui'

export function QuickOpen() {
  const s = useStudio(),
    l = useLabels()
  const [mode, show] = useState(''),
    [query, set] = useState('')
  const open = (mode: string) => {
    set('')
    show(mode)
  }
  useKeybinding('workspace.quickOpen', () => open('quick'))
  useKeybinding('workspace.search', () => open('search'))
  useKeybinding('workspace.explorer', () => s.navigate('workspace'))
  const term = mode ? query.trim() : ''
  const { data, error } = useData(
    async (signal) => {
      if (!term) return
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 120)
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer)
            resolve()
          },
          { once: true },
        )
      })
      if (signal.aborted) return
      return {
        term,
        ...(await workspaceFiles(s).search(term, mode === 'quick' ? { kind: 'openable' } : {}, signal)),
      }
    },
    [term, mode, s.config.fileRules?.searchDirectories, s.config.fileRules?.searchFiles],
  )
  if (!mode) return null
  const result = data?.term === term ? data : undefined
  const items: Item[] = (term ? result?.items || [] : s.state.recent || []).filter(
    (i: Item) => !i.blocked && i.path,
  )
  const status =
    error ||
    (!term
      ? l('Recent')
      : !result
        ? l('Searching')
        : !items.length
          ? l('No matches')
          : String(result.total)) + (result?.partial ? ' · ' + l('Partial results') : '')
  return (
    <QuickList
      title={mode === 'quick' ? l('Quick open file') : l('Search files')}
      placeholder={l('Enter a file name or path')}
      query={query}
      onQuery={set}
      status={status}
      items={items.map((i) => ({
        id: i.path,
        label: i.name,
        detail: i.path.split('/').pop() === i.name ? i.path.slice(0, -i.name.length) : i.path,
      }))}
      onClose={() => show('')}
      onSelect={(path) => {
        const item = items.find((i) => i.path === path)
        if (!item) return
        show('')
        s.set('openRequest', item)
        s.navigate('workspace')
      }}
    />
  )
}
