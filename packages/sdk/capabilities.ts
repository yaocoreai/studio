import { subscribe as observe } from './subscriptions'
import { useState, useEffect, useRef, useCallback } from 'react'
import { useStudio, useCommand } from './index'
import { useExtensionCatalog } from './catalog'

declare global {
  interface StudioServices {}
  interface StudioActions {}
  interface StudioEvents {}
  interface StudioContexts {}
}
type Options = { signal?: AbortSignal; timeout?: number; version?: number }
export function requestSignal({ signal, timeout = 10000 }: Options = {}) {
  const timer = AbortSignal.timeout(timeout)
  return signal ? AbortSignal.any([signal, timer]) : timer
}
/**
 * Deliver to one mounted provider in the same tab.
 * @example
 * const actions = useExtensionActions()
 * const help = () => actions.run('layout.open-help', {query: 'folder'})
 */
export function useExtensionActions() {
  const catalog = useExtensionCatalog()
  return {
    list: catalog.actions,
    run: <K extends string | { contract: string; version: number }>(
      id: K,
      payload: K extends keyof StudioActions ? StudioActions[K]['input'] : unknown,
      options: Options = {},
    ) =>
      new Promise<K extends keyof StudioActions ? StudioActions[K]['output'] : boolean>(
        (resolve, reject) => {
          if (window.top === window) return reject(Error('VIEW_UNAVAILABLE'))
          const signal = requestSignal({ timeout: 60000, ...options })
          const { port1, port2 } = new MessageChannel()
          const stop = () => {
            port1.close()
            signal.removeEventListener('abort', abort)
            window.removeEventListener('pagehide', abort)
          }
          const abort = () => {
            port1.postMessage('cancel')
            stop()
            reject(Error(signal.reason?.name === 'TimeoutError' ? 'TIMEOUT' : 'ABORTED'))
          }
          if (signal.aborted) return abort()
          signal.addEventListener('abort', abort)
          window.addEventListener('pagehide', abort, { once: true })
          port1.onmessage = ({ data }) => {
            stop()
            data.error ? reject(Error(data.error)) : resolve(data.value)
          }
          window.top!.postMessage(
            { type: 'extension-action', id, payload, version: options.version },
            'http://127.0.0.1:' + location.port,
            [port2],
          )
        },
      ),
  }
}
/**
 * Register a manifest action in a mounted view.
 * @example
 * usePublicAction('outline.refresh', () => refresh())
 */
export function usePublicAction(
  id: string,
  fn: (input: any, caller: string, signal: AbortSignal) => unknown,
) {
  useCommand('@action/' + id, ({ input, caller, signal }) => fn(input, caller, signal))
}
function useSubscription(
  kind: 'event' | 'context',
  id: string,
  listener: (value: any) => void,
  onError?: (e: unknown) => void,
  input: object = {},
) {
  const { api, revision } = useStudio()
  const keyInput = JSON.stringify(input)
  const current = useRef({ listener, onError })
  current.current = { listener, onError }
  useEffect(() => {
    const topic = { kind, id, payload: JSON.parse(keyInput) }
    return observe(topic, async (stamp, signal, first) => {
      if (kind === 'event') {
        if (!first) current.current.listener(stamp)
        return
      }
      const value = await api('callService', topic, requestSignal({ signal }))
      if (!signal.aborted) current.current.listener(value)
    }, e => current.current.onError?.(e))
  }, [api, id, kind, revision, keyInput])
}
// Only the authenticated provider can publish its declared events.
/**
 * Publish an invalidation for a declared event and matching input. No payload is broadcast.
 * @example
 * const events = useExtensionEvents()
 * const changed = () => events.emit('demo.changed', {project})
 */
