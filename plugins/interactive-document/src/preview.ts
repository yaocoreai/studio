import React from 'react'
import * as jsx from 'react/jsx-runtime'
import * as dom from 'react-dom'
import * as client from 'react-dom/client'
import { createRoot } from 'react-dom/client'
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
addEventListener('message', (event) => {
  if (event.source !== parent) return
  if (typeof event.data?.heading === 'string') {
    document.getElementById(event.data.heading)?.scrollIntoView()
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
// srcdoc has no workspace base URL. Handle fragments locally and delegate
// relative file requests to the trusted view without granting filesystem access.
function documentLinks() {
  const ids = new Set(Array.from(root.querySelectorAll('[id]'), el => el.id))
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
    } else if (href && href.length <= 2048) parent.postMessage({ documentLink: href }, '*')
  }
  root.addEventListener('click', follow)
  return () => root.removeEventListener('click', follow)
}

function Diagram({ text }: { text: string }) {
  const [src, set] = React.useState<string | null>()
  const port = React.useRef<MessagePort | null>(null)
  React.useEffect(() => {
    function render() {
      port.current?.close()
      const channel = new MessageChannel()
      port.current = channel.port1
      channel.port1.onmessage = (event) => set(event.data)
      parent.postMessage({ mermaid: text }, '*', [channel.port2])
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
        port.current?.postMessage('open')
      },
    },
    React.createElement('img', {
      src,
      alt: labels.alt,
      style: { width: '100%', maxHeight: 420, objectFit: 'contain', cursor: 'zoom-in' },
    }),
  )
}
function pre({ children }: { children: React.ReactNode }) {
  if (
    React.isValidElement<{ className?: string; children?: string }>(children) &&
    children.props.className === 'language-mermaid' &&
    typeof children.props.children === 'string'
  )
    return React.createElement(Diagram, { text: children.props.children })
  return React.createElement('pre', null, children)
}
Object.assign(window, {
  mount(
    modules: Record<string, [Function, Record<string, string>]>,
    entry: string,
    props: Record<string, unknown>,
  ) {
    const cache = new Map<string, { exports: any }>()
    function load(path: string): any {
      if (cache.has(path)) return cache.get(path)!.exports
      if (!Object.hasOwn(modules, path)) throw Error(labels.unknown + path)
      const [run, deps] = modules[path]
      const mod = { exports: {} }
      cache.set(path, mod)
      run(
        mod,
        mod.exports,
        (key: string) =>
          key === 'react'
            ? React
            : key === 'react/jsx-runtime'
              ? jsx
              : key === 'react-dom'
                ? dom
                : key === 'react-dom/client'
                  ? client
                  : load(deps[key]),
        React,
      )
      return mod.exports
    }
    const view = load(entry).default
    if (!view) throw Error(labels.entry)
    function Node() {
      React.useLayoutEffect(documentLinks, [])
      const [data, set] = React.useState(props)
      return React.createElement(view, {
        ...data,
        data,
        visible: true,
        ...(/\.mdx$/i.test(entry) ? { components: { pre } } : {}),
        onChange: (patch: object) => {
          const next = { ...data, ...patch }
          set(next)
          parent.postMessage({ studioNode: JSON.stringify(next) }, '*')
        },
      })
    }
    createRoot(root).render(React.createElement(Node))
  },
})
