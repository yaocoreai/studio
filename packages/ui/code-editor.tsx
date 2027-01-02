import { useEffect, useRef, useState } from 'react'
import { useStudio } from '@studio/sdk/react'
import { LoadingState } from './empty-state'
import { useLabels } from './workbench'

type Monaco = typeof import('monaco-editor')
let loading: Promise<Monaco> | undefined
function loadEditor() {
  if (loading) return loading
  const workers: Record<string, string> = {
    typescript: 'ts',
    javascript: 'ts',
    css: 'css',
    less: 'css',
    scss: 'css',
    html: 'html',
    handlebars: 'html',
    razor: 'html',
    json: 'json',
  }
  window.MonacoEnvironment = {
    getWorker: (_, label) =>
      new Worker('/monaco/' + (workers[label] || 'editor') + '.js', { type: 'module' }),
  }
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = '/monaco/monaco.css'
  const styles = new Promise<void>((resolve, reject) => {
    link.onload = () => resolve()
    link.onerror = reject
    document.head.append(link)
  })
  const url = '/monaco/monaco.js'
  loading = Promise.all([import(url), styles])
    .then(([api]) => api as Monaco)
    .catch((error) => {
      link.remove()
      loading = undefined
      throw error
    })
  return loading
}

export function preloadCodeEditor() {
  void loadEditor().catch(() => {})
}

type Props = {
  value: string
  language: string
  locked?: boolean
  readOnlyMessage?: string
  wrap?: boolean
  lightweight?: boolean
  suspended?: boolean
  // The editor owns the buffer until an explicit snapshot is needed.
  onEdit?: (
    snapshot: () => string,
    edits: readonly { rangeOffset: number; rangeLength: number; text: string }[],
  ) => void
  update: (text: string) => void
  save?: () => void
  selectionActions?: {title:string;run:()=>void}[]
  /** Move the caret using a zero-based UTF-16 offset with LF line endings. */
  reveal?: { offset: number }
  onRange?: (start: number, end: number) => void
  demo?: boolean
  original?: string
  initialScrollTop?: number
  onScrollTop?: (value: number) => void
}