export function useExtensionEvents() {
  const { api } = useStudio()
  return {
    emit: (id: string, payload: object = {}) =>
      api('publishEvent', { kind: 'event', id, payload }) as Promise<boolean>,
    invalidateContext: (id: string) =>
      api('publishEvent', { kind: 'context', id, payload: {} }) as Promise<boolean>,
  }
}
/**
 * Coalesced invalidation. Read initial data separately.
 * @example
 * useExtensionEvent('canvas.board-changed', refresh, onError, {project})
 */
export function useExtensionEvent(
  id: string,
  listener: (revision: string) => void,
  onError?: (e: unknown) => void,
  input: object = {},
) {
  useSubscription('event', id, listener, onError, input)
}
/**
 * Observe an authorized context. Missing providers return undefined.
 * @example
 * const theme = useExtensionContext('layout.theme')
 */
export function useExtensionContext<
  K extends string,
  T = K extends keyof StudioContexts ? StudioContexts[K]['output'] : unknown,
>(id: K) {
  const { revision } = useStudio()
  const [entry, set] = useState<{ id: string; revision: string; value: T }>()
  useSubscription(
    'context',
    id,
    (value) => set({ id, revision, value }),
    () => set(undefined),
  )
  return entry?.id === id && entry.revision === revision ? entry.value : undefined
}

/**
 * Open a private action in another view of this plugin. Cancellation resolves to null.
 * @example
 * const open = useOverlayLauncher<{ name: string }, { name: string }>('example.details')
 * const edit = () => open({name: 'Draft'})
 */
export function useOverlayLauncher<Input extends object, Output extends object>(id: string) {
  const actions = useExtensionActions()
  const current = useRef<AbortController | null>(null)
  useEffect(() => () => current.current?.abort(), [id])
  return useCallback(
    async (input: Input, options: Options = {}): Promise<Output | null> => {
      if (current.current) throw Error('VIEW_BUSY')
      const controller = new AbortController()
      current.current = controller
      const signal = options.signal
        ? AbortSignal.any([controller.signal, options.signal])
        : controller.signal
      try {
        const result: unknown = await actions.run(id, input, { ...options, signal })
        if (!result || typeof result !== 'object' || Array.isArray(result))
          throw Error('INVALID_OUTPUT')
        return result as Output
      } catch (error) {
        if (error instanceof Error && error.message === 'USER_CANCELLED') return null
        throw error
      } finally {
        current.current = null
      }
    },
    [id],
  )
}

type OverlayRequest<Input, Output> = {
  input: Input
  signal: AbortSignal
  submit: (result: Output) => void
  cancel: () => void
}

/**
 * Receive one same-plugin request in an overlay contribution. Render a Modal while a request exists.
 * @example
 * const request = useOverlayForm<{ name: string }, { name: string }>('example.details')
 */
export function useOverlayForm<Input extends object, Output extends object>(id: string) {
  type Request = OverlayRequest<Input, Output>
  const [request, set] = useState<Request | null>(null)
  const pending = useRef<(() => void) | null>(null)
  useEffect(() => {
    const close = () => pending.current?.()
    window.addEventListener('pagehide', close)
    return () => {
      window.removeEventListener('pagehide', close)
      close()
    }
  }, [id])
  usePublicAction(id, (input: Input, caller, signal) => {
    if (caller !== id.split('.')[0]) throw Error('PERMISSION_DENIED')
    if (pending.current) throw Error('VIEW_BUSY')
    if (signal.aborted) throw Error('USER_CANCELLED')
    return new Promise<Output>((resolve, reject) => {
      const controller = new AbortController()
      const close = () => finish(undefined, 'VIEW_UNAVAILABLE')
      const cancel = () => finish(undefined, 'USER_CANCELLED')
      function finish(value?: Output, reason?: string) {
        if (pending.current !== close) return
        pending.current = null
        signal.removeEventListener('abort', cancel)
        controller.abort()
        set(null)
        if (reason) reject(Error(reason))
        else resolve(value!)
      }
      pending.current = close
      signal.addEventListener('abort', cancel, { once: true })
      set({ input, signal: controller.signal, submit: (value) => finish(value), cancel })
    })
  })
  return request
}
