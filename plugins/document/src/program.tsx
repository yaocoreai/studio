import { EmbeddedFile } from './embedded-file'
import { useMemo, useState, useEffect, useRef } from 'react'
import {
  useResourceLink,
  currentText,
  previewAsset,
  requestProvider,
  pathJoin,
  useData,
  useStudio,
  watchFiles,
  type Item,
} from '@studio/sdk'
import { InlineMessage, Button, documentStyles, useDiagrams, LoadingState, ErrorState } from '@studio/ui'
// Only expose public presentation tokens to the opaque-origin preview.
function previewTheme() {
  const root = document.documentElement
  const style = getComputedStyle(root)
  const mode = root.dataset.theme === 'dark' ? 'dark' : 'light'
  const tokens = ['surface', 'ink', 'line', 'muted', 'hover', 'link', 'studio-font']
    .map((name) => '--' + name + ':' + style.getPropertyValue('--' + name))
    .join(';')
  return {
    mode,
    labels: {
      unknown: currentText('Unknown module '),
      entry: currentText('The entry must export a React component by default'),
      loading: currentText('Rendering diagram…'),
      title: currentText('Enlarge diagram'),
      alt: currentText('Mermaid diagram'),
      error: currentText('Cannot render diagram. Check Mermaid syntax and size limits.'),
    },
    language: /^[a-zA-Z0-9_-]+$/.test(root.lang) ? root.lang : 'en',
    css: ':where(html){color-scheme:' + mode + ';' + tokens + '}',
  }
}

function PreviewFrame({
  html,
  frame,
  fragment,
  navigationId,
  path,
}: {
  html: string
  path: string
  fragment?: string
  navigationId?: string
  frame?: React.RefObject<HTMLIFrameElement | null>
}) {
  const local = useRef<HTMLIFrameElement>(null)
  const ref = frame ?? local
  // A data document has an opaque origin even with allow-same-origin. Nested
  // game frames retain their own origin for modules, storage and dev servers.
  const src = useMemo(() => 'data:text/html;charset=utf-8,' + encodeURIComponent(html), [html])
  const diagrams = useDiagrams()
  const navigate = useResourceLink()
  useEffect(() => {
    const controller = new AbortController()
    const ports = new Set<MessagePort>()
    let total = 0
    function receive(event: MessageEvent) {
      if (
        path &&
        ref.current &&
        event.source === ref.current.contentWindow &&
        typeof event.data?.documentLink === 'string'
      ) {
        if (event.data.documentLink.length <= 2048 && navigator.userActivation?.isActive) {
          navigate(path, event.data.documentLink)
        }
        return
      }
      if (
        !ref.current ||
        event.source !== ref.current.contentWindow ||
        !event.ports[0] ||
        typeof event.data?.mermaid !== 'string'
      )
        return
      const text = event.data.mermaid
      const port = event.ports[0]
      if (ports.size >= 64 || (total += text.length) > 500000) {
        port.postMessage(null)
        port.close()
        return
      }
      ports.add(port)
      diagrams.client.draw(text, controller.signal).then(
        (image) => {
          if (controller.signal.aborted) return
          port.onmessage = (e) => {
            if (e.data === 'open') diagrams.client.open(image)
          }
          port.postMessage(image.url)
        },
        () => port.postMessage(null),
      )
    }
    window.addEventListener('message', receive)
    return () => {
      window.removeEventListener('message', receive)
      controller.abort()
      ports.forEach((port) => port.close())
    }
  }, [html, diagrams.client, ref, path, navigate])
  function jump() {
    if (fragment) ref.current?.contentWindow?.postMessage({ heading: fragment }, '*')
  }
  useEffect(jump, [fragment, navigationId, ref])
  function sync() {
    ref.current?.contentWindow?.postMessage({ studioTheme: previewTheme() }, '*')
  }
  useEffect(() => {
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, {
      attributeFilter: ['data-theme', 'data-density', 'lang'],
    })
    return () => observer.disconnect()
  }, [ref])
  return (
    <>
      <iframe
        ref={ref}
        referrerPolicy="no-referrer"
        className="plugin-frame"
        title={'Interactive document preview'}
        sandbox="allow-scripts allow-same-origin allow-pointer-lock"
        allow="fullscreen; gamepad"
        src={src}
        onLoad={() => {
          sync()
          jump()
        }}
      />
      {diagrams.viewer}
    </>
  )
}

class CompilationError extends Error {}

