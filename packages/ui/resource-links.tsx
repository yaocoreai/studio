import { useCallback, useRef, useState, useEffect, type ReactNode } from 'react'
import { ResourceLink, useStudio, type Item } from '@studio/sdk'
import { ExternalLinkPrompt, GlobalPrompt } from './global-prompt'
import { resolveDocumentLink } from './resolve-document-link'

// Only a host with its own list permission can turn a relative link into an Item.
export function ResourceLinks({
  children,
  open,
}: {
  children: ReactNode
  open: (item: Item) => void
}) {
  const s = useStudio()
  const [pending, set] = useState<ReturnType<typeof resolveDocumentLink>>()
  // A listing can finish after the host has moved windows or edited its tabs.
  const latestOpen = useRef(open)
  latestOpen.current = open
  const sequence = useRef(0)
  useEffect(
    () => () => {
      sequence.current++
    },
    [],
  )
  const receive = useCallback(
    (path: string, href: string) => {
      const target = resolveDocumentLink(path, href)
      if (!target) return s.notice('Cannot open project file', 'warning')
      sequence.current++
      set(target)
    },
    [s.notice],
  )
  async function confirm() {
    if (!pending || 'url' in pending) return
    set(undefined)
    const current = sequence.current
    const { path, fragment } = pending
    try {
      const files: Item[] = await s.api('list', { path: path.split('/').slice(0, -1).join('/') })
      if (current !== sequence.current) return
      const file = files.find((f) => f.path === path && !f.guarded && !f.blocked && !f.sourceBlob)
      if (!file) throw Error()
      latestOpen.current(fragment ? { ...file, fragment } : file)
    } catch {
      if (current === sequence.current) s.notice('Cannot open project file', 'warning')
    }
  }
  return (
    <ResourceLink.Provider value={receive}>
      {children}
      {pending &&
        ('url' in pending ? (
          <ExternalLinkPrompt
            key={sequence.current}
            url={pending.url}
            close={() => set(undefined)}
          />
        ) : (
          <GlobalPrompt
            key={sequence.current}
            title={'Open'}
            confirm={'Open'}
            message={pending.path + (pending.fragment ? '#' + pending.fragment : '')}
            onCancel={() => set(undefined)}
            onConfirm={confirm}
          />
        ))}
    </ResourceLink.Provider>
  )
}
