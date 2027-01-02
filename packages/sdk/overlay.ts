import { environmentEvent, getEmbedRuntime, protocol as embedProtocol } from './embed-runtime'
// A fresh channel per operation. No DOM, command, file or plugin authority crosses this boundary.
export type EmbedCapability = 'notice' | 'choose' | 'confirm' | 'hint'
type Box = { x: number; y: number; width: number; height: number }
type Request = { kind: EmbedCapability | 'anchor'; text: string; items?: string[]; box?: Box }
const protocol = 'studio.overlay.v1'
function validBox(b: Box) {
  return (
    b &&
    [b.x, b.y, b.width, b.height].every((n) => Number.isFinite(n) && Math.abs(n) < 1e7) &&
    b.width > 0 &&
    b.height > 0
  )
}
function clip(b: Box, w = innerWidth, h = innerHeight) {
  const x = Math.max(0, b.x),
    y = Math.max(0, b.y)
  return { x, y, width: Math.min(w, b.x + b.width) - x, height: Math.min(h, b.y + b.height) - y }
}
function valid(r: Request) {
  if (!r || typeof r.text !== 'string' || !r.text.trim() || r.text.length > 500) return false
  if (r.kind === 'confirm' || r.kind === 'notice') return !r.box && !r.items
  return (
    validBox(r.box!) &&
    (((r.kind === 'hint' || r.kind === 'anchor') && !r.items) ||
      (r.kind === 'choose' &&
        Array.isArray(r.items) &&
        r.items.length > 0 &&
        r.items.length <= 40 &&
        r.items.every((x) => typeof x === 'string' && x.trim() && x.length <= 100)))
  )
}
export type OverlayCall = { request: Request; port: MessagePort; source: string }
function forward(call: OverlayCall, origin?: string) {
  const event = new CustomEvent('studio-overlay-request', { cancelable: true, detail: call })
  if (!window.dispatchEvent(event)) return
  if (getEmbedRuntime() && !getEmbedRuntime()?.state.available) throw Error('VIEW_UNAVAILABLE')
  const target =
    origin ||
    getEmbedRuntime()?.parentOrigin ||
    (document.referrer && new URL(document.referrer).origin) ||
    location.ancestorOrigins?.[0]
  if (
    parent === window ||
    !target ||
    !/^https?:\/\//.test(target) ||
    new URL(target).origin !== target
  )
    throw Error('VIEW_UNAVAILABLE')
  parent.postMessage({ type: protocol, request: call.request }, target, [call.port])
}
/** Connect a registered view or a child explicitly admitted by bindStudioEmbed. */
export function connectStudio(parentOrigin?: string) {
  const { notice, confirm, choose, hint } = session(parentOrigin)
  return { notice, confirm, choose, hint }
}
export const trackAnchor = (anchor: Element, move: (box: Box) => void, signal: AbortSignal) =>
  session().track(anchor, move, signal)
