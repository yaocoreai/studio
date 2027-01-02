import { useKeybinding } from '@studio/sdk/react'
import { usePublicAction } from '@studio/sdk/react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { GlyphHome as Home } from '@studio/ui'
import { definePlugin, Slot, useStudio, useTranslation } from '@studio/sdk/react'
import { Spinner, ordered, EmptyState } from '@studio/ui'
import Greeting from './greeting'
import Preferences from './preferences'

// Scroll a fixed-height card into range before starting its isolated view.
// Once mounted, keep its local state until the dashboard closes or refreshes it.
function CardContent({ id }: { id: string }) {
  const t = useTranslation()
  const marker = useRef<HTMLDivElement>(null)
  const [ready, mount] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (ready || !marker.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) mount(true)
    }, { rootMargin: '160px 0px' })
    observer.observe(marker.current)
    return () => observer.disconnect()
  }, [ready])
  return ready
    ? <Slot name="dashboard.widgets" select={id} />
    : <div ref={marker} className="grid grow place-items-center" aria-busy="true">
        <Spinner label={t('Loading')} />
      </div>
}

function Dashboard() {
  const t = useTranslation()
  const { registry, config } = useStudio()
  const cards = ordered(
    registry.get('dashboard.widgets').filter((row) => row.view),
    config.widgets,
  )
  const [epochs, update] = useState<Record<string, number>>({})
  const find = (id: string, owner: string) => cards.find((r) => r.id === id && r.owner === owner)
  usePublicAction('dashboard.refresh-widget', ({ id }, owner) => {
    if (!find(id, owner)) return false
    update((prev) => ({ ...prev, [id]: (prev[id] || 0) + 1 }))
  })
  usePublicAction('dashboard.focus-widget', ({ id }, owner) => {
    if (!find(id, owner)) return false
    document.getElementById('widget-' + id)?.scrollIntoView({ block: 'nearest' })
  })
  return (
    <main className="scroll">
      <div className="grid w-full grid-cols-12 gap-4 p-4 sm:p-8">
        {!cards.length && <EmptyState className="col-span-12 min-h-64">No visible cards</EmptyState>}
        {cards.map((row) => (
          <section
            id={'widget-' + row.id}
            key={row.id + ':' + (epochs[row.id] || 0)}
            data-widget={row.id}
            style={
              {
                '--widget-span':
                  Number.isInteger(row.span) && row.span >= 1 && row.span <= 12 ? row.span : 12,
              } as CSSProperties
            }
            className={
              row.frame === 'bare'
                ? 'col-span-full md:col-span-(--widget-span) min-w-0'
                : 'col-span-full md:col-span-(--widget-span) flex h-64 min-w-0 flex-col rounded-lg border border-[var(--line)] bg-[var(--surface)] p-5'
            }
          >
            {row.frame !== 'bare' && (
              <h2 className="mb-3 truncate font-bold">{t(row.title || row.id)}</h2>
            )}
            {row.frame === 'bare'
              ? <Slot name="dashboard.widgets" select={row.id} />
              : <CardContent id={row.id} />}
          </section>
        ))}
      </div>
    </main>
  )
}
function HomeShortcut() {
  const s = useStudio()
  useKeybinding('dashboard.home', () => s.navigate('dashboard'))
  return null
}
export default definePlugin([
  { slot: 'layout.overlay', id: 'home-key', surface: 'overlay', view: HomeShortcut },
  {
    slot: 'dashboard.widgets',
    id: 'greeting',
    title: "Personalized greeting",
    frame: 'bare',
    span: 12,
    order: -100,
    view: Greeting,
  },
  { slot: 'settings.content', id: 'dashboard', surface: 'settings', view: Preferences },
  {
    slot: 'layout.navigation',
    id: 'dashboard',
    title: "Welcome",
    glyph: 'Home',
    icon: <Home />,
    order: -10,
  },
  { slot: 'layout.content', id: 'dashboard', view: Dashboard },
])
