import { useEffect, useRef, useState } from 'react'
import { useCommand, useStudio } from './index'
import { trackAnchor } from './overlay'
/** Pair with WorkbenchPopover in a layout.overlay view. Pass the trigger element on click. */
export function useWorkbenchPopover(command: string) {
  const { notice } = useStudio()
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [command])
  return (element: HTMLElement) => {
    active.current?.abort()
    const controller = (active.current = new AbortController())
    const { port1, port2 } = new MessageChannel()
    const timer = setTimeout(() => {
      if (!controller.signal.aborted) {
        notice('Unavailable', 'error')
        controller.abort()
      }
    }, 2500)
    port1.onmessage = ({ data }) => {
      clearTimeout(timer)
      if (data === 'ready') return
      if (data === 'unavailable') notice('Unavailable', 'error')
      controller.abort()
    }
    window.top!.postMessage(
      { type: 'anchor-port', id: '@anchor/' + command },
      'http://127.0.0.1:' + location.port,
      [port2],
    )
    void trackAnchor(element, (box) => port1.postMessage(box), controller.signal)
      .catch(() => notice('Unavailable', 'error'))
      .finally(() => {
        clearTimeout(timer)
        port1.postMessage(null)
        port1.close()
        if (active.current === controller) active.current = null
      })
  }
}

/** Receive a private projected anchor in this plugin's overlay view. */
export function usePopoverAnchor(command: string) {
  const [current, set] = useState<{ port: MessagePort; rect: DOMRect }>()
  const active = useRef<MessagePort | null>(null)
  const close = () => {
    const port = active.current
    if (!port) return
    active.current = null
    port.postMessage('dismiss')
    port.close()
    set(undefined)
  }
  useEffect(() => {
    window.addEventListener('pagehide', close)
    return () => {
      window.removeEventListener('pagehide', close)
      close()
    }
  }, [command])
  useCommand('@anchor/' + command, (port: MessagePort) => {
    close()
    active.current = port
    port.postMessage('ready')
    port.onmessage = ({ data }) => {
      if (active.current !== port) return
      if (!data) return close()
      const { x, y, width, height } = data
      if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return close()
      set({ port, rect: new DOMRect(x, y, width, height) })
    }
  })
  return { rect: current?.rect, close }
}
