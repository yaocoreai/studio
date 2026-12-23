import { ResourceLink, useResourceLink } from '@studio/sdk'
import { indexHeadings, followLink, jumpTo } from './document-links'
import { useReview, useReadingPosition } from './reading'
import { usePublicAction } from '@studio/sdk'
import { FileSummary } from './file-summary'
import { TextPreview } from './text-preview'
import { EditSourceButton, FileFrame, SourceView, useReadStart, useSmallView } from './file-frame'
import { readTextPreview } from '@studio/sdk'

import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { isValidElement, useState, useMemo, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useStudio, useData, definePlugin, Slot, type Item } from '@studio/sdk'
import {
  Button,
  documentStyles,
  MermaidDiagram,
  useDiagrams,
  EmptyState,
  LoadingState,
  ErrorState,
} from '@studio/ui'
import { BookOpen } from 'lucide-react'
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
    if (item.fragment && article.current) jumpTo(item.fragment, article.current)
  }, [text, item.fragment, item.navigationId])
  const { client, viewer } = useDiagrams()
  const components = useMemo(
    () => ({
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
    [protectedSource, client],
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
      if (item.sourceBlob || mdx || source.preview) return source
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
  useSmallView(
    item,
    data,
    !edit && !mdx && !error && !reveal && !/mermaid|!\[|<img/i.test(data?.text ?? ''),
  )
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
          {s.registry.get('resource.views', { item }).some((r) => r.id === 'text-editor') && (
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
      ) : mdx && !item.sourceBlob ? (
        <ResourceLink.Provider value={navigate}>
          <Slot name="file.preview" first item={item} revision={data.revision}>
            <EmptyState>MDX preview unavailable. You can edit the source.</EmptyState>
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
    viewerCapabilities: { preview: true, edit: true },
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
