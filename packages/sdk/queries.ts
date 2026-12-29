import { useEffect, useReducer, useRef, useState } from 'react'
import { useStudio } from './index'
import { QueryCache, type QueryKey } from './query-cache'
import { whileVisible } from './visibility'
import { subscribe } from './subscriptions'
import { watchFiles } from './files'
export type { QueryKey, QueryState } from './query-cache'

// SDK modules are isolated by view. Never put query keys or values into shared snapshots.
let active: { scope: string; cache: QueryCache } | undefined
/**
 * Invalidate a query prefix or inspect aggregate counters in this view.
 * @example
 * const client = useQueryClient()
 * const refresh = () => client.invalidate(['tasks'])
 */
export function useQueryClient() {
  const s = useStudio()
  const scope = JSON.stringify([s.root, s.revision, s.build, s.readonly, s.config.fileRules])
  if (active?.scope !== scope) {
    const prior = active
    active = { scope, cache: new QueryCache() }
    if (prior) queueMicrotask(() => prior.cache.invalidate([], true))
  }
  return active.cache
}

/**
 * True while this frame and its tab are visible.
 * @example
 * const visible = useViewLifecycle()
 */
export function useViewLifecycle() {
  const [visible, set] = useState(false)
  useEffect(
    () =>
      whileVisible((signal) => {
        set(true)
        signal.addEventListener('abort', () => set(false), { once: true })
      }),
    [],
  )
  return visible
}

export type QueryOptions<T> = {
  key: QueryKey
  query: (signal: AbortSignal) => Promise<T>
  enabled?: boolean
  files?: string[]
  invalidateOn?: (string | { id: string; input?: object })[]
  revalidateOnShow?: boolean
}
/**
 * Cache non-sensitive reads within one view. Keys must include every parameter affecting the result.
 * @example
 * const services = useExtensionServices()
 * const tasks = useQuery({key: ['tasks', project], query: signal => services.call('document.list-tasks', {project}, {signal}), invalidateOn: [{id: 'document.board-changed', input: {project}}]})
 */
export function useQuery<T>(options: QueryOptions<T>) {
  const cache = useQueryClient()
  const visible = useViewLifecycle()
  const latest = useRef(options.query)
  latest.current = options.query
  const [, update] = useReducer((n) => n + 1, 0)
  const { key, enabled = true, revalidateOnShow = false } = options
  const params = JSON.stringify([key, options.files, options.invalidateOn])
  const revision = useStudio().revision
  useEffect(() => {
    if (!enabled || !options.files?.length) return
    // A remount may have missed events. Tab visibility alone does not break coverage.
    if (cache.peek(key).state === 'fresh') cache.invalidate(key)
    return watchFiles(() => cache.invalidate(key), { paths: options.files })
  }, [cache, params, enabled, revision])
  useEffect(() => {
    if (!enabled || !visible) return
    const stops: (() => void)[] = []
    const invalidate = () => cache.invalidate(key)
    let waiting = options.invalidateOn?.length ?? 0
    let live = true
    let denied = false
    const load = () => {
      if (!live || denied || waiting) return
      void cache.fetch(key, (signal) => latest.current(signal)).catch(() => {})
    }
    if (revalidateOnShow && cache.peek(key).state === 'fresh') invalidate()
    stops.push(
      cache.subscribe(key, () => {
        update()
        const { state } = cache.peek(key)
        if (state === 'stale' || state === 'empty') queueMicrotask(load)
      }),
    )
    for (const event of options.invalidateOn ?? []) {
      const { id, input } = typeof event === 'string' ? { id: event, input: {} } : event
      const topic = JSON.stringify([id, input])
      stops.push(
        subscribe(
          { kind: 'event', id, payload: input ?? {} },
          (stamp, _, first) => {
            cache.revision(key, topic, stamp)
            if (first && --waiting === 0) load()
          },
          (error) => {
            denied = true
            cache.reject(key, error)
          },
        ),
      )
    }
    if (!waiting) load()
    update()
    return () => {
      live = false
      for (const stop of stops) stop()
    }
  }, [cache, params, enabled, visible, revision, revalidateOnShow])
  const snapshot = cache.peek<T>(key)
  return {
    data: enabled ? snapshot.data : undefined,
    state: snapshot.state,
    error:
      snapshot.error instanceof Error
        ? snapshot.error.message
        : snapshot.error
          ? String(snapshot.error)
          : '',
    refresh: () => cache.invalidate(key),
  }
}
