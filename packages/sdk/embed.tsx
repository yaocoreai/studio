import { useSyncExternalStore, useLayoutEffect, useRef, type ComponentPropsWithoutRef } from 'react'
import { openPreviewChannel } from './preview'
import { bindStudioEmbed, type EmbedCapability } from './overlay'

/** A host-owned iframe. Only listed operations from the exact application origin are delegated. */
export function StudioEmbed({
  origin,
  capabilities = [],
  runtime = 'auto',
  environment = false,
  ...props
}: ComponentPropsWithoutRef<'iframe'> & {
  origin: string
  runtime?: 'auto' | 'off'
  environment?: boolean
  capabilities?: readonly EmbedCapability[]
}) {
  const ref = useRef<HTMLIFrameElement>(null)
  const key = JSON.stringify(capabilities)
  useLayoutEffect(() => {
    if (ref.current && runtime === 'auto')
      return bindStudioEmbed(ref.current, origin, capabilities, environment)
  }, [origin, key, runtime, environment, props.src, props.srcDoc])
  return <iframe {...props} ref={ref} />
}

/** Bind a preview's load event to a disposable, per-document channel. */
export function usePreviewChannel(
  receive: Parameters<typeof openPreviewChannel>[1],
  options?: Parameters<typeof openPreviewChannel>[2],
) {
  const active = useRef<ReturnType<typeof openPreviewChannel> | null>(null)
  const latest = useRef(receive)
  latest.current = receive
  useLayoutEffect(() => () => active.current?.close(), [])
  const opened = useRef(new WeakSet<HTMLIFrameElement>())
  return {
    open(frame: HTMLIFrameElement) {
      active.current?.close()
      active.current = null
      // Never hand an opaque channel to a subsequent navigation of the same frame.
      if (!options?.origin && opened.current.has(frame)) return
      opened.current.add(frame)
      active.current = openPreviewChannel(frame, (...args) => latest.current(...args), options)
    },
    send: (data: unknown) => active.current?.send(data),
  }
}

import { getEmbedRuntime, environmentEvent } from './embed-runtime'

function subscribe(listener: () => void) {
  window.addEventListener(environmentEvent, listener)
  return () => window.removeEventListener(environmentEvent, listener)
}
const snapshot = () => getEmbedRuntime()?.state
/** Subscribe to the capabilities and optional appearance of this application document. */
export function useEmbedRuntime() {
  return useSyncExternalStore(subscribe, snapshot, () => undefined)
}
