import { connectPreview } from '@studio/sdk/dom'
import bundledReact from 'react'
let React = bundledReact
import * as jsx from 'react/jsx-runtime'
import * as dom from 'react-dom'
import * as client from 'react-dom/client'
const root = document.getElementById('root')!
let labels = {
  unknown: 'Unknown module ',
  entry: 'The entry must export a React component by default',
  loading: 'Rendering diagram…',
  title: 'Enlarge diagram',
  alt: 'Mermaid diagram',
  error: 'Cannot render diagram. Check Mermaid syntax and size limits.',
}
const themeStyle = document.getElementById('studio-theme')!
// The frame can load before React assigns IDs to the rendered headings.
let pendingHeading = ''
const alignHeading = () => {
  if (!pendingHeading) return
  const target = document.getElementById(pendingHeading)
  if (!target) return
  const { top, bottom } = target.getBoundingClientRect()
  if (top < 0 || bottom > innerHeight) target.scrollIntoView()
}
const headingObserver = new ResizeObserver(alignHeading)
function releaseHeading() {
  pendingHeading = ''
  headingObserver.disconnect()
}
for (const event of ['pointerdown', 'wheel', 'keydown', 'touchstart'])
  window.addEventListener(event, releaseHeading, { capture: true, passive: true })
function revealHeading() {
  if (!pendingHeading) return
  headingObserver.observe(root)
  headingObserver.observe(document.documentElement)
  document.getElementById(pendingHeading)?.scrollIntoView()
  requestAnimationFrame(alignHeading)
}
const host = connectPreview((event) => {
  if (typeof event.data?.heading === 'string') {
    pendingHeading = event.data.heading
    revealHeading()
    return
  }
  const theme = event.data?.studioTheme
  if (!theme || !['light', 'dark'].includes(theme.mode) || typeof theme.css !== 'string') return
  const language = theme.language || 'en'
  const updated = labels.loading !== theme.labels?.loading
  if (theme.labels) labels = theme.labels
  const changed =
    updated ||
    document.documentElement.dataset.theme !== theme.mode ||
    language !== document.documentElement.lang
  document.documentElement.lang = language
  document.documentElement.dataset.theme = theme.mode
  if (changed) dispatchEvent(new Event('studio-theme'))
  themeStyle.textContent = theme.css
})
addEventListener('error', (event) => {
  root.textContent = event.message
})
// The preview has no explorer base URL. Handle fragments locally and delegate
// relative file requests to the trusted view without granting filesystem access.
function documentLinks() {
  const ids = new Set(Array.from(root.querySelectorAll('[id]'), (el) => el.id))
  for (const heading of root.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    const base = heading.textContent
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '')
      .replace(/ /g, '-')
    if (!base || heading.id) continue
    let id = base
    for (let i = 1; ids.has(id); i++) id = base + '-' + i
    heading.id = id
    ids.add(id)
  }
  revealHeading()
  function follow(event: MouseEvent) {
    if (!event.isTrusted || event.defaultPrevented || !(event.target instanceof Element)) return
    const href = event.target.closest('a')?.getAttribute('href')
    if (href == null) return
    event.preventDefault()
    if (href.startsWith('#')) {
      try {
        document.getElementById(decodeURIComponent(href.slice(1)))?.scrollIntoView()
      } catch {
        return
      }
    } else if (href && href.length <= 2048) host.send({ documentLink: href })
  }
  root.addEventListener('click', follow)
  return () => root.removeEventListener('click', follow)
}

function Diagram({ text }: { text: string }) {
  const [src, set] = React.useState<string | null>()
  const port = React.useRef<ReturnType<typeof host.request> | null>(null)
  React.useEffect(() => {
    function render() {
      port.current?.close()
      port.current = host.request({ mermaid: text }, value => set(typeof value === 'string' ? value : null))
    }
    render()
    addEventListener('studio-theme', render)
    return () => {
      port.current?.close()
      removeEventListener('studio-theme', render)
    }
  }, [text])

  if (src === undefined) return React.createElement('span', null, labels.loading)
  if (!src) return React.createElement('pre', null, labels.error + '\n' + text)
  return React.createElement(
    'a',
    {
      href: '#diagram',
      title: labels.title,
      onClick: (e: React.MouseEvent) => {
        e.preventDefault()
        port.current?.send('open')
      },
    },
    React.createElement('img', {
      src,
      alt: labels.alt,
      style: { width: '100%', maxHeight: 420, objectFit: 'contain', cursor: 'zoom-in' },
    }),
  )
}
// Each runnable fence gets its own DOM and module cache. Only the selected
// module runs in the child, never the enclosing document's entry.
const runtime = document.querySelector('script[type="module"]') as HTMLScriptElement
function Live({ id }: { id: string }) {
  const srcDoc = React.useMemo(() => {
    const script = '<script type="module" nonce="' + runtime.nonce + '">' + runtime.textContent + '</script>'
    return (
      '<!doctype html><meta charset="utf-8"><style id="studio-theme">' +
      themeStyle.textContent +
      '</style><style>body{margin:0;color:var(--ink);background:var(--surface);font-family:system-ui}</style>' +
      '<div id="root" data-live="' +
      id +
      '"></div>' +
      script
    )
  }, [id])
  return React.createElement('iframe', {
    title: id,
    srcDoc,
    sandbox: 'allow-scripts',
    style: { width: '100%', height: 240, border: 0 },
  })
}
function pre({ children }: { children: React.ReactNode }) {
  if (
    React.isValidElement<{ className?: string; children?: string }>(children) &&
    children.props.className === 'language-studio-live' &&
    typeof children.props.children === 'string' &&
    /^live:\d+$/.test(children.props.children.trim())
  )
    return React.createElement(Live, { id: children.props.children.trim() })
  if (
    React.isValidElement<{ className?: string; children?: string }>(children) &&
    children.props.className === 'language-mermaid' &&
    typeof children.props.children === 'string'
  )
    return React.createElement(Diagram, { text: children.props.children })
  return React.createElement('pre', null, children)
}
Object.assign(window, {
  studioReact: {
    react: bundledReact,
    'react/jsx-runtime': jsx,
    'react-dom': dom,
    'react-dom/client': client,
  },
  async studioMount(
    entries: Record<string, () => Promise<{ default?: React.ElementType }>>,
    react: typeof bundledReact,
    createRoot: typeof client.createRoot,
  ) {
    React = react
    Object.assign(window, { React })
    const props: Record<string, unknown> = JSON.parse(root.dataset.props || '{}')
    const live = root.dataset.live
    const view = (await entries[live || 'main']()).default
    // Dynamic import of a side-effect-only CommonJS fence exposes an empty default.
    if (live && (!view || (typeof view === 'object' && !('$$typeof' in view)))) return
    if (!view) throw Error(labels.entry)
    const Component = view
    function Node() {
      React.useLayoutEffect(documentLinks, [])
      const [data, set] = React.useState(props)
      return React.createElement(Component, {
        ...data,
        data,
        visible: true,
        ...(!live ? { components: { pre } } : {}),
        onChange: (patch: object) => {
          const next = { ...data, ...patch }
          set(next)
          host.send({ studioNode: JSON.stringify(next) })
        },
      })
    }
    createRoot(root).render(React.createElement(Node))
  },
})
