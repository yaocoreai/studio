import React, { useRef, useEffect } from 'react'
import { useStudio, type Item, type Meta } from '@studio/sdk/react'

// This bootstrap is serialized into the opaque-origin document. It has no host globals.
function bootstrap() {
  let seq = 0
  const pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>()
  const ready = new Promise<MessagePort>((resolve) => {
    function init(e: MessageEvent) {
      if (e.source !== parent || e.data !== 'studio.connect' || !e.ports[0]) return
      removeEventListener('message', init)
      const port = e.ports[0]
      port.onmessage = ({ data }) => {
        if (data.event) {
          dispatchEvent(new CustomEvent('studio.change', { detail: data.event }))
          return
        }
        const job = pending.get(data.id)
        pending.delete(data.id)
        if (data.error) job?.reject(Error(data.error))
        else job?.resolve(data.value)
      }
      resolve(port)
    }
    addEventListener('message', init)
  })
  Object.defineProperty(window, 'studio', {
    value: Object.freeze({
      async execute(command: string, payload?: unknown) {
        const port = await ready,
          id = ++seq
        return new Promise((resolve, reject) => {
          pending.set(id, { resolve, reject })
          port.postMessage({ id, command, payload })
        })
      },
      onChange(fn: (data: unknown) => void) {
        const handler = (e: Event) => fn((e as CustomEvent).detail)
        addEventListener('studio.change', handler)
        return () => removeEventListener('studio.change', handler)
      },
    }),
  })
}
export function Guest({
  meta,
  item,
  slot,
  details,
  width,
}: {
  meta: Meta
  item?: Item
  slot: string
  details?: Record<string, string | number | boolean>
  width?: number
}) {
  const s = useStudio(),
    port = useRef<MessagePort | null>(null)
  const theme = s.config.theme || 'light',
    language = s.config.language || 'en'
  function announce() {
    port.current?.postMessage({ event: { theme, language, resource: item?.path, slot, details } })
  }
  useEffect(() => {
    announce()
  }, [theme, language, item?.path, slot, details])
  useEffect(() => () => port.current?.close(), [])
  const nonce = document.querySelector<HTMLMetaElement>('meta[name=frame]')!.content
  const script = meta.script
    ? '<' +
      'script nonce="' +
      nonce +
      '">(' +
      bootstrap.toString() +
      ')();\n' +
      meta.script.replace(/<\/script/gi, '<\\/script') +
      '<' +
      '/script>'
    : ''
  return (
    <iframe
      title={meta.title}
      style={width ? { width, height: 32, flex: 'none' } : undefined}
      sandbox={meta.script ? 'allow-scripts' : ''}
      referrerPolicy="no-referrer"
      className="h-full w-full border-0"
      srcDoc={
        "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; form-action 'none'; style-src 'unsafe-inline'; script-src 'nonce-" +
        nonce +
        '\'">' +
        meta.view +
        script
      }
      onLoad={(e) => {
        port.current?.close()
        if (!meta.script) return
        const { port1, port2 } = new MessageChannel()
        port.current = port1
        let busy = 0
        port1.onmessage = async ({ data }) => {
          const { command, id, payload } = data || {}
          if (!Number.isSafeInteger(id)) return
          busy++
          try {
            if (busy > 8 || !meta.commands?.some((c) => c.id === command)) throw Error("Command unavailable")
            const value = await s.api('execute', {
              command,
              id: meta.id,
              payload,
              path: item?.path,
              version: meta.version,
            })
            port1.postMessage({ value, id })
          } catch (error: any) {
            port1.postMessage({ id, error: error.message })
          } finally {
            busy--
          }
        }
        e.currentTarget.contentWindow?.postMessage('studio.connect', '*', [port2])
        announce()
      }}
    />
  )
}
