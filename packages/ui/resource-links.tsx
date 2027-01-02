import { useCallback, useRef, useState, useEffect, type ReactNode } from 'react'
import { ResourceLink, parent, useStudio, type Item } from '@studio/sdk/react'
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
  const openFile = useCallback(async (path: string, fragment: string, current: number) => {
    try {
      const files: Item[] = await s.api('list', { path: parent(path) })
      if (current !== sequence.current) return
      const file = files.find(f => f.path === path && !f.guarded && !f.blocked && !f.sourceBlob)
      if (!file) throw Error()
      latestOpen.current({ ...file, fragment, navigationId: crypto.randomUUID() })
    } catch {
      if (current === sequence.current) s.notice('Cannot open project file', 'warning')
    }
  }, [s.api, s.notice])
  const receive = useCallback(
    (path: string, href: string) => {
      const current = ++sequence.current
      set(undefined)
      const target = resolveDocumentLink(path, href, s.root)
      if (!target) return s.notice('Cannot open project file', 'warning')
      if ('url' in target || !s.root || target.path.startsWith('/')) return set(target)
      void openFile(target.path, target.fragment, current)
    },
    [s.notice, s.root, openFile],
  )
  function confirm() {
    if (!pending || 'url' in pending) return
    set(undefined)
    void openFile(pending.path, pending.fragment, sequence.current)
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