function session(parentOrigin?: string) {
  function call(
    kind: Request['kind'],
    text: string,
    signal?: AbortSignal,
    anchor?: Element,
    items?: string[],
    move?: (box: Box) => void,
  ) {
    return new Promise<number | null>((resolve, reject) => {
      const { port1, port2 } = new MessageChannel()
      let raf = 0,
        done = false
      const timer = setTimeout(() => end(null, 'VIEW_UNAVAILABLE'), 2500)
      const cancel = () => end(null)
      function end(value: number | null, error?: string) {
        if (done) return
        done = true
        clearTimeout(timer)
        cancelAnimationFrame(raf)
        signal?.removeEventListener('abort', cancel)
        window.removeEventListener('pagehide', cancel)
        port1.postMessage({ close: true })
        port1.close()
        if (error) reject(Error(error))
        else resolve(value)
      }
      if (signal?.aborted) return cancel()
      signal?.addEventListener('abort', cancel, { once: true })
      window.addEventListener('pagehide', cancel, { once: true })
      port1.onmessage = ({ data }) => {
        if (data?.ready) {
          clearTimeout(timer)
          if (validBox(data.box)) move?.(data.box)
          return
        }
        end(Number.isSafeInteger(data?.value) ? data.value : null, data?.error)
      }
      let box = anchor && clip(anchor.getBoundingClientRect())
      if (anchor && !validBox(box!)) return cancel()
      const request = { kind, text, items, box }
      if (!valid(request)) return end(null, 'INVALID_INPUT')
      try {
        forward({ request, port: port2, source: '' }, parentOrigin)
      } catch {
        return end(null, 'VIEW_UNAVAILABLE')
      }
      if (anchor) {
        const update = () => {
          const next = clip(anchor.getBoundingClientRect())
          if (
            !anchor.isConnected ||
            !anchor.checkVisibility({ visibilityProperty: true }) ||
            !validBox(next)
          )
            return cancel()
          if (JSON.stringify(next) !== JSON.stringify(box)) port1.postMessage({ box: (box = next) })
          raf = requestAnimationFrame(update)
        }
        raf = requestAnimationFrame(update)
      }
    })
  }
  return {
    track: (anchor: Element, move: (box: Box) => void, signal: AbortSignal) =>
      call('anchor', 'anchor', signal, anchor, undefined, move),
    notice: (text: string) => call('notice', text).then(() => {}),
    confirm: (text: string, signal?: AbortSignal) =>
      call('confirm', text, signal).then((v) => v === 1),
    choose: (anchor: Element, label: string, items: string[], signal?: AbortSignal) =>
      call('choose', label, signal, anchor, items),
    hint: (anchor: Element, text: string, signal: AbortSignal) =>
      call('hint', text, signal, anchor).then(() => {}),
  }
}
/** Grant only selected UI operations to one exact HTTP(S) frame origin. Dispose on unmount. */
export function bindStudioEmbed(
  frame: HTMLIFrameElement,
  origin: string,
  allow: readonly EmbedCapability[],
  environment = false,
) {
  if (!/^https?:\/\//.test(origin) || new URL(origin).origin !== origin)
    throw Error('INVALID_ORIGIN')
  const grants = allow.filter((x) => ['choose', 'hint', 'confirm', 'notice'].includes(x))
  const dispose = relayOverlay(frame, origin, grants, origin)
  let admitted = false
  function discover() {
    admitted = false
    // A loading or redirected frame may have a different origin. Send no state until it replies.
    frame.contentWindow?.postMessage({ type: embedProtocol, discover: true }, '*')
  }
  function publish() {
    if (!admitted || !frame.isConnected) return
    const upstream = getEmbedRuntime()?.state
    const available = upstream?.available ?? true
    const capabilities = grants.filter((x) => !upstream || upstream.capabilities.includes(x))
    const root = document.documentElement
    const theme = upstream ? upstream.theme : root.dataset.theme === 'dark' ? 'dark' : 'light'
    const locale = upstream ? upstream.locale : root.lang
    frame.contentWindow?.postMessage(
      { type: embedProtocol, available, capabilities, ...(environment ? { theme, locale } : {}) },
      origin,
    )
  }
  function ready(event: MessageEvent) {
    if (
      event.source === frame.contentWindow &&
      event.origin === origin &&
      event.data?.type === embedProtocol &&
      event.data.ready === true
    ) {
      admitted = true
      publish()
    }
  }
  const observer = environment ? new MutationObserver(publish) : undefined
  observer?.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'lang'],
  })
  window.addEventListener('message', ready)
  window.addEventListener(environmentEvent, publish)
  frame.addEventListener('load', discover)
  discover()
  return () => {
    dispose()
    observer?.disconnect()
    window.removeEventListener('message', ready)
    window.removeEventListener(environmentEvent, publish)
    frame.removeEventListener('load', discover)
    if (!admitted || !frame.isConnected) return
    frame.contentWindow?.postMessage(
      { type: embedProtocol, available: false, capabilities: [] },
      origin,
    )
  }
}
// Each hop measures only its own child. Never forward an asserted owner or a raw port upstream.
export function relayOverlay(
  frame: HTMLIFrameElement,
  origin: string,
  allow: readonly Request['kind'][],
  source: string,
) {
  const active = new Set<() => void>()
  let burst = 0,
    windowStart = performance.now()
  function receive(e: MessageEvent) {
    if (
      e.source !== frame.contentWindow ||
      e.origin !== origin ||
      e.data?.type !== protocol ||
      !e.ports[0]
    )
      return
    if (performance.now() - windowStart > 1000) {
      burst = 0
      windowStart = performance.now()
    }
    const child = e.ports[0],
      r: Request = e.data.request
    if (
      !valid(r) ||
      !allow.includes(r.kind) ||
      (getEmbedRuntime() != null &&
        !getEmbedRuntime()!.state.capabilities.includes(r.kind as EmbedCapability)) ||
      !frame.isConnected ||
      frame.closest('[inert]') ||
      !frame.checkVisibility({ visibilityProperty: true }) ||
      active.size >= 8 ||
      ++burst > 24
    ) {
      child.postMessage({ error: 'PERMISSION_DENIED' })
      child.close()
      return
    }

    const { port1, port2 } = new MessageChannel()
    let box = r.box,
      raf = 0
    function close(result: object = { value: null }) {
      if (!active.delete(cancel)) return
      cancelAnimationFrame(raf)
      child.postMessage(result)
      child.close()
      port1.postMessage({ close: true })
      port1.close()
    }
    function cancel() {
      close()
    }
    active.add(cancel)
    const project = () => {
      const local = clip(box!, frame.clientWidth, frame.clientHeight)
      if (!validBox(local)) return local
      const bounds = frame.getBoundingClientRect()
      const sx = bounds.width / frame.offsetWidth,
        sy = bounds.height / frame.offsetHeight
      return clip({
        x: bounds.left + (frame.clientLeft + local.x) * sx,
        y: bounds.top + (frame.clientTop + local.y) * sy,
        width: local.width * sx,
        height: local.height * sy,
      })
    }
    const request: Request = { kind: r.kind, text: r.text, items: r.items, box: box && project() }
    if (!valid(request)) return cancel()
    port1.onmessage = ({ data }) =>
      data?.ready ? child.postMessage({ ready: true, box: data.box }) : close(data)
    child.onmessage = ({ data }) => {
      if (data?.close) return cancel()
      if (box && validBox(data?.box)) box = data.box
    }
    try {
      forward({ request, source, port: port2 })
    } catch {
      return close({ error: 'VIEW_UNAVAILABLE' })
    }
    if (box) {
      let prior = JSON.stringify(request.box)
      const update = () => {
        const next = project()
        if (
          !validBox(next) ||
          !frame.isConnected ||
          !frame.checkVisibility({ visibilityProperty: true })
        )
          return cancel()
        const key = JSON.stringify(next)
        if (prior !== key) {
          prior = key
          port1.postMessage({ box: next })
        }
        raf = requestAnimationFrame(update)
      }
      raf = requestAnimationFrame(update)
    }
  }
  const reset = () => {
    for (const cancel of active) cancel()
  }
  let previous = getEmbedRuntime()?.state.capabilities
  const revoke = () => {
    const state = getEmbedRuntime()?.state
    if (!state?.available || previous?.some((kind) => !state.capabilities.includes(kind))) reset()
    previous = state?.capabilities
  }
  window.addEventListener(environmentEvent, revoke)
  window.addEventListener('message', receive)
  frame.addEventListener('load', reset)
  window.addEventListener('pagehide', reset)
  return () => {
    reset()
    window.removeEventListener(environmentEvent, revoke)
    window.removeEventListener('message', receive)
    frame.removeEventListener('load', reset)
    window.removeEventListener('pagehide', reset)
  }
}
