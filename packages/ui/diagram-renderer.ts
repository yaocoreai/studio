import source from 'mermaid/dist/mermaid.min.js' with { type: 'text' }
import DOMPurify from 'dompurify'

// Only this bundled script runs in the renderer. Document text travels over
// a private port, never through srcdoc or the Studio message protocol.
const worker = `
mermaid.initialize({startOnLoad:false})
addEventListener('message', async event => {
  if(event.source !== parent || !event.ports[0]) return
  const port = event.ports[0]
  const {text,dark} = event.data
  try {
    mermaid.initialize({startOnLoad:false,securityLevel:'strict',theme:dark?'dark':'default',
      htmlLabels:false,flowchart:{htmlLabels:false},suppressErrorRendering:true,maxEdges:500})
    const {svg} = await mermaid.render('studioDiagram',text)
    port.postMessage(svg)
  } catch { port.postMessage(null) }
  finally { document.body.replaceChildren(); port.close() }
})`

function sandbox() {
  const nonce = document.querySelector<HTMLMetaElement>('meta[name=frame]')!.content
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  frame.style.cssText =
    'position:fixed;left:-4096px;top:0;width:1100px;height:900px;visibility:hidden;pointer-events:none'
  frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'"><body><script nonce="${nonce}">${source.replace(/<\/script/gi, '<\\/script')}\n${worker}</script>`
  return frame
}

export type Diagram = { url: string }

function image(raw: unknown, background: string): Diagram {
  if (typeof raw !== 'string' || raw.length > 4_000_000) throw Error()
  const svg = DOMPurify.sanitize(raw, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['a', 'image', 'foreignObject', 'animate', 'set', 'animateTransform'],
    FORBID_ATTR: ['href', 'xlink:href', 'xml:base'],
  })
  if (!svg.startsWith('<svg') || /@import|url\(\s*(?!['"]?#)/i.test(svg)) throw Error()
  const xml = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = xml.documentElement
  if (root.localName !== 'svg') throw Error()
  root.style.backgroundColor = background
  const clean = new XMLSerializer().serializeToString(root)
  return { url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(clean) }
}

// Serialize layout work because Mermaid owns a global configuration and DOM.
export function renderer() {
  let frame: HTMLIFrameElement | undefined
  let queue = Promise.resolve()
  let closed = false
  let cancel: (() => void) | undefined
  function render(text: string, dark: boolean, signal: AbortSignal) {
    const task = queue.then(async () => {
      if (
        closed ||
        signal.aborted ||
        text.length > 50000 ||
        /^\s*---\s*$|%%\s*\{|@import|url\s*\(|<\/?[a-z][^>]*>/im.test(text)
      )
        throw Error()
      const channel = new MessageChannel()
      let timer: number | undefined
      try {
        const raw = await new Promise<unknown>((resolve, reject) => {
          cancel = reject
          timer = window.setTimeout(reject, 12000)
          channel.port1.onmessage = (event) => resolve(event.data)
          const send = () => frame?.contentWindow?.postMessage({ text, dark }, '*', [channel.port2])
          if (frame) send()
          else {
            frame = sandbox()
            frame.addEventListener('load', send, { once: true })
            document.body.append(frame)
          }
        })
        signal.throwIfAborted()
        return image(raw, getComputedStyle(document.documentElement).backgroundColor)
      } catch {
        frame?.remove()
        frame = undefined
        throw Error("Cannot render diagram. Check Mermaid syntax and size limits.")
      } finally {
        clearTimeout(timer)
        channel.port1.close()
        cancel = undefined
      }
    })
    queue = task.then(
      () => {},
      () => {},
    )
    return task
  }
  return {
    render,
    close() {
      closed = true
      cancel?.()
      frame?.remove()
    },
  }
}
