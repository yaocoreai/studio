import { useState, useEffect, useRef } from 'react'
import {
  readTextPreview,
  resolveViewer,
  useStudio,
  useData,
  type Item,
  type TextPreviewResult,
  ResourceView,
} from '@studio/sdk'
import {
  ResourceLinks,
  CodeEditor,
  Button,
  IconButton,
  ErrorState,
  EmptyState,
  LoadingState,
  Toolbar,
  SelectField,
  useLabels,
} from '@studio/ui'
import { ArrowLeftRight, Columns2, Link2 } from 'lucide-react'
import { useReadStart } from './file-frame'
import { pairFor, sameType } from './difference'

export function permitted(data?: TextPreviewResult) {
  return !!data && !data.preview && !data.protectedFields && data.text.length <= 512000
}
export function eligible(item: Item) {
  return !!item.path && !item.dir && !item.blocked && !item.guarded && !item.sourceBlob
}

export function DifferenceMode() {
  const s = useStudio()
  const t = useLabels()
  const files: Item[] = Array.isArray(s.state.tabs) ? s.state.tabs.filter(eligible) : []
  const [choice, setChoice] = useState<{ active: string; left?: string; right?: string }>({
    active: s.state.active,
    left: s.state.differencePair?.left,
    right: s.state.differencePair?.right,
  })
  // A fallback after closing a tab is not a new file selection.
  const followTab =
    choice.active !== s.state.active &&
    choice.right !== s.state.active &&
    (!choice.active || files.some((file) => file.path === choice.active))
  const [a, b] = pairFor(files, s.state.active, followTab ? undefined : choice.left, choice.right)
  function select(left?: string, right?: string) {
    setChoice({ active: s.state.active, left, right })
  }
  useEffect(() => {
    if (choice.active !== s.state.active || choice.left !== a?.path || choice.right !== b?.path)
      select(a?.path, b?.path)
    const saved = s.state.differencePair
    if (saved?.left !== a?.path || saved?.right !== b?.path)
      s.set('differencePair', { left: a?.path, right: b?.path })
  }, [a?.path, b?.path, s.state.active])
  function picker(left: boolean) {
    const value = left ? a : b
    const excluded = left ? b : a
    return (
      <SelectField
        key={left ? 'left' : 'right'}
        className="w-full"
        label={left ? t('Left file') : t('Right file')}
        value={value?.path ?? ''}
        disabled={!value}
        items={
          value
            ? files.filter((i) => i !== excluded).map((i) => ({ label: i.path, value: i.path }))
            : [{ label: t('Select a file'), value: '' }]
        }
        onValueChange={(path) => (left ? select(path, b?.path) : select(a?.path, path))}
      />
    )
  }
  return (
    <ResourceLinks open={(file) => s.run('workspace.open', file)}>
      <div className="column" data-difference-mode>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b p-2">
          {picker(true)}
          <IconButton
            label={t('Swap sides')}
            disabled={!b}
            onClick={() => select(b?.path, a?.path)}
          >
            <ArrowLeftRight />
          </IconButton>
          {picker(false)}
        </div>
        {a && b ? (
          <Pair key={JSON.stringify([a.path, b.path])} left={a} right={b} />
        ) : (
          <EmptyState>{t('Open two file tabs to compare')}</EmptyState>
        )}
      </div>
    </ResourceLinks>
  )
}

function useSide(item: Item) {
  const s = useStudio()
  const viewer = resolveViewer(s, item).current
  const editor = s.registry
    .get('resource.views', { item })
    .find((row) => row.owner === 'files' && row.id === 'text-editor')
  const text =
    !!editor &&
    viewer?.owner === 'files' &&
    ['text-editor', 'markdown'].includes(viewer.id)
  const [version, refresh] = useState(0)
  const ready = useReadStart(
    item,
    (events) => {
      if (events.some((e) => e.type === 'reset' || e.path === item.path)) refresh((v) => v + 1)
    },
    text,
  )
  const result = useData(
    async (signal) =>
      text && ready ? readTextPreview(s.api, { path: item.path }, { signal }) : undefined,
    [text, ready, version, item.path],
  )
  return { ...result, item, text }
}
type Side = ReturnType<typeof useSide>

function Pair({ left, right }: { left: Item; right: Item }) {
  const t = useLabels()
  const a = useSide(left),
    b = useSide(right)
  const [linked, link] = useState(false)
  const [diff, toggle] = useState(false)
  const scrolling = useRef(new WeakMap<HTMLElement, number>())
  const texts = [a, b].every((i) => i.text && !i.error && i.data && !i.data.preview)
  const supported = texts && sameType(left, right) && permitted(a.data) && permitted(b.data)
  const showing = supported && diff
  useEffect(() => {
    if (!supported) toggle(false)
  }, [supported])
  function sync(el: HTMLElement) {
    if (!linked) return
    const pending = scrolling.current
    const expected = pending.get(el)
    pending.delete(el)
    if (expected !== undefined && Math.abs(el.scrollTop - expected) < 1) return
    const range = el.scrollHeight - el.clientHeight
    if (range <= 0) return
    const other = el.closest('[data-pair]')?.querySelectorAll<HTMLElement>('[data-compare-text]')
    other?.forEach((node) => {
      if (node === el) return
      node.scrollTop = (el.scrollTop / range) * (node.scrollHeight - node.clientHeight)
      pending.set(node, node.scrollTop)
    })
  }
  function side({ item, text, data, error }: Side) {
    if (!text || data?.preview || error === 'Binary file')
      return (
        <ResourceView item={{ ...item, readOnly: true }}>
          <ErrorState>{item.path}</ErrorState>
        </ResourceView>
      )
    if (error) return <ErrorState>{error}</ErrorState>
    if (!data) return <LoadingState>{t('Loading…')}</LoadingState>
    return (
      <pre
        tabIndex={0}
        data-compare-text
        aria-label={item.path}
        onScroll={(e) => sync(e.currentTarget)}
        className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] p-4 text-sm leading-6"
      >
        {data.text}
      </pre>
    )
  }
  return (
    <>
      <div className="bar pl-1!">
        <Toolbar className="min-w-0 self-stretch overflow-x-auto px-1 [scrollbar-width:none]">
          {supported && (
            <Button
              variant={showing ? 'secondary' : 'outline'}
              aria-pressed={showing}
              onClick={() => toggle(!showing)}
            >
              <Columns2 />
              {t('Highlight differences')}
            </Button>
          )}
          {texts && !showing && (
            <IconButton
              label={t('Sync scrolling')}
              aria-pressed={linked}
              onClick={() => link(!linked)}
            >
              <Link2 />
            </IconButton>
          )}
        </Toolbar>
        <span className="truncate text-xs text-muted-foreground">{t('Saved versions only')}</span>
      </div>
      {showing && (
        <CodeEditor
          original={a.data!.text}
          value={b.data!.text}
          locked
          language="plaintext"
          update={() => {}}
        />
      )}
      <div hidden={showing} data-pair className="min-h-0 flex-1 overflow-auto">
        <div className="grid h-full min-w-[480px] grid-cols-2 divide-x">
          {[a, b].map((i) => (
            <div key={i.item.path} className="column overflow-hidden">
              {side(i)}
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
