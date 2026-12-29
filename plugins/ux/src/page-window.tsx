import { HotspotPrompt } from './hotspot-dialog'
import { Picture, Visibility, Hotspots, style } from './screen'
import { Playback } from './ai-project'
import { useContext, useEffect, useRef, useState, useMemo, type PointerEvent } from 'react'
import {
  watchFiles,
  Slot,
  useCommand,
  useStudio,
  useData,
  useTranslation,
  type Item,
} from '@studio/sdk'
import {
  Button,
  MoreMenu,
  IconButton,
  pickFiles,
  ErrorState,
  EmptyState,
  ResourceStatus,
  ActionTooltip,
  Toolbar,
} from '@studio/ui'
import { Play, Scan, Pencil, ChevronDown } from 'lucide-react'
import { conflictingTarget, parsePage, pageText, isPage, type Spot } from './page'
import { saveIndex } from './model'
import { importVersion } from './imports'

export type Metrics = { ratio: number; chrome: number }
type Rect = Omit<Spot, 'target'>
type Draft = {
  assetRevision: number
  initial: string
  revision: string
  text: string
  rect: Rect
  version: string
  index?: number
}

export function PageWindow({
  root,
  name,
  files,
  generation,
  report,
  jump,
  readOnly,
  compact,
  large,
}: {
  root: string
  name: string
  files: Item[]
  generation: number
  report: (metrics: Metrics) => void
  jump: (name: string) => void
  readOnly: boolean
  compact: boolean
  large: boolean
}) {
  const s = useStudio(),
    t = useTranslation()
  const path = root + '/' + name
  const file = files.find((f) => f.path === path)
  const [refresh, bump] = useState(0)
  const { data, error } = useData(
    async (signal) => {
      if (!file || file.blocked || file.guarded || file.dir) throw Error('Cannot open project file')
      const r: {
        text: string
        revision: string
        protectedFields?: boolean
        editableText: boolean
      } = await s.api('read', { path }, signal)
      if (r.protectedFields) throw Error('Cannot open project file')
      try {
        return { ...r, page: parsePage(r.text) }
      } catch {
        return { ...r, page: undefined }
      }
    },
    [path, generation, refresh, file?.blocked, file?.guarded, !!file],
  )
  const [choice, choose] = useState<string>()
  const play = useContext(Playback)
  const [visible, show] = useState(false)
  const [drawing, draw] = useState(false)
  const [rect, box] = useState<Rect>()
  const [draft, edit] = useState<Draft>()
  const [session, setSession] = useState<string>()
  function preview() {
    setSession(undefined)
    bump((v) => v + 1)
  }
  const [busy, wait] = useState(false)
  const [failure, fail] = useState('')
  const [image, loaded] = useState({ path: '', ratio: 0 })
  const [chrome, measure] = useState(76)
  const body = useRef<HTMLDivElement>(null)
  const origin = useRef<
    { x: number; y: number; pointer: number; index?: number; resize?: boolean } | undefined
  >(undefined)
  const versions = data?.page?.versions ?? []
  const version = versions.find((v) => v.id === choice) ?? versions.at(-1)
  const asset = version && !session && !error ? root + '/' + version.image : undefined
  const [assetRevision, invalidateAsset] = useState(0)
  useEffect(() => {
    if (!asset) return
    return watchFiles(
      () => {
        invalidateAsset((v) => v + 1)
        loaded({ path: '', ratio: 0 })
        draw(false)
        box(undefined)
        origin.current = undefined
      },
      { paths: [asset] },
    )
  }, [asset])
  const ratio = version?.image === image.path ? image.ratio : 0
  const availableTarget = (f: Item) =>
    f.name !== name && !f.dir && !f.blocked && !f.guarded && !f.sourceBlob && isPage(f.name)
  const targets = files.filter(availableTarget)
  const writable = !!(
    !readOnly &&
    file &&
    !file.readOnly &&
    !file.guarded &&
    !file.blocked &&
    data?.editableText &&
    data.revision &&
    !error
  )
  useEffect(() => {
    if (!drawing && !visible) return
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        draw(false)
        show(false)
        box(undefined)
        origin.current = undefined
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [drawing, visible])
  useEffect(() => {
    const el = body.current
    if (!el || large) return
    const head = el.firstElementChild,
      foot = el.lastElementChild
    if (!head || !foot) return
    const update = () =>
      measure((head as HTMLElement).offsetHeight + (foot as HTMLElement).offsetHeight + 2)
    const observer = new ResizeObserver(update)
    observer.observe(head)
    observer.observe(foot)
    update()
    return () => observer.disconnect()
  }, [large, !!file, session])
  useEffect(() => {
    report({ ratio, chrome })
  }, [ratio, chrome])
  useEffect(() => {
    draw(false)
    box(undefined)
    origin.current = undefined
  }, [version?.id, data?.revision, readOnly])
  function position(e: PointerEvent) {
    const r = e.currentTarget.getBoundingClientRect()
    const clamp = (n: number) => Math.max(0, Math.min(1, n))
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) }
  }
  function rectangle(e: PointerEvent) {
    const a = origin.current
    if (!a || a.pointer !== e.pointerId) return
    const b = position(e)
    if (a.index !== undefined && version) {
      const old = version.hotspots[a.index]
      const dx = b.x - a.x,
        dy = b.y - a.y
      if (a.resize)
        return {
          x: old.x,
          y: old.y,
          width: Math.min(1 - old.x, Math.max(0.005, old.width + dx)),
          height: Math.min(1 - old.y, Math.max(0.005, old.height + dy)),
        }
      return {
        x: Math.max(0, Math.min(1 - old.width, old.x + dx)),
        y: Math.max(0, Math.min(1 - old.height, old.y + dy)),
        width: old.width,
        height: old.height,
      }
    }
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      width: Math.abs(a.x - b.x),
      height: Math.abs(a.y - b.y),
    }
  }
  async function save(target: string, remove: boolean) {
    if (!draft || stale || !writable || busy) return
    wait(true)
    try {
      const page = parsePage(draft.text)
      if (!remove) {
        const current: Item[] = await s.api('list', { path: root })
        if (!current.some((f) => f.name === target && availableTarget(f)))
          throw Error(t('Cannot open project file'))
      }
      const spots = page.versions.find((v) => v.id === draft.version)!.hotspots
      if (draft.index === undefined) spots.push({ ...draft.rect, target })
      else if (remove) spots.splice(draft.index, 1)
      else spots[draft.index] = { ...spots[draft.index], ...draft.rect, target }
      await saveIndex(s, path, draft.revision, pageText(draft.text, page))
      edit(undefined)
      bump((v) => v + 1)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const stale =
    draft && (draft.revision !== data?.revision || draft.assetRevision !== assetRevision)
  const conflict = draft?.rect
    ? conflictingTarget(
        versions.find((v) => v.id === draft.version)?.hotspots ?? [],
        draft.rect,
        draft.index,
      )
    : undefined
  const scanDisabled = !writable || !version || !ratio || !targets.length || busy
  const openEditor = () => {
    draw(false)
    show(false)
    setSession(crypto.randomUUID())
  }
  const canEdit =
    writable &&
    !busy &&
    !!data &&
    !file?.sourceBlob &&
    s.commandBridge &&
    s.registry
      .get('resource.views', { item: file })
      .some((r) => r.id === 'text-editor' && r.owner === 'files')
  const stats = useMemo(
    () =>
      data && !error
        ? {
            characters: Array.from(data.text).length,
            bytes: new TextEncoder().encode(data.text).length,
          }
        : undefined,
    [data, error],
  )
  if (session && file && !file.blocked && !file.guarded && !file.sourceBlob)
    return <PageEditor session={session} file={file} preview={preview} />
  const actions = (
    <>
      <MoreMenu
        trigger={
          <Button aria-label={t('Page version')} size="xs">
            <span className="max-w-14 truncate">{version?.id ?? '—'}</span>
            <ChevronDown size={12} />
          </Button>
        }
        items={[
          ...versions
            .slice()
            .reverse()
            .map((v) => ({
              title: v.id,
              checked: v === version,
              run: () => choose(v === versions.at(-1) ? undefined : v.id),
            })),
          {
            title: 'Import new version',
            disabled: !writable || !data?.page || busy,
            run: () =>
              pickFiles(false, async (files) => {
                wait(true)
                try {
                  if (files.length !== 1) throw Error(t('Select one file'))
                  await importVersion(s, root, path, files[0])
                  choose(undefined)
                  bump((n) => n + 1)
                } catch (e) {
                  s.notice((e as Error).message, 'error')
                } finally {
                  wait(false)
                }
              }),
          },
        ]}
      />
      <Visibility
        visible={visible || drawing}
        toggle={() => {
          show(!(visible || drawing))
          draw(false)
        }}
      />
      {compact ? (
        <MoreMenu
          items={[
            {
              title: 'Draw hotspot',
              checked: drawing,
              disabled: scanDisabled,
              run: () => draw(!drawing),
            },
            { title: 'Edit', disabled: !canEdit, run: openEditor },
          ]}
        />
      ) : (
        <>
          <IconButton
            label="Draw hotspot"
            aria-pressed={drawing}
            disabled={scanDisabled}
            onClick={() => draw(!drawing)}
          >
            <Scan />
          </IconButton>
          <IconButton label="Edit" disabled={!canEdit} onClick={openEditor}>
            <Pencil />
          </IconButton>
        </>
      )}
      <IconButton
        label="Play from here"
        disabled={!version || !ratio || !!error || busy}
        onClick={() => play({ name, version: version?.id })}
      >
        <Play />
      </IconButton>
    </>
  )
  return (
    <>
      <div
        className="column node-body"
        style={{ background: 'var(--surface)', color: 'var(--ink)' }}
      >
        <div data-inline-toolbar ref={body} className="column h-full min-h-0">
          <div
            className="bar select-none cursor-grab"
            style={{ paddingLeft: 26, paddingRight: 36 }}
          >
            <ActionTooltip label={name}>
              <b className="min-w-0 truncate">{name}</b>
            </ActionTooltip>
            <Toolbar className="min-w-0 max-w-[80%] shrink-0 overflow-x-auto [&_button:disabled]:pointer-events-auto">
              {actions}
            </Toolbar>
          </div>
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className={'min-h-0 flex-1 ' + (large ? 'overflow-auto' : 'overflow-hidden')}
          >
            {error ? (
              <ErrorState>{error}</ErrorState>
            ) : !data ? null : !data.page ? (
              <ErrorState>Invalid page</ErrorState>
            ) : !version ? (
              <EmptyState>
                <div>{t('No page image')}</div>
                <div>{t('Page version → Import new version')}</div>
              </EmptyState>
            ) : (
              <div
                className="relative w-full"
                data-ux-page={name}
                style={{
                  cursor: drawing ? 'crosshair' : undefined,
                  touchAction: drawing ? 'none' : undefined,
                }}
                onPointerDown={(e) => {
                  if (!writable || e.button !== 0 || origin.current) return
                  const el = e.target as HTMLElement
                  const hit = el.closest<HTMLElement>('[data-hotspot]')
                  if (!drawing && (!visible || !hit)) return
                  e.preventDefault()
                  e.currentTarget.setPointerCapture(e.pointerId)
                  origin.current = {
                    ...position(e),
                    pointer: e.pointerId,
                    index: hit ? Number(hit.dataset.hotspot) : undefined,
                    resize: !!el.closest('[data-corner]'),
                  }
                }}
                onPointerMove={(e) => {
                  if (origin.current) box(rectangle(e))
                }}
                onLostPointerCapture={() => {
                  origin.current = undefined
                  box(undefined)
                }}
                onPointerUp={(e) => {
                  const index = origin.current?.index
                  const r = rectangle(e)
                  origin.current = undefined
                  box(undefined)
                  if (!r || r.width < 0.003 || r.height < 0.003 || !writable || !targets.length)
                    return
                  draw(false)
                  fail('')
                  edit({
                    assetRevision,
                    initial: index === undefined ? targets[0].name : version.hotspots[index].target,
                    text: data.text,
                    revision: data.revision,
                    rect: r,
                    index,
                    version: version.id,
                  })
                }}
              >
                <Picture
                  key={JSON.stringify([version.image, assetRevision])}
                  path={root + '/' + version.image}
                  alt={name}
                  loaded={(ratio) => loaded({ path: version.image, ratio })}
                />
                {!!ratio && (
                  <Hotspots
                    spots={version.hotspots}
                    visible={visible || drawing}
                    drawing={drawing}
                    editable={visible && writable && !drawing}
                    activate={(spot, index) => {
                      if (!visible || !writable) return jump(spot.target)
                      fail('')
                      edit({
                        assetRevision,
                        initial: spot.target,
                        text: data.text,
                        revision: data.revision,
                        version: version.id,
                        index,
                        rect: { x: spot.x, y: spot.y, width: spot.width, height: spot.height },
                      })
                    }}
                  />
                )}
                {rect && (
                  <div
                    className="pointer-events-none absolute border border-blue-500 bg-blue-500/20"
                    style={style(rect)}
                  />
                )}
              </div>
            )}
          </div>
          <footer
            onPointerDown={(e) => e.stopPropagation()}
            className="flex min-w-0 shrink-0 border-t px-3 py-1"
          >
            {file && (
              <ResourceStatus item={file}>
                {stats && (
                  <>
                    <span>
                      {stats.characters} {t('characters')}
                    </span>
                    <span>{stats.bytes.toLocaleString()} B</span>
                  </>
                )}
                <span>MDX</span>
              </ResourceStatus>
            )}
          </footer>
        </div>
      </div>
      {draft && (
        <HotspotPrompt
          initial={draft.initial}
          targets={targets.map((f) => f.name)}
          removable={draft.index !== undefined}
          onCancel={() => edit(undefined)}
          onSave={save}
          busy={busy}
          disabled={!writable || !!stale}
          error={
            stale
              ? t('File changed. Try again.')
              : failure || (conflict ? t('Overlapping hotspot') + ' · ' + conflict : '')
          }
        />
      )}
    </>
  )
}

// Register the return command only for the lifetime of this editor instance.
function PageEditor({
  session,
  file,
  preview,
}: {
  session: string
  file: Item
  preview: () => void
}) {
  useCommand('files.preview.return.' + session, preview)
  return (
    <div className="column node-body" style={{ background: 'var(--surface)', color: 'var(--ink)' }}>
      <div className="contents" data-inline-toolbar>
        <Slot
          name="resource.views"
          select="text-editor"
          selectOwner="files"
          first
          item={{ ...file, toolbarInsets: { left: 26, right: 36 } }}
          previewSession={session}
        >
          <ErrorState action={<Button onClick={preview}>Preview</Button>}>
            No available extension
          </ErrorState>
        </Slot>
      </div>
    </div>
  )
}