export function CodeEditor(props: Props) {
  const { config } = useStudio()
  const t = useLabels()
  const label = t('Code editor')
  const fallback = useRef<HTMLTextAreaElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  latest.current = props
  const [api, ready] = useState<Monaco>()
  const [failed, fail] = useState(false)
  const editor = useRef<import('monaco-editor').editor.IStandaloneCodeEditor | null>(null)
  const comparison = useRef<import('monaco-editor').editor.IStandaloneDiffEditor | null>(null)
  const syncing = useRef(false)
  const { value, language, locked, wrap, demo, lightweight } = props
  const model = useRef<import('monaco-editor').editor.ITextModel | null>(null)
  const viewState = useRef<import('monaco-editor').editor.ICodeEditorViewState | null>(null)
  const snapshot = useRef<{ version: number; text: string } | null>(null)
  useEffect(() => {
    let active = true
    loadEditor().then(
      (module) => {
        if (active) ready(module)
      },
      () => {
        if (active) fail(true)
      },
    )
    return () => {
      active = false
    }
  }, [])
  // The model owns undo history and remains available to an in-flight save
  // even when a hidden tab releases the editor and its DOM.
  useEffect(() => {
    if (!api) return
    const buffer = api.editor.createModel(
      latest.current.value,
      lightweight ? 'plaintext' : language,
    )
    model.current = buffer
    const read = () => {
      const version = buffer.getVersionId()
      if (snapshot.current?.version !== version)
        snapshot.current = { version, text: buffer.getValue() }
      return snapshot.current.text
    }
    const listener = buffer.onDidChangeContent((event) => {
      if (syncing.current || latest.current.locked) return
      if (latest.current.onEdit) latest.current.onEdit(read, event.changes)
      else latest.current.update(read())
    })
    return () => {
      listener.dispose()
      snapshot.current = null
      viewState.current = null
      model.current = null
      // The model effect cleans up before the view effect on unmount.
      comparison.current?.setModel(null)
      buffer.dispose()
    }
  }, [api, language, lightweight])
  useEffect(() => {
    if (!api || !host.current || !model.current || props.suspended) return
    if (props.original !== undefined) {
      const original = api.editor.createModel(props.original, 'plaintext')
      const diff = api.editor.createDiffEditor(host.current, {
        automaticLayout: true,
        readOnly: true,
        originalEditable: false,
        renderSideBySide: true,
        renderSideBySideInlineBreakpoint: 600,
        ignoreTrimWhitespace: false,
        scrollBeyondLastLine: false,
        minimap: { enabled: false },
        wordWrap: 'on',
        links: false,
        renderMarginRevertIcon: false,
        renderGutterMenu: false,
      })
      comparison.current = diff
      diff.setModel({ original, modified: model.current })
      return () => {
        comparison.current = null
        diff.setModel(null)
        diff.dispose()
        original.dispose()
      }
    }
    const view = api.editor.create(host.current, {
      model: model.current,
      automaticLayout: true,
      // Avoid pending word highlights when plain text is closed or relocked.
      occurrencesHighlight: lightweight || language === 'plaintext' ? 'off' : 'singleFile',
      readOnly: !!latest.current.locked,
      scrollBeyondLastLine: false,
      minimap: { enabled: !demo && !lightweight, renderCharacters: false, maxColumn: 80 },
      padding: { top: 10, bottom: 10 },
      tabSize: 2,
      fontFamily: '"Geist Mono", Menlo, Consolas, monospace',
      lineNumbersMinChars: 3,
      folding: !lightweight,
      links: false,
      bracketPairColorization: { enabled: !lightweight },
      stickyScroll: { enabled: !demo && !lightweight },
      scrollbar: { alwaysConsumeMouseWheel: !demo },
    })
    latest.current.selectionActions?.forEach(({title}, index) => view.addAction({
      id: 'studio.selection.' + index, label:title, contextMenuGroupId:'9_cutcopypaste',
      precondition:'editorHasSelection && !editorReadonly',
      run:()=>latest.current.selectionActions?.[index]?.run(),
    }))
    editor.current = view
    if (viewState.current) view.restoreViewState(viewState.current)
    else if (latest.current.initialScrollTop) view.setScrollTop(latest.current.initialScrollTop)
    const scrolling = view.onDidScrollChange((e) => {
      if (e.scrollTopChanged && !syncing.current) latest.current.onScrollTop?.(e.scrollTop)
    })
    const selection = view.onDidChangeCursorSelection(({ selection }) => {
      const model = view.getModel()
      if (!model || !latest.current.onRange) return
      const offset = (position: import('monaco-editor').Position) =>
        model.getOffsetAt(position) - (model.getEOL().length - 1) * (position.lineNumber - 1)
      latest.current.onRange(
        offset(selection.getStartPosition()),
        offset(selection.getEndPosition()),
      )
    })
    if (latest.current.save)
      view.addCommand(api.KeyMod.CtrlCmd | api.KeyCode.KeyS, () => latest.current.save?.())
    return () => {
      scrolling.dispose()
      selection.dispose()
      if (view.getModel()) viewState.current = view.saveViewState()
      view.dispose()
      editor.current = null
    }
  }, [api, language, demo, lightweight, props.suspended, props.original])
  useEffect(() => {
    const buffer = model.current
    if (!buffer) return
    if (snapshot.current?.version === buffer.getVersionId() && snapshot.current?.text === value)
      return

    if (buffer.getValue() === value) return
    syncing.current = true
    try {
      const position = editor.current?.saveViewState()
      buffer.setValue(value)
      if (position) editor.current?.restoreViewState(position)
    } finally {
      syncing.current = false
    }
  }, [api, value, language, lightweight])
  useEffect(() => {
    if (!api) return
    api.editor.setTheme(config.theme === 'dark' ? 'vs-dark' : 'vs')
    editor.current?.updateOptions({
      ariaLabel: label,
      readOnly: !!locked,
      readOnlyMessage: props.readOnlyMessage ? { value: props.readOnlyMessage } : undefined,
      wordWrap: wrap ? 'on' : 'off',
      fontSize: Math.round(((config.fontSize || 16) * (config.compact === true ? 13 : 14)) / 16),
    })
  }, [
    api,
    language,
    lightweight,
    demo,
    locked,
    props.suspended,
    props.readOnlyMessage,
    wrap,
    label,
    config.theme,
    config.fontSize,
    config.compact,
  ])
  useEffect(() => {
    const offset = props.reveal?.offset
    if (offset === undefined || !Number.isSafeInteger(offset) || offset < 0) return
    const el = fallback.current
    if (el && offset <= el.value.length) {
      el.focus()
      el.setSelectionRange(offset, offset)
      return
    }
    const view = editor.current
    const buffer = view?.getModel()
    if (!view || !buffer) return
    const normalized = buffer.getValue().replace(/\r\n/g, '\n')
    if (offset > normalized.length) return
    const position = buffer.getPositionAt(
      offset + (buffer.getEOL().length - 1) * (normalized.slice(0, offset).split('\n').length - 1),
    )
    view.setPosition(position)
    view.revealPositionInCenter(position)
    view.focus()
  }, [api, failed, props.reveal, props.suspended, language, lightweight])
  if (failed && props.original !== undefined)
    return <p role="alert">{t('Loading failed')}</p>
  if (failed)
    return (
      <textarea
        ref={fallback}
        className="editor"
        aria-label={label}
        readOnly={locked}
        onSelect={({ currentTarget: el }) => props.onRange?.(el.selectionStart, el.selectionEnd)}
        value={value}
        wrap={wrap ? 'soft' : 'off'}
        onChange={(e) => props.update(e.target.value)}
        onKeyDown={(e) => {
          if (props.save && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
            e.preventDefault()
            props.save?.()
          }
        }}
      />
    )
  return (
    <div className="relative min-h-0 min-w-0 flex-1 w-full h-full overflow-hidden">
      {!api && (
        <LoadingState className="h-full">{t('Loading editor…')}</LoadingState>
      )}
      <div ref={host} className="absolute inset-0" />
    </div>
  )
}
