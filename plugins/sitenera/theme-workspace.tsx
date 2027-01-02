import { InlineMessage, ViewState } from '@studio/ui'
import { useEffect, useMemo, useRef, useState } from 'react'
import { StudioEmbed, usePreviewChannel, useStudio, type Item, type projectFiles } from '@studio/sdk/react'
import { Button, CodeEditor, Tree } from '@studio/ui'
import labels from './languages/studio-delivery.json'
import messages from './languages/messages.json'
import type { Sources } from './theme-source'

export type ThemeSnapshot = {
  remote?: Set<string>
  theme: string
  sources: Sources
  revisions: Map<string, string>
}

function folders(sources: Sources) {
  const tree = new Map<string, Item[]>([['', []]])
  for (const [path, value] of Object.entries(sources)) {
    if (typeof value !== 'string') continue
    let parent = ''
    const parts = path.split('/')
    parts.forEach((name, index) => {
      const dir = index < parts.length - 1
      const key = parent ? parent + '/' + name : name
      if (!dir || !tree.has(key)) {
        tree.get(parent)!.push({ name, path: key, dir, ext: dir ? '' : name.split('.').at(-1)! })
        if (dir) tree.set(key, [])
      }
      parent = key
    })
  }
  for (const rows of tree.values())
    rows.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name))
  return tree
}

function language(path: string) {
  const ext = path.split('.').at(-1)!
  if (['ts', 'tsx'].includes(ext)) return 'typescript'
  if (['js', 'jsx', 'mjs'].includes(ext)) return 'javascript'
  if (['astro', 'svg'].includes(ext)) return 'html'
  if (['md', 'mdx'].includes(ext)) return 'markdown'
  return ext
}

type Position = { path: string; start: number; end: number }
function Viewport({
  highlight,
  pick,
  url,
  frame,
  title,
  mobile,
}: {
  highlight: { enabled: boolean; path?: string; start?: number; end?: number }
  pick: (position: Pick) => void
  url: string
  frame: number
  title: string
  mobile: boolean
}) {
  const local = /^http:\/\/127\.0\.0\.1:\d+\/$/.test(url)
  const channel = usePreviewChannel(({ data }) => {
    if (data && typeof data.path === 'string' && typeof data.tag === 'string' &&
        typeof data.route === 'string' && [data.start, data.end, data.instance].every(Number.isSafeInteger))
      pick(data)
  }, { origin: new URL(url).origin, topic: 'sitenera.locate' })
  useEffect(() => { channel.send(highlight) }, [highlight])
  const box = useRef<HTMLDivElement>(null)
  const [size, resize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width && height)
        resize((prev) => prev.width === width && prev.height === height ? prev : { width, height })
    })
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  const width = mobile ? 390 : 1280
  const scale = Math.min(1, size.width / width)
  return (
    <div ref={box} className="relative flex-1 min-h-0 overflow-hidden bg-muted">
      <StudioEmbed
        origin={new URL(url).origin}
        runtime={local ? 'auto' : 'off'}
        capabilities={local ? ['hint', 'choose'] : []}
        key={frame}
        width={width}
        onLoad={event => {
          if (!local) return
          channel.open(event.currentTarget)
          channel.send(highlight)
        }}
        title={title}
        sandbox="allow-scripts allow-same-origin"
        referrerPolicy="no-referrer"
        src={url}
        className="absolute top-0 border-0 bg-white"
        style={{
          width,
          maxWidth: 'none',
          height: scale ? Math.round(size.height / scale) : 800,
          left: Math.max(0, (size.width - width * scale) / 2),
          transformOrigin: 'top left',
          transform: 'scale(' + scale + ')',
        }}
      />
    </div>
  )
}

