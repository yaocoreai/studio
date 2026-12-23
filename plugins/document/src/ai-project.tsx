import { usePublicAction } from '@studio/sdk'
import { ProjectPreview } from './embedded-file'
import { Details } from './details'
import { projectStatuses, template } from './model'
import { resourceCommands, copyText, dragFile } from '@studio/sdk'
import { watchFiles, useTranslation } from '@studio/sdk'
import { createContext, useState, useEffect } from 'react'
import { Boxes, Eye, Pencil, PanelRight, Plus, FolderTree } from 'lucide-react'
import { useStudio, definePlugin, Slot, type Item, useData, baseName, pathJoin } from '@studio/sdk'
import {
  ResourceProperties,
  ResourceStatus,
  resourceCopyActions,
  Tabs,
  Toolbar,
  IconButton,
  FileTree,
  Splitter,
  EmptyState,
  LoadingState,
  ErrorState,
} from '@studio/ui'
export const ProjectTools = createContext<HTMLDivElement | null>(null)
function Project({ item }: { item: Item }) {
  const s = useStudio(),
    [visible, toggle] = useState(innerWidth > 760)
  const [preview, setPreview] = useState(false)
  const editable =
    !s.readonly && !item.readOnly && !item.blocked && !item.guarded && !item.sourceBlob
  const target = preview ? { ...item, readOnly: true } : item
  const [placement, place] = useState<Item | null>(null)
  const [tools, mountTools] = useState<HTMLDivElement | null>(null)
  const t = useTranslation()
  const views = s.registry.get('ai.content')
  const [choice, choose] = useState(
      (item as Item & { view?: string }).view || (s.config.boardFirst ? 'board' : 'canvas'),
    ),
    [activePath, highlight] = useState('')
  const [width, resize] = useState(s.state.projectWidth || 232)
  const id = views.find((v) => v.id === choice)?.id || views[0]?.id
  const dirty = Object.keys(s.state).some(
    (key) =>
      s.state[key] && (key === 'dirty:' + item.path || key.startsWith('dirty:' + item.path + '/')),
  )
  usePublicAction('document.open-canvas', ({ path }) => path === item.path && switchView('canvas'))
  usePublicAction('document.open-board', ({ path }) => path === item.path && switchView('board'))
  function switchView(next: string) {
    if (id !== next && dirty) {
      s.notice('Save project files first', 'warning')
      return false
    }
    choose(next)
    if (innerWidth < 760) toggle(false)
    return true
  }
  function openFile(file: Item) {
    if (file.blocked || file.dir || !switchView('canvas')) return
    highlight(file.path)
    place(file)
  }
  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden">
      <div className="desk">
        <div className="bar content-nav">
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2 overflow-x-auto">
            <div className="flex shrink-0 items-center gap-1">
              <Tabs.Root value={id} onValueChange={switchView}>
                <Tabs.List className="topnav" aria-label={t('Project views')}>
                  {views.map((v) => (
                    <Tabs.Trigger key={v.id} value={v.id} aria-label={t(v.title || v.id)}>
                      {v.icon}
                      {t(v.title || v.id)}
                    </Tabs.Trigger>
                  ))}
                </Tabs.List>
              </Tabs.Root>
              <Toolbar>
                {editable && (
                  <IconButton
                    label={preview ? 'Edit' : 'Preview'}
                    disabled={dirty}
                    onClick={() => setPreview(!preview)}
                  >
                    {preview ? <Pencil /> : <Eye />}
                  </IconButton>
                )}
                {!preview && editable && <Details item={item} dirty={!!dirty} />}
                <Slot name="ai.toolbar" item={target} />
              </Toolbar>
            </div>
            <div className="shrink-0" ref={mountTools} />
          </div>
          <IconButton
            label={'Project files'}
            aria-pressed={visible}
            onClick={() => toggle(!visible)}
          >
            <PanelRight />
          </IconButton>
        </div>
        <ProjectPreview.Provider value={preview}>
          <ProjectTools.Provider value={tools}>
            <Slot
              name="ai.content"
              placement={placement}
              placed={() => place(null)}
              select={id}
              first
              item={target}
            >
              <EmptyState>
                Open a project file or enable the canvas and board extensions.
              </EmptyState>
            </Slot>
          </ProjectTools.Provider>
        </ProjectPreview.Provider>
        <footer className="flex min-w-0 shrink-0 border-t px-3 py-1">
          <ResourceStatus item={item}>
            {dirty && t('Unsaved')}
            <span>{t(views.find((v) => v.id === id)?.title ?? '')}</span>
          </ResourceStatus>
        </footer>
      </div>
      {visible && (
        <aside className="side project-side" style={{ width }}>
          <Splitter
            label={'Resize project files'}
            value={width}
            reverse
            set={(v) => {
              resize(v)
              s.set('projectWidth', v)
            }}
          />
          <Slot
            name="ai.sidebar"
            placeFile={!preview && id === 'canvas' ? openFile : null}
            item={target}
            selectFile={openFile}
            active={activePath}
            first
          />
        </aside>
      )}
    </div>
  )
}
function ProjectTree({ item, selectFile, active, placeFile }: any) {
  const s = useStudio(),
    [expanded, set] = useState<Record<string, Item[]>>({})
  const [properties, inspect] = useState<Item>()
  const list = (path: string) => s.api('list', { path })
  const [generation, bump] = useState(0)
  const paths = JSON.stringify(Object.keys(expanded))
  useEffect(
    () =>
      watchFiles((events) => {
        if (!events.some((e) => e.type === 'reset' || e.path.startsWith(item.path + '/'))) return
        bump((n) => n + 1)
        for (const path of JSON.parse(paths))
          list(path)
            .then((items) => set((old) => (old[path] ? { ...old, [path]: items } : old)))
            .catch(() =>
              set((old) => {
                const next = { ...old }
                delete next[path]
                return next
              }),
            )
      }),
    [paths, item.path],
  )
  const { data, error } = useData<Item[]>(() => list(item.path), [item.path, generation])
  async function toggle(i: Item) {
    if (Object.hasOwn(expanded, i.path)) {
      const next = { ...expanded }
      delete next[i.path]
      set(next)
    } else set({ ...expanded, [i.path]: await list(i.path) })
  }
  function select(i: Item) {
    if (!i.blocked) i.dir ? toggle(i) : selectFile(i)
  }
  return (
    <>
      <div className="bar">
        <b className="truncate">{item.name}</b>
        <FolderTree size={16} />
      </div>
      <div className="tree-wrap scroll">
        {error ? (
          <ErrorState>{error}</ErrorState>
        ) : !data ? (
          <LoadingState>Reading…</LoadingState>
        ) : !data.length ? (
          <EmptyState compact>Empty folder</EmptyState>
        ) : (
          <>
            {properties && (
              <ResourceProperties item={properties} close={() => inspect(undefined)} />
            )}
            <FileTree
              compactRootFiles
              items={data}
              expanded={expanded}
              toggle={toggle}
              select={select}
              dragFile={placeFile ? (i, transfer) => dragFile(transfer, i.path) : undefined}
              active={active}
              actions={(i) => [
                { title: 'Open', run: () => select(i) },
                ...(placeFile && !i.dir && !i.blocked
                  ? [{ title: 'Add to canvas', run: () => placeFile(i) }]
                  : []),
                ...resourceCopyActions(i, s.root, (value) =>
                  copyText(value).catch((e) => s.notice(e.message, 'error')),
                ),
                { title: 'Properties', disabled: i.blocked, run: () => inspect(i) },
                {
                  title: s.state.favorites?.some((f: Item) => f.path === i.path)
                    ? 'Remove favorite'
                    : 'Favorites',
                  disabled: i.blocked,
                  run: () => s.run('explorer.favorite', i),
                },
                ...(item.readOnly
                  ? []
                  : resourceCommands(
                      s,
                      i,
                      i.dir
                        ? s.registry.get('project.types', { item: i }).length
                          ? 'project'
                          : 'folder'
                        : 'file',
                      {
                        hasTemplates: s.registry
                          .get('project.templates', { item: i })
                          .some((row) => row.suffix),
                        canArchive:
                          !i.blocked &&
                          i.path.split('/')[0] !== '.studio' &&
                          (!i.readOnly || s.readonly),
                      },
                    )),
              ]}
            />
          </>
        )}
      </div>
    </>
  )
}
const when = ({ item }: any) => item?.dir && item.ext === '.ai'
export default definePlugin([
  ...[
    ['page', 'New page', 'project.page'],
    ['settings', 'Project settings', 'project.settings'],
    ['export', 'Export project', 'project.export'],
  ].map(([key, title, command]) => ({
    slot: 'project.menu',
    id: 'document.' + key,
    projectType: 'document:ai',
    title,
    command,
    condition: { 'item.projectType': 'document:ai' },
    requiresWrite: key === 'page',
  })),
  {
    slot: 'project.menu',
    id: 'document.status',
    projectType: 'document:ai',
    title: 'Set status',
    command: 'project.setStatus',
    condition: { 'item.ext': '.ai' },
    field: 'status',
    choices: projectStatuses,
    requiresWrite: true,
  },
  {
    slot: 'resource.types',
    id: 'ai',
    title: 'Interactive documents',
    match: { dir: true, extensions: ['.ai'] },
    create: {
      schema: { type: 'object', properties: {} },
      template: {
        ...template,
        'studio.json': {
          ...template['studio.json'],
          id: { $generate: 'uuid' },
          title: { $context: 'name' },
          description: '',
        },
        'canvas.json': {
          ...template['canvas.json'],
          nodes: template['canvas.json'].nodes.map((n) => ({ ...n, title: { $context: 'name' } })),
        },
      },
    },
  },
  {
    slot: 'project.types',
    presentation: 'package',
    identify: { anyFiles: ['index.mdx'] },
    cardFile: 'studio.json',
    statuses: projectStatuses,
    template,
    match: { dir: true, extensions: ['.ai'] },
    id: 'ai',
    when,
  },
  {
    slot: 'project.icon',
    surface: 'glyph',
    glyph: 'Boxes',
    match: { dir: true, extensions: ['.ai'] },
    id: 'ai',
    when,
    view: ({ size }: any) => <Boxes size={size} color="var(--link)" />,
  },
  {
    slot: 'resource.views',
    role: 'primary',
    projectType: 'document:ai',
    viewerCapabilities: { preview: true, edit: true, export: true },
    title: 'Interactive documents',
    match: { dir: true, extensions: ['.ai'] },
    id: 'ai',
    when,
    view: Project,
  },
  { slot: 'ai.sidebar', id: 'ai.tree', view: ProjectTree },
])
