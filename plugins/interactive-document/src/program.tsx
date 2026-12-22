import { EmbeddedFile } from './embedded-file'
import { useState, useEffect, useRef } from 'react'
import {
  useResourceLink,
  currentText,
  previewAsset,
  pathJoin,
  useData,
  useStudio,
  watchFiles,
  type Item,
} from '@studio/sdk'
import {
  Button,
  documentStyles,
  useDiagrams,
  LoadingState,
  ErrorState,
} from '@studio/ui'
type Reader = (path: string) => Promise<string>

// Only relative project modules and the embedded React runtime are available.
async function compile(
  entry: string,
  read: Reader,
  list: (path: string) => Promise<Item[]>,
  props: object,
) {
  const { transform } = await import('sucrase')
  const modules = new Map<string, string>()
  const listing = new Map<string, Item[]>()
  async function resolve(parts: string[]): Promise<string> {
    const name = parts.at(-1)!
    const dir = parts.slice(0, -1).join('/')
    if (!listing.has(dir)) listing.set(dir, await list(dir))
    const files = listing.get(dir)!
    for (const ext of ['', '.tsx', '.ts', '.jsx', '.js', '.mjs', '.mdx', '.json', '.css']) {
      if (files.some((f) => !f.dir && f.name === name + ext))
        return [...parts.slice(0, -1), name + ext].join('/')
    }
    if (name !== 'index' && files.some((f) => f.dir && f.name === name))
      return resolve([...parts, 'index']) as Promise<string>
    throw Error('Module not found ' + parts.join('/'))
  }
  let length = 0
  async function collect(path: string) {
    if (modules.has(path)) return
    if (modules.size >= 64) throw Error('Too many project modules')
    modules.set(path, '')
    const source = await read(path)
    length += source.length
    if (length > 2_000_000) throw Error('Project sources are too large')
    const input = /\.mdx$/i.test(path)
      ? String(await (await import('@mdx-js/mdx')).compile({ path, value: source }))
      : source
    const code = path.endsWith('.css')
      ? 'const style=document.createElement("style");style.textContent=' +
        JSON.stringify(source) +
        ';document.head.append(style);'
      : path.endsWith('.json')
        ? 'module.exports=JSON.parse(' + JSON.stringify(JSON.stringify(JSON.parse(source))) + ');'
        : transform(input, {
            transforms: ['jsx', 'imports', 'typescript'],
            production: true,
            filePath: path,
          }).code
    const deps: Record<string, string> = {}
    for (const m of code.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      const id = m[1]
      if (['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'].includes(id)) continue
      if (!id.startsWith('./') && !id.startsWith('../')) throw Error('Missing dependency ' + id)
      const parts = path.split('/').slice(0, -1)
      for (const part of id.split('/')) {
        if (!part || part.includes('\\')) throw Error('Invalid module path')
        if (part === '.') continue
        if (part === '..') {
          if (!parts.length) throw Error('Module path outside the project')
          parts.pop()
        } else parts.push(part)
      }
      const child = await resolve(parts)
      deps[id] = child
      await collect(child)
    }
    modules.set(
      path,
      JSON.stringify(path) +
        ':[function(module,exports,require,React){\n' +
        code +
        '\n},' +
        JSON.stringify(deps) +
        ']',
    )
  }
  await collect(entry)
  return (
    'mount({' +
    Array.from(modules.values()).join(',') +
    '},' +
    JSON.stringify(entry) +
    ',JSON.parse(' +
    JSON.stringify(JSON.stringify(props)) +
    '))'
  )
}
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
        sandbox="allow-scripts"
        srcDoc={html}
        onLoad={() => {
          sync()
          jump()
        }}
      />
      {diagrams.viewer}
    </>
  )
}

async function preview(
  s: ReturnType<typeof useStudio>,
  root: string,
  entry: string,
  props: object,
  dependencies?: Set<string>,
) {
  const { nonce, source } = await previewAsset('preview.js')
  const code = await compile(
    entry,
    async (path) => {
      const file = pathJoin(root, path)
      dependencies?.add(file)
      return (await s.api('read', { path: file })).text
    },
    async (path) => {
      if (!root) throw Error('Use local modules inside an .ai project')
      const files: Item[] = await s.api('list', {
        path: path ? pathJoin(root, path) : root,
      })
      return files.filter((file) => !file.blocked && !file.guarded)
    },
    props,
  )
  const script = source + ';\n' + code
  const theme = previewTheme()
  const mdx = /\.mdx$/i.test(entry)
  return `<!doctype html><html lang="${theme.language}" data-theme="${theme.mode}"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-${nonce}'"><style id="studio-theme">${theme.css}</style><style>
:where(body){background:var(--surface);color:var(--ink);margin:0;font:var(--studio-font)/1.85 system-ui;overflow-wrap:anywhere}
:where(a){color:var(--link)}
:where(pre){background:var(--hover);overflow:auto}
${mdx ? documentStyles : ':where(body){padding:18px}'}
</style><div id="root" class="${mdx ? 'prose markdown-preview' : ''}"></div><script nonce="${nonce}">${script.replace(/<\/script/gi, '<\\/script')}</script>`
}

export function MdxPreview({ item, revision }: { item: Item; revision: string }) {
  const s = useStudio()
  const dependencies = useRef(new Set<string>())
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
  const { data, error } = useData(async () => {
    if (item.guarded || item.sourceBlob || item.blocked || !/\.mdx$/i.test(item.path))
      throw Error('Cannot preview file')
    const parts = item.path.split('/')
    if (parts.some((part) => !part || part === '.' || part === '..' || part.includes('\\')))
      throw Error('Invalid path')
    const boundary = parts.reduce((n, part, i) => (/\.ai$/i.test(part) ? i + 1 : n), 0)
    const root = parts.slice(0, boundary).join('/')
    const entry = parts.slice(boundary).join('/')
    const files = (dependencies.current = new Set<string>())
    return preview(s, root, entry, {}, files)
  }, [item.path, revision, generation])
  if (error) return <ErrorState>{error}</ErrorState>
  if (!data) return <LoadingState>Preparing preview…</LoadingState>
  return <PreviewFrame key={item.path} html={data} path={item.path} fragment={item.fragment} navigationId={item.navigationId} />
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
      render(await preview(s, item.path, entry, props))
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
      {error && <small role="alert">{error}</small>}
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
