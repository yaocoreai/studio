// This transport carries only application-defined data inside a single preview.
// It never connects the child to the workbench registry or grants UI operations.
const protocol = 'studio.preview.v1'
type Reply = {
  send: (value: unknown, onMessage?: (data: unknown) => void) => void
  close: () => void
}

/** Attach from a frame load handler. Omit the origin only for isolated data or sandboxed srcdoc previews. */
export function openPreviewChannel(
  frame: HTMLIFrameElement,
  receive: (event: MessageEvent, signal: AbortSignal, reply?: Reply) => void,
  options: { origin?: string; topic?: string } = {},
) {
  const { origin, topic = protocol } = options
  const opaque = frame.hasAttribute('srcdoc')
    ? frame.hasAttribute('sandbox') && !frame.sandbox.contains('allow-same-origin')
    : frame.src.startsWith('data:text/html')
  if (
    !frame.contentWindow ||
    (origin ? !/^https?:\/\//.test(origin) || new URL(origin).origin !== origin : !opaque)
  )
    throw Error('INVALID_ORIGIN')
  const { port1, port2 } = new MessageChannel()
  const controller = new AbortController()
  const replies = new Set<MessagePort>()
  const close = () => {
    controller.abort()
    for (const channel of replies) channel.close()
    replies.clear()
    port1.close()
    window.removeEventListener('pagehide', close)
    frame.removeEventListener('load', close)
  }
  port1.onmessage = (event) => {
    if (controller.signal.aborted) return
    const [channel, ...extra] = event.ports
    for (const other of extra) other.close()
    if (!channel) return receive(event, controller.signal)
    if (replies.size >= 64) {
      channel.postMessage(null)
      channel.close()
      return
    }
    replies.add(channel)
    const release = () => {
      channel.close()
      replies.delete(channel)
    }
    receive(event, controller.signal, {
      close: release,
      send(value, onMessage) {
        if (!replies.has(channel)) return
        if (onMessage) channel.onmessage = (event) => onMessage(event.data)
        channel.postMessage(value)
        if (!onMessage) release()
      },
    })
  }
  frame.contentWindow.postMessage(topic, origin ?? '*', [port2])
  window.addEventListener('pagehide', close)
  frame.addEventListener('load', close, { once: true })
  return { send: (data: unknown) => port1.postMessage(data), close }
}

/** Run in a preview asset. The first parent handshake owns the document. */
export function connectPreview(receive: (event: MessageEvent) => void, topic = protocol) {
  let port: MessagePort | undefined
  const pending: Array<[unknown, MessagePort[]]> = []
  const accept = (event: MessageEvent) => {
    if (parent === window || event.source !== parent || event.data !== topic || !event.ports[0])
      return
    window.removeEventListener('message', accept)
    port = event.ports[0]
    port.onmessage = receive
    for (const args of pending.splice(0)) port.postMessage(...args)
  }
  const close = () => {
    window.removeEventListener('message', accept)
    window.removeEventListener('pagehide', close)
    port?.close()
    for (const [, ports] of pending.splice(0)) for (const channel of ports) channel.close()
  }
  window.addEventListener('message', accept)
  window.addEventListener('pagehide', close)
  function send(data: unknown, ports: MessagePort[] = []) {
    if (port) port.postMessage(data, ports)
    else if (pending.length < 128) pending.push([data, ports])
    else for (const channel of ports) channel.close()
  }
  return {
    send,
    close,
    request(data: unknown, reply: (value: unknown) => void) {
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = (event) => reply(event.data)
      send(data, [port2])
      return { send: (value: unknown) => port1.postMessage(value), close: () => port1.close() }
    },
  }
}
