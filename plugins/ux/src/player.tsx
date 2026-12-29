import { useLayoutEffect, useRef, useContext, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, RotateCcw, Maximize, Minimize } from 'lucide-react'
import { readStream, type Item, useData, useStudio } from '@studio/sdk'
import { Toolbar, IconButton, EmptyState, ErrorState, LoadingState } from '@studio/ui'
import { ProjectTools, type StartPage } from './ai-project'
import { isPage, parsePage } from './page'
import { Visibility, Hotspots } from './screen'

type Visit = StartPage & { scroll?: number }
function Screen({
  root,
  page,
  jump,
  visible,
}: {
  root: string
  page: Visit
  jump: (next: StartPage, previous: Visit) => void
  visible: boolean
}) {
  const s = useStudio()
  const { data, error } = useData(
    async (signal) => {
      if (!isPage(page.name)) throw Error('Invalid page')
      const files: Item[] = await s.api('list', { path: root }, signal)
      const file = files.find((f) => f.name === page.name && !f.dir && !f.blocked && !f.guarded)
      if (!file) throw Error('Cannot open project file')
      const read = await s.api('read', { path: file.path }, signal)
      if (read.protectedFields) throw Error('Cannot open project file')
      const versions = parsePage(read.text).versions
      const version = page.version ? versions.find((v) => v.id === page.version) : versions.at(-1)
      if (!version) return { page, version }
      const download = await readStream(root + '/' + version.image, { signal })
      const blob = await new Response(download.stream).blob()
      const bitmap = await createImageBitmap(blob)
      const ratio = bitmap.height / bitmap.width
      bitmap.close()
      return { page, version, blob, ratio }
    },
    [root, page],
  )
  const viewport = useRef<HTMLDivElement>(null)
  const image = useRef<HTMLImageElement>(null)
  useLayoutEffect(() => {
    if (!data?.blob || !image.current || !viewport.current) return
    const url = URL.createObjectURL(data.blob)
    image.current.src = url
    viewport.current.scrollTop = data.page.scroll ?? 0
    return () => URL.revokeObjectURL(url)
  }, [data, error])
  if (error) return <ErrorState>{error}</ErrorState>
  if (!data) return <LoadingState>Reading…</LoadingState>
  const { version, ratio } = data
  if (!version) return <EmptyState>Import a page image on the canvas to play.</EmptyState>
  return (
    <div
      className="flex min-h-0 flex-1 overflow-auto bg-muted/40"
      style={{ containerType: 'size' }}
      ref={viewport}
      aria-busy={data.page !== page}
      data-player={data.page.name}
      data-version={version.id}
    >
      <div
        className="relative m-auto w-full shrink-0"
        style={{
          aspectRatio: '1 / ' + ratio,
          maxWidth: ratio ? 'max(390px, calc(100cqh / ' + ratio + '))' : 390,
        }}
      >
        <img ref={image} className="block w-full h-full" alt={data.page.name} draggable={false} />
        {data.page === page && (
          <Hotspots
            visible={visible}
            spots={version.hotspots}
            activate={(spot) =>
              jump(
                { name: spot.target },
                { ...page, version: version.id, scroll: viewport.current?.scrollTop },
              )
            }
          />
        )}
      </div>
    </div>
  )
}
export function Player({
  item,
  start,
  full,
  expand,
}: {
  item: Item
  start: StartPage
  full: boolean
  expand: (v: boolean) => void
}) {
  const tools = useContext(ProjectTools)
  const [history, set] = useState<Visit[]>([start])
  const [visible, show] = useState(false)

  useEffect(() => {
    if (!full) return
    function exit(e: KeyboardEvent) {
      if (e.key === 'Escape') expand(false)
    }
    function sync() {
      if (!document.fullscreenElement) expand(false)
    }
    document.addEventListener('fullscreenchange', sync)
    window.addEventListener('keydown', exit)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      window.removeEventListener('keydown', exit)
      if (document.fullscreenElement === document.documentElement)
        void document.exitFullscreen().catch(() => {})
    }
  }, [full, expand])
  const controls = (
    <Toolbar>
      <IconButton
        label="Back"
        disabled={history.length < 2}
        onClick={() => set((h) => h.slice(0, -1))}
      >
        <ArrowLeft />
      </IconButton>
      <IconButton
        label="Restart from home"
        onClick={() => {
          set([{ name: 'index.mdx' }])
        }}
      >
        <RotateCcw />
      </IconButton>
      <Visibility visible={visible} toggle={() => show(!visible)} />
      <IconButton
        label={full ? 'Exit full screen' : 'Full screen'}
        onClick={() => {
          expand(!full)
          if (!full && document.fullscreenEnabled && !document.fullscreenElement)
            void document.documentElement.requestFullscreen().catch(() => {})
        }}
      >
        {full ? <Minimize /> : <Maximize />}
      </IconButton>
    </Toolbar>
  )
  return (
    <>
      {full ? (
        <div className="absolute top-2 right-2 z-10 rounded-md bg-background shadow">
          {controls}
        </div>
      ) : (
        tools && createPortal(controls, tools)
      )}
      <Screen
        root={item.path}
        page={history.at(-1)!}
        visible={visible}
        jump={(next, previous) => set((h) => [...h.slice(0, -1), previous, next])}
      />
    </>
  )
}
