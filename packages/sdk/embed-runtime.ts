import { bindStudioEmbed, connectStudio, type EmbedCapability } from './overlay'
import { connectPreview } from './preview'

export type EmbedState = {
  available: boolean
  capabilities: readonly EmbedCapability[]
  theme?: 'light' | 'dark'
  locale?: string
}
export type EmbedRuntime = ReturnType<typeof createRuntime>
declare global {
  interface Window {
    studioEmbed?: EmbedRuntime
  }
}

/** Observe environment changes without requiring React or a workbench view. */
export function getEmbedRuntime() {
  return typeof window === 'undefined' ? undefined : window.studioEmbed
}

export const environmentEvent = 'studio-embed-change'
export const protocol = 'studio.embed.v1'
const allowed = ['notice', 'confirm', 'choose', 'hint']
const offline: EmbedState = Object.freeze({ available: false, capabilities: Object.freeze([]) })

function createRuntime() {
  let state = offline
  let origin: string | undefined
  const children = new Map<HTMLIFrameElement, { key: string; dispose: () => void }>()
  function update(next: EmbedState, source?: string) {
    origin = source
    state = Object.freeze(next)
    window.dispatchEvent(new Event(environmentEvent))
  }
  function receive(event: MessageEvent) {
    const data = event.data
    if (
      parent === window ||
      event.source !== parent ||
      !/^https?:\/\//.test(event.origin) ||
      data?.type !== protocol
    )
      return
    if (data.discover === true) {
      parent.postMessage({ type: protocol, ready: true }, event.origin)
      return
    }
    if (!Array.isArray(data.capabilities)) return
    if (data.available !== true) return update(offline)
    const capabilities = allowed.filter((x) => data.capabilities.includes(x)) as EmbedCapability[]
    const theme = data.theme === 'dark' || data.theme === 'light' ? data.theme : undefined
    const locale =
      typeof data.locale === 'string' && /^[a-zA-Z0-9-]{1,35}$/.test(data.locale)
        ? data.locale
        : undefined
    update(
      { available: true, capabilities: Object.freeze(capabilities), theme, locale },
      event.origin,
    )
  }
  // A page must explicitly mark each delegated child. Never discover arbitrary nested sites.
  function reconcile() {
    const frames = new Set(
      document.querySelectorAll<HTMLIFrameElement>('iframe[data-studio-origin]'),
    )
    for (const [frame, entry] of children) {
      if (frames.has(frame) && entry.key === key(frame)) continue
      entry.dispose()
      children.delete(frame)
    }
    for (const frame of frames) {
      if (children.has(frame)) continue
      const target = frame.dataset.studioOrigin!
      const grants = (frame.dataset.studioCapabilities ?? '').split(/\s+/) as EmbedCapability[]
      try {
        const dispose = bindStudioEmbed(
          frame,
          target,
          grants,
          frame.hasAttribute('data-studio-environment'),
        )
        children.set(frame, { key: key(frame), dispose })
      } catch {
        /* Malformed declarations grant nothing. */
      }
    }
  }
  function key(frame: HTMLIFrameElement) {
    return JSON.stringify([
      frame.dataset.studioOrigin,
      frame.dataset.studioCapabilities,
      frame.dataset.studioEnvironment,
    ])
  }
  const observer = new MutationObserver((records) => {
    if (
      records.some(
        (record) =>
          record.type === 'attributes' ||
          [...record.addedNodes, ...record.removedNodes].some(
            (node) =>
              node instanceof Element &&
              (node.matches('iframe[data-studio-origin]') ||
                node.querySelector('iframe[data-studio-origin]')),
          ),
      )
    )
      reconcile()
  })
  function start() {
    window.addEventListener('message', receive)
    observer.observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        'data-studio-origin',
        'data-studio-capabilities',
        'data-studio-environment',
      ],
    })
    reconcile()
    // Only a constant discovery signal, never a port, URL, request or credential.
    if (parent !== window) parent.postMessage({ type: protocol, ready: true }, '*')
  }
  window.addEventListener('pagehide', () => {
    window.removeEventListener('message', receive)
    observer.disconnect()
    for (const entry of children.values()) entry.dispose()
    children.clear()
    update(offline)
  })
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) start()
  })
  start()
  return Object.freeze({
    get state() {
      return state
    },
    get parentOrigin() {
      return origin
    },
    get ui() {
      return connectStudio(origin)
    },
    connectPreview,
    subscribe(listener: () => void) {
      window.addEventListener(environmentEvent, listener)
      return () => window.removeEventListener(environmentEvent, listener)
    },
  })
}

/** Install once in an application-owned document. No automatic access to host services. */
export function installEmbedRuntime() {
  if (!window.studioEmbed) {
    const runtime = createRuntime()
    Object.defineProperty(window, 'studioEmbed', { value: runtime })
  }
  return window.studioEmbed!
}
