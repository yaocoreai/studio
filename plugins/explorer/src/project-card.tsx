import { useQuery, useStudio, useTranslation, type Item } from '@studio/sdk'
import { Badge, ProjectCover } from '@studio/ui'

export async function projectInfo(s: ReturnType<typeof useStudio>, item: Item) {
  const { cardFile: file, cardSection } = s.registry.get('project.types', { item })[0] ?? {}
  if (!file || item.blocked || !/^[\w-]+\.json$/.test(file)) return null
  const path = item.path + '/' + file
  const entries: Item[] = await s.api('list', { path: item.path })
  const entry = entries.find((row) => row.path === path)
  if (!entry) return null
  if (entry.blocked || entry.dir || entry.guarded) throw Error("Cannot read project settings")
  const data = JSON.parse((await s.api('read', { path })).text)
  if (!cardSection) return data
  return data && Object.hasOwn(data, cardSection) ? data[cardSection] : null
}
export function projectStatus(type: any, value: unknown) {
  const status = typeof value === 'string' ? value : undefined
  return type?.statuses?.includes(status) ? status : type?.statuses?.[0]
}
export function ProjectCard({ item, compact = false }: { item: Item; compact?: boolean }) {
  const s = useStudio()
  const t = useTranslation()
  const type = s.registry.get('project.types', { item })[0]
  const file = type?.cardFile
  const path = item.path + '/' + file
  const { data } = useQuery({
    key: ['project-card', path],
    query: () => projectInfo(s, item),
    enabled: !!file && !item.blocked && !item.guarded,
    files: [path],
  })
  const title = (typeof data?.title === 'string' && data.title.trim()) || item.name
  const description = typeof data?.description === 'string' ? data.description : ''
  const status = projectStatus(type, data?.status)
  return (
    <span
      className={
        compact
          ? 'flex w-full min-w-0 items-center gap-3'
          : 'flex w-full min-w-0 flex-col gap-3 py-3'
      }
    >
      <ProjectCover
        className={compact ? 'h-14 w-20 shrink-0 rounded-md' : 'aspect-video w-full rounded-md'}
        src={typeof data?.cover === 'string' ? data.cover : undefined}
      />
      <span
        className={
          compact
            ? 'flex min-w-0 flex-1 items-center gap-2'
            : 'mt-auto flex min-w-0 items-end gap-2 pr-9'
        }
      >
        <span className="flex min-h-8 min-w-0 flex-1 flex-col justify-center gap-1 text-left">
          <span className="truncate font-semibold">{title}</span>
          {description && (
            <span className="truncate text-xs font-normal text-[var(--muted)]">{description}</span>
          )}
        </span>
        {status && (
          <span className="flex h-8 shrink-0 items-center">
            <Badge>{t(status)}</Badge>
          </span>
        )}
      </span>
    </span>
  )
}
