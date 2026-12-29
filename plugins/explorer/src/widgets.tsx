import { useEffect } from 'react'
import { ProjectCard } from './project-card'
import { Star, History, Boxes } from 'lucide-react'
import { useStudio, useTranslation, useQuery, useQueryClient, watchFiles, type Item } from '@studio/sdk'
import { Button, EmptyState, FileIcon, IconButton, LoadingState, ErrorState } from '@studio/ui'

function Resources({
  items,
  empty,
  cards,
  icon,
}: {
  icon: React.ReactNode
  items: Item[]
  empty: string
  cards?: boolean
}) {
  const s = useStudio()
  const favorites: Item[] = s.state.favorites || []
  return items.length ? (
    <div className="scroll">
      {items.map((item) => {
        const saved = favorites.some((f) => f.path === item.path)
        return (
          <div
            className="flex items-center border-b border-[var(--line)] last:border-b-0 py-1"
            key={item.path}
          >
            <Button
              style={cards ? { height: 'auto' } : undefined}
              className="flex-1 min-w-0 justify-start! pl-0! text-left"
              tooltip={item.path || s.name}
              onClick={() => {
                s.set('openRequest', item)
                s.navigate('explorer')
              }}
            >
              {cards ? (
                <ProjectCard item={item} compact />
              ) : (
                <>
                  <FileIcon item={item} />
                  <span className="truncate">{item.path || s.name}</span>
                </>
              )}
            </Button>
            <IconButton
              label={saved ? "Remove favorite" : "Favorites"}
              aria-pressed={saved}
              className="size-7 shrink-0 shadow-none! aria-pressed:bg-transparent! aria-pressed:hover:bg-muted!"
              onClick={() =>
                s.set(
                  'favorites',
                  saved ? favorites.filter((f) => f.path !== item.path) : [item, ...favorites],
                )
              }
            >
              <Star className="size-[13px]" fill={saved ? 'currentColor' : 'none'} />
            </IconButton>
          </div>
        )
      })}
    </div>
  ) : (
    <EmptyState icon={icon}>{empty}</EmptyState>
  )
}

export function Recent() {
  const s = useStudio(),
    t = useTranslation()
  return (
    <Resources
      icon={<History />}
      items={s.state.recent || []}
      empty={t("Files and projects you open will appear here")}
    />
  )
}

export function Favorites() {
  const s = useStudio(),
    t = useTranslation()
  return (
    <Resources
      icon={<Star />}
      items={s.state.favorites || []}
      empty={t("Select the star beside an item to save it here")}
    />
  )
}

export function Projects() {
  const s = useStudio(),
    t = useTranslation()
  const cache = useQueryClient()
  useEffect(() => watchFiles(events => {
    if (events.some(e => e.type === 'reset' || !e.path.includes('/')))
      cache.invalidate(['projects'])
  }), [cache])
  const { data, error } = useQuery({
    key: ['projects'],
    query: async signal => {
    const { folders } = await s.api('overview', { foldersOnly: true }, signal)
    return (folders as Item[])
      .filter((item) => s.registry.get('project.types', { item }).length)
      .map((item) => ({ ...item, project: true }))
    },
  })
  if (!data)
    return error ? <ErrorState>{error}</ErrorState> : <LoadingState>Loading…</LoadingState>
  return <Resources icon={<Boxes />} cards items={data} empty={t("No projects yet")} />
}