async function preview(
  path: string,
  props: object,
  dependencies?: Set<string>,
  signal?: AbortSignal,
) {
  const [{ nonce, source }, result] = await Promise.all([
    previewAsset('preview.js'),
    requestProvider('/document-compile', { body: JSON.stringify({ path }), signal }).then((r) =>
      r.json(),
    ),
  ])
  for (const file of result.dependencies) dependencies?.add(file)
  if (result.error) {
    if (result.keepPreview) throw new CompilationError(result.error)
    throw Error(result.error)
  }
  const script =
    source +
    ';\n' +
    'document.getElementById("root").dataset.props=' +
    JSON.stringify(JSON.stringify(props)) +
    ';\n' +
    'document.getElementById("studio-theme").insertAdjacentElement("afterend",Object.assign(document.createElement("style"),{textContent:' +
    JSON.stringify(result.css) +
    '}));\n' +
    result.code
  const theme = previewTheme()
  return `<!doctype html><html lang="${theme.language}" data-theme="${theme.mode}"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src http: https:; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src data: blob:; script-src 'nonce-${nonce}'"><style id="studio-theme">${theme.css}</style><style>
:where(body){background:var(--surface);color:var(--ink);margin:0;font:var(--studio-font)/1.85 system-ui;overflow-wrap:anywhere}
:where(a){color:var(--link)}
:where(pre){background:var(--hover);overflow:auto}
${documentStyles}
</style><div id="root" class="prose markdown-preview"></div><script nonce="${nonce}">${script.replace(/<\/script/gi, '<\\/script')}</script>`
}

export function MdxPreview({ item, revision }: { item: Item; revision: string }) {
  const dependencies = useRef(new Set<string>())
  const retired = useRef<string | undefined>(undefined)
  const [generation, refresh] = useState(0)
  useEffect(
    () =>
      watchFiles((events) => {
        if (
          events.some(
            (e) => e.type === 'reset' || (e.path !== item.path && dependencies.current.has(e.path)),
          )
        )
          refresh((v) => v + 1)
      }),
    [item.path],
  )
  useEffect(
    () => () => {
      void requestProvider('/document-compile', {
        body: JSON.stringify({ path: item.path, close: true }),
      }).catch(() => {})
    },
    [item.path],
  )
  const { data, error } = useData(
    async (signal) => {
      if (item.guarded || item.sourceBlob || item.blocked || !/\.mdx$/i.test(item.path))
        throw Error('Cannot preview file')
      const files = new Set<string>()
      try {
        const html = await preview(item.path, {}, files, signal)
        if (!signal.aborted) {
          dependencies.current = files
          retired.current = undefined
        }
        return { html, path: item.path }
      } catch (error) {
        if (!signal.aborted) {
          if (!(error instanceof CompilationError)) retired.current = item.path
          for (const path of files) dependencies.current.add(path)
        }
        throw error
      }
    },
    [item.path, item.guarded, item.blocked, item.sourceBlob, revision, generation],
  )
  if (
    item.guarded ||
    item.blocked ||
    item.sourceBlob ||
    retired.current === item.path ||
    !data ||
    data.path !== item.path
  )
    return error ? (
      <ErrorState action={<Button onClick={() => refresh((v) => v + 1)}>Retry</Button>}>
        {error}
      </ErrorState>
    ) : (
      <LoadingState>Preparing preview…</LoadingState>
    )
  return (
    <>
      {error && (
        <InlineMessage as="small" kind="alert">
          {error} <Button onClick={() => refresh((v) => v + 1)}>Retry</Button>
        </InlineMessage>
      )}
      <PreviewFrame
        key={item.path}
        html={data.html}
        path={item.path}
        fragment={item.fragment}
        navigationId={item.navigationId}
      />
    </>
  )
}

export function Program({
  item,
  entry,
  props = {},
  apply,
}: {
  item: Item
  entry: string
  props?: object
  apply?: (next: object) => void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [pending, update] = useState<object>()
  useEffect(() => {
    function receive(e: MessageEvent) {
      if (
        !frame.current ||
        e.source !== frame.current.contentWindow ||
        typeof e.data?.studioNode !== 'string' ||
        e.data.studioNode.length > 65536
      )
        return
      try {
        const next = JSON.parse(e.data.studioNode)
        if (
          next &&
          typeof next === 'object' &&
          !Array.isArray(next) &&
          ['text', 'src'].every((k) => !(k in next) || typeof next[k] === 'string')
        )
          update(next)
      } catch {}
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [])

  const s = useStudio()
  const [html, render] = useState(''),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  async function run() {
    update(undefined)
    wait(true)
    fail('')
    try {
      render(await preview(pathJoin(item.path, entry), props))
    } catch (e: any) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  const editing = !!s.state['dirty:' + item.path + '/' + entry]
  return (
    <div className="column">
      <div className="flex gap-2 items-center p-1">
        <Button disabled={busy || editing} onClick={run}>
          {html ? 'Run again' : 'Start isolated preview'}
        </Button>
        {html && apply && pending && (
          <Button
            onClick={() => {
              apply(pending)
              update(undefined)
            }}
          >
            Apply node changes
          </Button>
        )}
        {html && <Button onClick={() => render('')}>View source</Button>}
      </div>
      {error && <InlineMessage as="small" kind="alert">{error}</InlineMessage>}
      {html ? (
        <PreviewFrame frame={frame} html={html} path={pathJoin(item.path, entry)} />
      ) : (
        <div className="column" inert={busy}>
          <EmbeddedFile item={item} entry={entry} />
        </div>
      )}
    </div>
  )
}
