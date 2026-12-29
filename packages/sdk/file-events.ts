export type Change = {
  path: string
  type: 'create' | 'change' | 'delete' | 'reset'
}
export type FileWatchScope = { paths?: readonly string[]; subtrees?: readonly string[] }

// Scope before buffering. A late subscriber must never inherit a previous
// listener's backlog, even when the frame uses one shared transport.
export function fileListener(fn: (changes: Change[]) => void, scope?: FileWatchScope) {
  const paths = new Set(scope?.paths)
  const roots = [...(scope?.subtrees ?? [])]
  const pending = new Map<string, Change>()
  const matches = (e: Change) =>
    !scope || e.type === 'reset' || paths.has(e.path) ||
    roots.some(root => !root || e.path === root || e.path.startsWith(root + '/'))
  function receive(events: Change[], visible: boolean) {
    if (visible) {
      if (pending.size) {
        const batch = [...pending.values()]
        pending.clear()
        fn(batch)
      }
      const batch = scope ? events.filter(matches) : events
      if (batch.length) fn(batch)
      return
    }
    for (const event of events) {
      if (!matches(event)) continue
      if (event.type === 'reset') pending.clear()
      pending.set(event.path, event)
    }
  }
  return Object.assign(receive, { clear: () => pending.clear() })
}
