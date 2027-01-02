import {imageSource} from './document-assets'
import { ResourceLink, useResourceLink } from '@studio/sdk/react'
import { indexHeadings, followLink, jumpTo } from './document-links'
import { useReview, useReadingPosition } from './reading'
import { usePublicAction } from '@studio/sdk/react'
import { FileSummary } from './file-summary'
import { TextPreview } from './text-preview'
import { sourceEditor, EditSourceButton, FileFrame, SourceView, useReadStart, useFileRetention } from './file-frame'
import { readTextPreview } from '@studio/sdk/react'

import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { isValidElement, useState, useMemo, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useStudio, useData, definePlugin, Slot, type Item } from '@studio/sdk/react'
import {
  Button,
  documentStyles,
  MermaidDiagram,
  useDiagrams,
  EmptyState,
  LoadingState,
  ErrorState,
} from '@studio/ui'
import { GlyphBookOpen as BookOpen } from '@studio/ui'
function EmbeddedImage({path,src,alt}:{path:string;src:string;alt:string}){
  const {root}=useStudio()
  const {data}=useData(signal=>imageSource(path,src,root,signal),[root,path,src])
  return data?<img src={data} alt={alt}/>:<span>{alt}</span>
}
function MarkdownBody({ text, item, initial }: { text: string; item: Item; initial: number }) {
  const navigate = useResourceLink()
  const protectedSource = !!item.sourceBlob
  const article = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const scroll = article.current?.parentElement
    if (scroll && !item.fragment) scroll.scrollTop = initial
  }, [item.path])
  useLayoutEffect(() => {
    if (!article.current) return
    return indexHeadings(article.current)
  }, [text])
  useLayoutEffect(() => {
    const root = article.current
    const fragment = item.fragment
    if (!root || !fragment) return
    // The embedded viewer may mount before its frame and text have their final sizes.
    // Keep the requested heading visible through reflow, until the reader takes over.
    const controller = new AbortController()
    const { signal } = controller
    const align = () => {
      if (signal.aborted) return
      const heading = root.querySelector('#' + CSS.escape(fragment))
      const bounds = heading?.getBoundingClientRect()
      if (!bounds || bounds.top < 0 || bounds.top >= innerHeight) jumpTo(fragment, root)
    }
    const observer = new ResizeObserver(align)
    const release = () => {
      controller.abort()
      observer.disconnect()
    }
    for (const event of ['pointerdown', 'wheel', 'keydown', 'touchstart'])
      window.addEventListener(event, release, { capture: true, passive: true, signal })
    jumpTo(fragment, root)
    observer.observe(root, { box: 'border-box' })
    if (root.parentElement) observer.observe(root.parentElement)
    const frame = requestAnimationFrame(align)
    return () => {
      cancelAnimationFrame(frame)
      release()
    }
  }, [text, item.fragment, item.navigationId])
  const { client, viewer } = useDiagrams()
  const components = useMemo(
    () => ({
      img: ({src,alt}:{src?:string|Blob;alt?:string})=>!protectedSource&&typeof src==='string'?
        <EmbeddedImage path={item.path} src={src} alt={alt??''}/>:<span>{alt}</span>,
      table: ({ children }: { children?: ReactNode }) => (
        <div className="document-table-scroll">
          <table>{children}</table>
        </div>
      ),
      pre: ({ children }: { children?: ReactNode }) => {
        if (
          !protectedSource &&
          isValidElement<{ className?: string; children?: string }>(children) &&
          children.props.className === 'language-mermaid' &&
          typeof children.props.children === 'string'
        )
          return <MermaidDiagram diagrams={client} text={children.props.children} />
        return <pre>{children}</pre>
      },
    }),
    [protectedSource, client, item.path],
  )
  return (
    <>
      <article
        ref={article}
        className="prose markdown-preview"
        onClick={(event) =>
          followLink(event.nativeEvent, (href) => {
            if (protectedSource) return
            navigate(item.path, href)
          })
        }
      >
        <Markdown skipHtml components={components} remarkPlugins={[remarkGfm]}>
          {text}
        </Markdown>
      </article>
      {viewer}
    </>
  )
}
function Document({ item }: { item: Item }) {
  const s = useStudio(),
    [edit, set] = useState(false)
  const navigate = useResourceLink()
  const mdx = item.ext === '.mdx'
  const [reveal, show] = useState(false)
  const [generation, bump] = useState(0)
  const ready = useReadStart(
    item,
    (events) => {
      if (events.some((e) => e.type === 'reset' || e.path === item.path)) bump((v) => v + 1)
    },
    !edit,
  )
  const { data, error } = useData(
    async (signal) => {
      if (!ready) return
      const source = await readTextPreview(s.api, item, { signal })
      // The normalize command only removes a leading BOM and converts CRLF.
      if (item.sourceBlob || mdx || source.preview || !/^\uFEFF|\r\n/.test(source.text)) return source
      return {
        ...source,
        text: await s.api('execute', {
          id: 'files',
          command: 'normalize',
          payload: source.text,
        }),
      }
    },
    [item.path, item.sourceBlob, ready, generation],
  )
  const position = useReadingPosition(item, 'preview')
  const review = useReview(item, data, false, reveal || edit || !!error)
  useFileRetention(item, data, !error && !reveal)
  usePublicAction('files.request-edit', ({ path }) => {
    if (
      item.path !== path ||
      s.readonly ||
      item.readOnly ||
      item.guarded ||
      item.sourceBlob ||
      reveal ||
      !data?.editableText ||
      data.preview
    )
      return false
    set(true)
  })
  usePublicAction('files.reveal-heading', ({ path, index }) => {
    if (edit || reveal || path !== item.path) return false
    const heading = document.querySelectorAll('h1,h2,h3,h4,h5,h6')[index]
    if (!heading) return false
    heading.scrollIntoView({ block: 'center' })
  })
  if (!edit && error === 'Binary file') return <FileSummary item={item} />
  if (!edit && !error && data?.preview)
    return <TextPreview key={data.revision} item={item} first={data} />
  if (edit) return <SourceView item={item} back={() => set(false)} />
  return (
    <FileFrame
      item={item}
      kind={mdx ? 'mdx' : 'markdown'}
      text={data?.text}
      tools={
        <>
          {review.button}
          {data?.protectedFields && (
            <Button onClick={() => show(!reveal)}>
              {reveal ? 'Back to redacted source' : 'View original temporarily'}
            </Button>
          )}
          {sourceEditor(s,item) && (
            <EditSourceButton
              item={item}
              disabled={!data?.editableText || reveal}
              onClick={() => set(true)}
            />
          )}
        </>
      }
    >
      {review.panel()}
      {reveal && data?.protectedFields ? (
        <Slot name="file.afterRead" first reveal item={item} revision={data.revision}>
          <ErrorState>Restoration service unavailable</ErrorState>
        </Slot>
      ) : error ? (
        <ErrorState>{error}</ErrorState>
      ) : !data ? (
        <LoadingState>Reading…</LoadingState>
      ) : !item.sourceBlob && (mdx || s.registry.get('file.preview', { item }).some(row => row.view)) ? (
        <ResourceLink.Provider value={navigate}>
          <Slot name="file.preview" first forwardResourceLinks item={item} revision={data.revision}>
            {mdx ? <EmptyState>MDX preview unavailable. You can edit the source.</EmptyState> :
              <MarkdownBody text={data.text} item={item} initial={position.initial} />}
          </Slot>
        </ResourceLink.Provider>
      ) : (
        <div className="scroll" onScroll={(e) => position.record(e.currentTarget.scrollTop)}>
          <style>{documentStyles}</style>
          <MarkdownBody text={data?.text || ''} item={item} initial={position.initial} />
        </div>
      )}
    </FileFrame>
  )
}
const when = ({ item }: any) => ['.md', '.markdown', '.mdx'].includes(item?.ext) && !item.dir
export default definePlugin([
  {
    id: 'markdown',
    title: 'Markdown',
    slot: 'resource.views',
    role: 'primary',
    viewerCapabilities: { preview: true, edit: true, text: true },
    inlineToolbar: true,
    match: { dir: false, extensions: ['.md', '.markdown', '.mdx'] },
    when,
    view: Document,
  },
  {
    id: 'markdown',
    slot: 'file.icon',
    surface: 'glyph',
    glyph: 'BookOpen',
    match: { dir: false, extensions: ['.md', '.markdown', '.mdx'] },
    when,
    view: ({ size }: any) => <BookOpen size={size} color="var(--link)" />,
  },
])
