import { useReview, useReadingPosition } from './reading'
import { prettyJSON } from './text-tools'
import { aiInstructions, fileSelection, resourceAddress, copyText } from '@studio/sdk'
import { Braces, Link2, Sparkles } from 'lucide-react'
import { useKeybinding } from '@studio/sdk'
import { preparePatch } from './patch'
import { usePublicAction } from '@studio/sdk'
import { FileSummary } from './file-summary'
import {
  Button,
  IconButton,
  GlobalPrompt,
  Textarea,
  CodeEditor,
  preloadCodeEditor,
  LoadingState,
  ErrorState,
  useLabels,
  useSaveNotice,
} from '@studio/ui'
import { TextPreview } from './text-preview'
import { FileFrame, usePreviewAction, useTextStats, useReadStart, useSmallView } from './file-frame'
import { codeLanguage } from './code'
import { Slot, readTextPreview, type Change } from '@studio/sdk'
import { useEffect, useEffectEvent, useState, useRef, useMemo } from 'react'
import { useStudio, definePlugin, useData, type Item } from '@studio/sdk'
import { Eye, Pencil, RefreshCw } from 'lucide-react'
function Editor({ item }: { item: Item }) {
  const s = useStudio(),
    [rev, refresh] = useState(0),
    [draft, type] = useState<{
      snapshot: () => string
      fallback?: string
      monaco: boolean
      light: boolean
    } | null>(null)
  const position = useReadingPosition(item, 'source')
  const restoreScroll = useRef((node: HTMLTextAreaElement | null) => {
    if (node) node.scrollTop = position.initial
  }).current
  const [caret, move] = useState({ start: 0, end: 0 })
  const [selection, select] = useState<{ start: number; end: number }>()
  function onRange(start: number, end: number) {
    move({ start, end })
    select(start < end ? { start, end } : undefined)
  }
  const [reveal, show] = useState(false)
  const onFileChange = useEffectEvent((events: Change[]) => {
    if (writing.current) return
    if (!events.some((e) => e.type === 'reset' || e.path === item.path)) return
    if (draft === null) refresh((n) => n + 1)
    else if (events.some((e) => e.path === item.path))
      s.notice('File changed on disk. Draft preserved.', 'warning')
  })
  const ready = useReadStart(item, onFileChange)
  useEffect(() => {
    if (!item.sourceBlob && !item.guarded && s.config.codeEditor !== false) preloadCodeEditor()
  }, [item.path, item.sourceBlob, item.guarded, s.config.codeEditor])
  const { data, error } = useData(
    async (signal) => (ready ? readTextPreview(s.api, item, { signal }) : undefined),
    [item.path, item.sourceBlob, rev, ready],
  )
  const t = useLabels()
  const manualReload = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (manualReload.current !== item.path || (!data && !error)) return
    manualReload.current = undefined
    s.notice(
      error ? t('Refresh failed') + ' · ' + error : t('File refreshed'),
      error ? 'error' : 'success',
    )
  }, [data, error])
  const dirty = 'dirty:' + item.path
  // A save can clear the local draft before its state update reaches the other frames.
  const [owner] = useState(() => crypto.randomUUID())
  const occupied = s.state[dirty] && s.state[dirty] !== owner
  const readOnlyReason =
    item.sourceBlob || item.readOnly
      ? data?.readOnlyReason || 'Read-only · Preview'
      : s.readonly
        ? 'Read-only · Explorer opened in read-only mode'
        : data?.editableText === false
          ? 'Read-only · File service blocks changes to this path'
          : draft === null && occupied
            ? 'Read-only · Another window has unsaved changes'
            : undefined
  const back = usePreviewAction()
  const [preview, setPreview] = useState(false)
  const locked = !!readOnlyReason || preview
  const feedback = useSaveNotice()
  const changes = useRef(0)
  const failed = useRef<number | null>(null)
  const writing = useRef(false)
  const [saving, setSaving] = useState(false)
  const [discard, confirm] = useState(false)
  const base = useRef<string | null>(null)
  const [written, remember] = useState<{
    text: string
    revision: string
    base: string
    protectedFields?: boolean
  }>()
  const current = data && written?.base === data.revision ? written : data
  const review = useReview(item, current, !!draft, reveal || !!error)
  useSmallView(
    item,
    data,
    !draft && !written && !error && !reveal && !selection && changes.current === 0,
  )
  const lightweight = useMemo(() => {
    const text = current?.text
    if (!text) return false
    if (text.length >= 512 * 1024) return true
    for (let i = 0; i < text.length;) {
      const end = text.indexOf('\n', i)
      if ((end < 0 ? text.length : end) - i >= 16000) return true
      if (end < 0) break
      i = end + 1
    }
    return false
  }, [current?.text])
  const light = draft?.light ?? lightweight
  const monaco = draft?.monaco ?? s.config.codeEditor !== false
  const [reset, remount] = useState(0)
  const [suspended, suspend] = useState(false)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      suspend(false)
      return
    }
    // Observe our own document, including when a containing project tab is hidden.
    let timer: ReturnType<typeof setTimeout>
    const observer = new IntersectionObserver((entries) => {
      clearTimeout(timer)
      if (entries[entries.length - 1].isIntersecting) suspend(false)
      else if (draft) suspend(true)
      else timer = setTimeout(() => suspend(true), 1500)
    })
    observer.observe(document.documentElement)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [draft !== null])
  const stats = useTextStats(
    suspended || item.sourceBlob || data?.preview ? undefined : current?.text,
    reset,
    draft?.snapshot,
    true,
  )
  function change(snapshot: () => string, edits?: readonly unknown[]) {
    if (!current || locked) return
    select(undefined)
    base.current ??= current.revision
    changes.current++
    stats.apply(edits ?? snapshot())
    type({ snapshot, monaco, light, fallback: edits ? undefined : snapshot() })
    if (draft === null) s.set(dirty, owner)
  }
  function reload() {
    remount((n) => n + 1)
    manualReload.current = item.path
    select(undefined)
    base.current = null
    remember(undefined)
    refresh((v) => v + 1)
    type(null)
    confirm(false)
    s.set(dirty, false)
  }
  useEffect(() => {
    if (draft === null || locked || saving || discard || failed.current === changes.current) return
    const timer = setTimeout(() => void save(true), light ? 1500 : 900)
    return () => clearTimeout(timer)
  }, [draft, locked, saving, discard, light])
  useKeybinding('files.save', () => save())
  async function save(automatic = false) {
    if (!data || draft === null || writing.current || locked || discard) return
    const generation = changes.current
    writing.current = true
    setSaving(true)
    try {
      const revision = base.current || data.revision
      const text = draft.snapshot()
      const result = await s.api('save', {
        path: item.path,
        revision,
        text,
        returnRead: true,
      })
      base.current = result.revision
      if (changes.current !== generation) return
      if (result.text !== undefined && result.text !== text) remount((n) => n + 1)
      remember({
        base: data.revision,
        revision: result.revision,
        text: result.text ?? text,
        protectedFields: result.protectedFields,
      })
      base.current = null
      type(null)
      s.set(dirty, false)
      feedback.saved('File saved', automatic)
    } catch (e: any) {
      failed.current = generation
      feedback.failed('Autosave failed. Your draft was kept.' + e.message)
    } finally {
      writing.current = false
      setSaving(false)
    }
  }
  const [patch, propose] = useState<{
    caller: string
    revision: string
    text: string
    preview: { label: string; before: string; after: string }[]
  }>()
  function togglePreview() {
    if (
      !data ||
      reveal ||
      (!back && readOnlyReason) ||
      draft !== null ||
      saving ||
      patch ||
      data.preview
    )
      return
    select(undefined)
    if (back) back()
    else setPreview(!preview)
  }
  useKeybinding('files.preview', togglePreview)
  usePublicAction('files.preview-patch', ({ path, baseRevision, edits }, caller) => {
    if (
      locked ||
      saving ||
      draft ||
      patch ||
      reveal ||
      item.path !== path ||
      item.guarded ||
      !current ||
      data?.preview ||
      current.protectedFields ||
      baseRevision !== current.revision
    )
      return false
    const result = preparePatch(current.text, edits, t('Character range'))
    if (!result) return false
    propose({ caller, revision: baseRevision, ...result })
  })
  if (draft === null && error === 'Binary file') return <FileSummary item={item} />
  if (error && draft === null) return <ErrorState>{error}</ErrorState>
  if (!data) return <LoadingState>Reading…</LoadingState>
  if (data.preview && !draft) return <TextPreview key={data.revision} item={item} first={data} />
  const address = !reveal && !draft && !current?.protectedFields && resourceAddress(item, s.root)
  const point =
    address && address.uri.startsWith('studio://file/')
      ? fileSelection(address.uri, current!.text, caret.start, caret.end)
      : undefined
  function copyLocation(ai: boolean) {
    if (point)
      void copyText(ai ? aiInstructions(point.uri) : point.uri).then(
        () => s.notice(t('Copied'), 'success'),
        (e) => s.notice(e.message, 'error'),
      )
  }
  return (
    <FileFrame
      item={item}
      kind="text"
      readOnlyReason={readOnlyReason}
      busy={draft !== null}
      suspended={suspended}
      selectionUri={point?.length ? point.uri : undefined}
      counts={stats.counts}
      status={
        <>
          {saving ? <span>{t('Saving…')}</span> : draft && <span>{t('Unsaved')}</span>}
          {current?.protectedFields && <span>{t('Protected fields')}</span>}
          {point && (
            <span>
              L{point.line}:{point.column}{point.endLine>point.line && '–L'+point.endLine}
              {point.length ? ' · ' + point.length + ' ' + t('characters') : ''}
            </span>
          )}
        </>
      }
      editor={
        !reveal && !locked
          ? {
              revision: current!.revision,
              dirty: draft !== null,
              selection: draft === null ? selection : undefined,
            }
          : undefined
      }
      leading={
        current!.protectedFields && (
          <Button disabled={draft !== null} onClick={() => show(!reveal)}>
            {reveal ? 'Back to redacted source' : 'View original temporarily'}
          </Button>
        )
      }
      tools={
        <>
          {review.button}
          {point && (
            <>
              <IconButton label={t('Copy selection location')} onClick={() => copyLocation(false)}>
                <Link2 />
              </IconButton>
              {point.length > 0 && (
                <IconButton
                  label={t('Copy selection AI instructions')}
                  onClick={() => copyLocation(true)}
                >
                  <Sparkles />
                </IconButton>
              )}
            </>
          )}
          {!reveal && !locked && item.ext.toLowerCase() === '.json' && (
            <IconButton
              label={t('Format JSON')}
              disabled={saving || !!patch}
              onClick={() => {
                const text = draft?.snapshot() ?? current!.text
                try {
                  const next = prettyJSON(text)
                  if (next !== text) {
                    change(() => next)
                    remount((v) => v + 1)
                  }
                } catch {
                  s.notice(t('Cannot format JSON'), 'error')
                }
              }}
            >
              <Braces />
            </IconButton>
          )}
          {!reveal && (back || !readOnlyReason) && (
            <IconButton
              label={preview ? 'Edit' : 'Preview'}
              disabled={draft !== null || saving || !!patch}
              onClick={togglePreview}
            >
              {preview ? <Pencil /> : <Eye />}
            </IconButton>
          )}
          {(!item.toolbarInsets || draft !== null) && (
            <IconButton
              label={'Reload'}
              disabled={saving}
              onClick={() => (draft === null ? reload() : confirm(true))}
            >
              <RefreshCw />
            </IconButton>
          )}
        </>
      }
    >
      {review.panel(draft?.snapshot)}
      {discard && (
        <GlobalPrompt
          destructive
          message={'Unsaved changes will be lost.'}
          title={'Discard unsaved changes?'}
          confirm={'Discard and reload'}
          onCancel={() => confirm(false)}
          onConfirm={reload}
        />
      )}
      {patch && (
        <GlobalPrompt
          title={patch.caller + ' · ' + item.path}
          preview={patch.preview}
          message={t('Applying these changes will autosave the file.')}
          confirm={t('Apply')}
          disabled={
            locked || draft !== null || saving || reveal || patch.revision !== current?.revision
          }
          onCancel={() => propose(undefined)}
          onConfirm={() => {
            if (
              locked ||
              draft !== null ||
              saving ||
              reveal ||
              patch.revision !== current?.revision
            )
              return
            change(() => patch.text)
            remount((n) => n + 1)
            propose(undefined)
          }}
        />
      )}
      {reveal && current!.protectedFields ? (
        <Slot name="file.afterRead" first reveal item={item} revision={current!.revision}>
          <ErrorState>Restoration service unavailable</ErrorState>
        </Slot>
      ) : monaco ? (
        <CodeEditor
          key={item.path + ':' + reset}
          initialScrollTop={position.initial}
          onScrollTop={position.record}
          language={codeLanguage(item.ext)}
          value={draft?.fallback ?? current!.text}
          lightweight={light}
          suspended={suspended}
          locked={locked}
          readOnlyMessage={readOnlyReason}
          wrap={!light && s.config.wrapLines !== false}
          onEdit={change}
          update={(value) => change(() => value)}
          selectionActions={[
            { title: t('Copy selection location'), run: () => copyLocation(false) },
            { title: t('Copy selection AI instructions'), run: () => copyLocation(true) },
          ]}
          onRange={onRange}
        />
      ) : (
        <Textarea
          className="editor"
          ref={restoreScroll}
          onScroll={(e) => position.record(e.currentTarget.scrollTop)}
          spellCheck={false}
          wrap={s.config.wrapLines === false ? 'off' : 'soft'}
          aria-label={'Text content'}
          onSelect={({ currentTarget: el }) => onRange(el.selectionStart, el.selectionEnd)}
          readOnly={locked}
          value={draft?.snapshot() ?? current!.text}
          onChange={(e) => {
            const value = e.target.value
            change(() => value)
          }}
        />
      )}
    </FileFrame>
  )
}
export default definePlugin([
  ...[
    ['markdown', 'Markdown', '.md'],
    ['text', 'Text', '.txt'],
    ['json', 'JSON', '.json'],
  ].map(([id, title, ext]) => ({
    slot: 'resource.types',
    id,
    title,
    match: { dir: false, extensions: [ext] },
    create: {
      schema: {
        type: 'object',
        properties: {},
      },
      template: id === 'json' ? {} : '',
    },
  })),
  {
    slot: 'resource.views',
    role: 'editor',
    viewerCapabilities: { preview: true, edit: true },
    inlineToolbar: true,
    id: 'text-editor',
    title: 'Text editor',
    match: {
      dir: false,
      extensions: [
        '',
        '.txt',
        '.text',
        '.log',
        '.md',
        '.mdx',
        '.markdown',
        '.rst',
        '.adoc',
        '.csv',
        '.tsv',
        '.json',
        '.jsonc',
        '.jsonl',
        '.xml',
        '.yaml',
        '.yml',
        '.toml',
        '.ini',
        '.conf',
        '.cfg',
        '.properties',
        '.sql',
        '.graphql',
        '.svg',
        '.html',
        '.htm',
        '.css',
        '.scss',
        '.sass',
        '.less',
        '.js',
        '.jsx',
        '.mjs',
        '.cjs',
        '.ts',
        '.tsx',
        '.mts',
        '.cts',
        '.vue',
        '.svelte',
        '.py',
        '.rb',
        '.php',
        '.java',
        '.kt',
        '.go',
        '.rs',
        '.c',
        '.cpp',
        '.h',
        '.hpp',
        '.cs',
        '.swift',
        '.lua',
        '.sh',
        '.bash',
        '.zsh',
        '.ps1',
        '.bat',
        '.diff',
        '.patch',
        '.obj',
        '.dxf',
      ],
    },
    order: 1000,
    view: Editor,
  },
])
