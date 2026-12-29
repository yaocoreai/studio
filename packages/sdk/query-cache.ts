export type QueryKey = readonly (string | number | boolean | null)[]
export type QueryState = 'empty' | 'fresh' | 'stale' | 'fetching' | 'error'
type Entry = {
  key: QueryKey
  data?: unknown
  error?: unknown
  state: QueryState
  listeners: Set<() => void>
  stamps?: Map<string, string>
  task?: Promise<unknown>
  controller?: AbortController
}
export class QueryCache {
  private entries = new Map<string, Entry>()
  private hits = 0
  private reads = 0
  private joined = 0
  private get(key: QueryKey) {
    const id = JSON.stringify(key)
    let entry = this.entries.get(id)
    if (!entry) {
      entry = { key: [...key], state: 'empty', listeners: new Set() }
    }
    this.entries.set(id, entry)
    return entry
  }
  private notify(entry: Entry) {
    for (const fn of entry.listeners) fn()
  }
  peek<T>(key: QueryKey) {
    const entry = this.entries.get(JSON.stringify(key))
    return {
      data: entry?.data as T | undefined,
      error: entry?.error,
      state: entry?.state ?? 'empty',
    }
  }
  subscribe(key: QueryKey, fn: () => void) {
    const entry = this.get(key)
    entry.listeners.add(fn)
    return () => {
      entry.listeners.delete(fn)
      if (!entry.listeners.size && entry.task) this.cancel(entry)
    }
  }
  private cancel(entry: Entry) {
    entry.controller?.abort()
    entry.controller = undefined
    entry.task = undefined
    entry.state = entry.data === undefined ? 'empty' : 'stale'
  }
  revision(key: QueryKey, topic: string, stamp: string) {
    const entry = this.get(key)
    const stamps = (entry.stamps ??= new Map())
    const old = stamps.get(topic)
    stamps.set(topic, stamp)
    if (old !== undefined && old !== stamp) this.invalidate(key)
  }
  reject(key: QueryKey, error: unknown) {
    const entry = this.get(key)
    this.cancel(entry)
    entry.data = undefined
    entry.state = 'error'
    entry.error = error
    this.notify(entry)
  }
  invalidate(prefix: QueryKey = [], discard = false) {
    for (const entry of [...this.entries.values()]) {
      if (!prefix.every((value, i) => entry.key[i] === value)) continue
      if (discard) entry.data = undefined
      entry.error = undefined
      this.cancel(entry)
      if (discard && !entry.listeners.size) this.entries.delete(JSON.stringify(entry.key))
      this.notify(entry)
    }
  }
  fetch<T>(key: QueryKey, load: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const entry = this.get(key)
    if (entry.task) {
      this.joined++
      return entry.task as Promise<T>
    }
    if (entry.state === 'fresh') {
      this.hits++
      return Promise.resolve(entry.data as T)
    }
    this.reads++
    const controller = new AbortController()
    entry.controller = controller
    entry.state = 'fetching'
    entry.error = undefined
    const task = Promise.resolve()
      .then(() => {
        controller.signal.throwIfAborted()
        return load(controller.signal)
      })
      .then((value) => {
        controller.signal.throwIfAborted()
        entry.data = value
        entry.state = 'fresh'
        return value
      })
      .catch((error) => {
        // Transports may reject with a plain Error on cancellation. Match
        // the abort semantics of a late successful response above.
        controller.signal.throwIfAborted()
        entry.error = error
        entry.data = undefined
        entry.state = 'error'
        throw error
      })
      .finally(() => {
        if (entry.controller !== controller) return
        entry.task = undefined
        entry.controller = undefined
        this.notify(entry)
      })
    entry.task = task
    this.notify(entry)
    return task
  }
  diagnostics() {
    const entries = [...this.entries.values()]
    return {
      entries: entries.length,
      reads: this.reads,
      hits: this.hits,
      joined: this.joined,
      running: entries.filter((e) => e.task).length,
      subscribers: entries.reduce((n, e) => n + e.listeners.size, 0),
    }
  }
}
