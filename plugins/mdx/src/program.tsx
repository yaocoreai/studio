import { ResourceView, returnViewResult } from '@studio/sdk/react'
import { useMemo, useState, useEffect, useRef } from 'react'
import {
  usePreviewChannel,
  useResourceLink,
  currentText,
  previewAsset,
  requestProvider,
  pathJoin,
  useData,
  useStudio,
  watchFiles,
  type Item,
} from '@studio/sdk/react'
import {
  InlineMessage,
  Button,
  documentStyles,
  useDiagrams,
  LoadingState,
  ErrorState,
} from '@studio/ui'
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
  onNode,
  fragment,
  navigationId,
  path,
}: {
  html: string
  path: string
  fragment?: string
  navigationId?: string
  onNode?: (value: object) => void
}) {
  // A data document has an opaque origin even with allow-same-origin. Nested
  // game frames retain their own origin for modules, storage and dev servers.
  const src = useMemo(
    () =>
      html.startsWith('http://')
        ? html
        : 'data:text/html;charset=utf-8,' + encodeURIComponent(html),
    [html],
  )
  const diagrams = useDiagrams()
  const navigate = useResourceLink()
  const budget = useMemo(() => ({ total: 0 }), [src])
  const channel = usePreviewChannel((event, signal, reply) => {
    if (path && typeof event.data?.documentLink === 'string') {
      if (event.data.documentLink.length <= 2048 && navigator.userActivation?.isActive)
        navigate(path, event.data.documentLink)
      return
    }
    const node = event.data?.studioNode
    if (onNode && typeof node === 'string' && node.length <= 65536) {
      try {
        const next = JSON.parse(node)
        if (next && typeof next === 'object' && !Array.isArray(next) &&
          ['text', 'src'].every(k => !(k in next) || typeof next[k] === 'string')) onNode(next)
      } catch {}
      return
    }
    const text = event.data?.mermaid
    if (!reply || typeof text !== 'string') return
    if ((budget.total += text.length) > 500000) return reply.send(null)
    diagrams.client.draw(text, signal).then(image => {
      if (!signal.aborted) reply.send(image.url, action => {
        if (action === 'open') diagrams.client.open(image)
      })
    }, () => reply.send(null))
  }, src.startsWith('http://') ? { origin: new URL(src).origin } : undefined)
  function jump() {
    if (fragment) channel.send({ heading: fragment })
  }
  useEffect(jump, [fragment, navigationId])
  function sync() {
    channel.send({ studioTheme: previewTheme() })
  }
  useEffect(() => {
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, {
      attributeFilter: ['data-theme', 'data-density', 'lang'],
    })
    return () => observer.disconnect()
  }, [])
  return (
    <>
      <iframe
        key={src}
        referrerPolicy="no-referrer"
        className="plugin-frame"
        title={'Interactive document preview'}
        sandbox="allow-scripts allow-same-origin allow-pointer-lock"
        allow="fullscreen; gamepad"
        src={src}
        onLoad={event => {
          channel.open(event.currentTarget)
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
    requestProvider('/mdx-compile', {
      body: JSON.stringify({ path }),
      signal,
    }).then((r) => r.json()),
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
  const html = `<!doctype html><html lang="${theme.language}" data-theme="${theme.mode}"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src http: https:; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src data: blob:; script-src 'nonce-${nonce}'"><style id="studio-theme">${theme.css}</style><style>
:where(body){background:var(--surface);color:var(--ink);margin:0;font:var(--studio-font)/1.85 system-ui;overflow-wrap:anywhere}
:where(a){color:var(--link)}
:where(pre){background:var(--hover);overflow:auto}
${documentStyles}
</style><div id="root" class="prose markdown-preview"></div><script type="module" nonce="${nonce}">${script.replace(/<\/script/gi, '<\\/script')}</script>`
  if (!result.web) return html
  const projectHtml = html.replace(
    'img-src data: blob:; font-src data:; media-src data: blob:; connect-src data: blob:; script-src',
    "img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'",
  )
  const published = await requestProvider('/mdx-compile', {
    body: JSON.stringify({ path, html: projectHtml }),
    signal,
  }).then((r) => r.json())
  if (!published.url) throw Error(published.error || 'Cannot preview file')
  return published.url as string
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
      void requestProvider('/mdx-compile', {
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
      <ErrorState action={<Button variant="outline" onClick={() => refresh((v) => v + 1)}>Retry</Button>}>
        {error}
      </ErrorState>
    ) : (
      <LoadingState>Preparing preview…</LoadingState>
    )
  return (
    <>
      {error && (
        <InlineMessage as="small" kind="alert">
          {error} <Button variant="outline" onClick={() => refresh((v) => v + 1)}>Retry</Button>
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
  editable,
}: {
  item: Item
  entry: string
  props?: object
  editable?: boolean
}) {
  const [pending, update] = useState<object>()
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
  const path = pathJoin(item.path, entry)
  const { data: entries, error: listingError } = useData<Item[]>(
    (signal) => s.api('list', { path: path.slice(0, path.lastIndexOf('/')) }, signal),
    [path],
  )
  const file = entries?.find(
    (f) => f.path === path && !f.dir && !f.guarded && !f.blocked && !f.sourceBlob,
  )
  const editing = !!s.state['dirty:' + path]
  if (listingError || (entries && !file))
    return <ErrorState>{listingError || currentText('Access denied')}</ErrorState>
  if (!file) return <LoadingState>Reading…</LoadingState>
  return (
    <div className="column">
      <div className="flex flex-wrap gap-2 items-center p-1">
        <Button variant="outline" wrap disabled={busy || editing} onClick={run}>
          {html ? 'Run again' : 'Start isolated preview'}
        </Button>
        {html && editable && pending && (
          <Button
            variant="primary" wrap
            onClick={() => {
              returnViewResult(pending)
              update(undefined)
            }}
          >
            Apply node changes
          </Button>
        )}
        {html && <Button variant="outline" wrap onClick={() => render('')}>View source</Button>}
      </div>
      {error && (
        <InlineMessage as="small" kind="alert">
          {error}
        </InlineMessage>
      )}
      {html ? (
        <PreviewFrame onNode={editable ? update : undefined} html={html} path={pathJoin(item.path, entry)} />
      ) : (
        <div className="column" inert={busy}>
          <ResourceView item={{ ...file, readOnly: true }} />
        </div>
      )}
    </div>
  )
}