type Pick = Position & { tag: string; route: string; instance: number }
type Props = {
  onSelection: (selection?: Pick & { url: string; remote: boolean }) => void
  files: ReturnType<typeof projectFiles>
  snapshot: ThemeSnapshot
  url: string
  frame: number
  locked: boolean
  changed: (next: ThemeSnapshot) => void
  onDirty: (dirty: boolean) => void
}
export function ThemeWorkspace({
  onSelection,
  files,
  snapshot,
  url,
  frame,
  locked,
  changed,
  onDirty,
}: Props) {
  const lang = useStudio().config.language?.split('-')[0] as keyof typeof labels
  const t = labels[lang] ?? labels.en
  const m = messages[lang] ?? messages.en
  const { theme, sources, revisions } = snapshot
  const [selected, select] = useState('manifest.ts')
  const [collapsed, fold] = useState(new Set<string>())
  const [inspect, inspecting] = useState(true)
  const [jump, reveal] = useState<{ path: string; offset: number }>()
  const [range, highlight] = useState<Position>()
  const [mobile, phone] = useState(false)
  const [draft, edit] = useState<{ base: string; text: string; revision?: string }>()
  const [saving, wait] = useState(false)
  const [error, fail] = useState('')
  const tree = useMemo(() => folders(sources), [sources])
  const expanded = Object.fromEntries([...tree].filter(([key]) => key && !collapsed.has(key)))
  const path = draft || typeof sources[selected] === 'string' ? selected : 'manifest.ts'
  const current = sources[path]
  const text = typeof current === 'string' ? current : ''
  const revision = revisions.get(path)
  const conflict = !!draft && (draft.base !== current || draft.revision !== revision)
  const active = range?.path === path ? range : undefined
  const line = active ? text.slice(0, active.start).split('\n').length : undefined
  const position = useMemo(
    () => ({
      enabled: inspect,
      path: draft ? undefined : path,
      start: active?.start,
      end: active?.end,
    }),
    [inspect, draft, path, active],
  )
  useEffect(() => {
    if (!url) return
    return () => onSelection()
  }, [url, frame])
  function locate({ path: file, start, end, route, tag, instance }: Pick) {
    if (
      !inspect ||
      !url ||
      typeof route !== 'string' ||
      route.length > 2048 ||
      typeof tag !== 'string' ||
      tag.length > 128 ||
      !Number.isSafeInteger(instance) ||
      instance < 0 ||
      typeof file !== 'string' ||
      !file.endsWith('.astro') ||
      !Object.hasOwn(sources, file) ||
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end)
    )
      return
    // During a draft the preview can still refer to offsets in the previous revision.
    if (draft || saving) {
      fail(t.saveFirst)
      return
    }
    const value = sources[file]
    if (typeof value !== 'string') return
    const code = value.replace(/\r\n?/g, '\n')
    if (start < 0 || end <= start || end > code.length || code[start] !== '<') return
    fail('')
    fold((prev) => new Set([...prev].filter((folder) => !file.startsWith(folder + '/'))))
    onSelection({
      url,
      path: file,
      start,
      end,
      route,
      tag,
      instance,
      remote: snapshot.remote?.has(file) ?? false,
    })
    select(file)
    highlight({ path: file, start, end: start })
    reveal({ path: file, offset: start })
  }
  // Monaco can deliver multiple edits before React commits the first draft.
  // Invalidate the preview selection once per transition into a dirty buffer.
  const dirtyBuffer = useRef(false)
  useEffect(() => {
    dirtyBuffer.current = Boolean(draft)
  }, [draft, path])
  function update(next: string) {
    if (saving || locked) return
    if (!draft && path !== selected) select(path)
    const base = draft ?? { base: text, revision }
    const dirty = next !== base.base
    if (dirty && !dirtyBuffer.current && url) onSelection()
    dirtyBuffer.current = dirty
    edit(dirty ? { ...base, text: next } : undefined)
    onDirty(dirty)
    fail('')
  }
  async function save() {
    if (!draft || locked || saving || conflict) return
    wait(true)
    try {
      if (path.endsWith('.json')) JSON.parse(draft.text)
      const saved = await files.save('themes/' + theme + '/' + path, draft.text, draft.revision)
      if (saved.protectedFields || (saved.text !== undefined && saved.text !== draft.text))
        throw Error()

      edit(undefined)
      onDirty(false)
      fail('')
      changed({
        theme,
        sources: { ...sources, [path]: draft.text },
        revisions: new Map(revisions).set(path, saved.revision),
      })
    } catch {
      fail(t.saveError)
    } finally {
      wait(false)
    }
  }
  const toggle = (item: Item) =>
    fold((prev) => {
      const next = new Set(prev)
      if (next.has(item.path)) next.delete(item.path)
      else next.add(item.path)
      return next
    })
  return (
    <div
      className="min-w-0 rounded-lg border overflow-hidden"
      style={{ containerType: 'inline-size' }}
    >
      <style>{`
      .sitenera-panes {display:grid;grid-template-columns:clamp(150px,18%,240px) minmax(0,1fr) minmax(0,1.12fr);height:clamp(460px,68vh,900px)}
      @container (max-width: 760px){.sitenera-panes{grid-template-columns:150px minmax(0,1fr);grid-template-rows:400px 520px;height:auto}.sitenera-screen{grid-column:1/-1}}
      @container (max-width: 460px){.sitenera-panes{grid-template-columns:minmax(0,1fr);grid-template-rows:160px 360px 480px}}
    `}</style>
      <div className="sitenera-panes">
        <div className="min-w-0 overflow-auto border-r">
          <h3 className="p-2 font-medium truncate">{theme}</h3>
          <Tree
            items={tree.get('')!}
            expanded={expanded}
            active={path}
            toggle={toggle}
            actions={() => []}
            select={(item) => {
              if (item.dir) toggle(item)
              else if (!draft && !saving) {
                if (url) onSelection()
                reveal(undefined)
                highlight(undefined)
                select(item.path)
                fail('')
              }
            }}
          />
        </div>
        <div className="min-w-0 min-h-0 flex flex-col border-r">
          <div className="flex flex-wrap gap-1 items-center p-2 border-b">
            <code className="text-xs break-all flex-1">
              {path}
              {line && !draft ? ':' + line : ''}
              {draft ? ' •' : ''}
            </code>
            {draft && (
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => {
                  edit(undefined)
                  onDirty(false)
                  fail('')
                }}
              >
                {m[12]}
              </Button>
            )}
            <Button variant="primary" disabled={locked || !draft || saving || conflict} onClick={() => void save()}>
              {t.saveLocal}
            </Button>
          </div>
          {(error || conflict) && (
            <InlineMessage as="p" kind="alert" className="text-destructive p-2 text-xs">
              {conflict ? t.conflict : error}
            </InlineMessage>
          )}
          <div className="flex-1 min-h-0">
            <CodeEditor
              key={path}
              value={draft?.text ?? text}
              language={language(path)}
              reveal={jump?.path === path ? jump : undefined}
              onRange={(start, end) => {
                if (!draft) highlight({ path, start, end })
              }}
              wrap
              locked={locked || saving}
              update={update}
              save={() => void save()}
            />
          </div>
        </div>
        <div className="sitenera-screen flex flex-col min-w-0 min-h-0">
          <div className="flex gap-1 flex-wrap p-2 border-b">
            <Button
              aria-pressed={!mobile}
              variant={mobile ? 'ghost' : 'primary'}
              onClick={() => phone(false)}
            >
              {t.desktop}
            </Button>
            <Button
              aria-pressed={mobile}
              variant={mobile ? 'primary' : 'ghost'}
              onClick={() => phone(true)}
            >
              {t.mobile}
            </Button>
            {url && (
              <Button
                aria-pressed={inspect}
                variant={inspect ? 'primary' : 'ghost'}
                onClick={() => {
                  if (inspect) onSelection()
                  inspecting(!inspect)
                }}
              >
                {t.locate}
              </Button>
            )}
          </div>
          {url ? (
            <Viewport
              highlight={position}
              pick={locate}
              url={url}
              frame={frame}
              title={t.preview}
              mobile={mobile}
            />
          ) : (
            <ViewState kind="info" size="compact">{t.preview}</ViewState>
          )}
        </div>
      </div>
    </div>
  )
}
