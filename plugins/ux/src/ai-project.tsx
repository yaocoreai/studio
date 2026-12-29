import { GlobalPrompt, pickFiles } from '@studio/ui'
import { references, renamePage, uploadAsset, importVersion } from './imports'
import { requiredFile, blankPage, isPage, parsePage } from './page'
import { usePublicAction } from '@studio/sdk'
import { Details } from './details'
import { projectStatuses, template } from './model'
import {
  resourceCommands,
  copyText,
  resourceAddress,
  useExtensionActions,
  useKeybinding,
  parent,
} from '@studio/sdk'
import { watchFiles, useTranslation } from '@studio/sdk'
import { createContext, useState, useEffect, useRef } from 'react'
import { Boxes, PanelRight } from 'lucide-react'
import { useStudio, definePlugin, Slot, type Item, useData, baseName, pathJoin } from '@studio/sdk'
import {
  ResourceStatus,
  resourceCopyActions,
  Tabs,
  Toolbar,
  IconButton,
  FileTree,
  useTreeSelection,
  menuGroups,
  MoreMenu,
  type Action,
  Splitter,
  EmptyState,
  LoadingState,
  ErrorState,
} from '@studio/ui'
export type StartPage = { name: string; version?: string }
export const Playback = createContext<(start: StartPage) => void>(() => {})
export const ViewMemory = createContext<{ current?: { x: number; y: number; z: number } }>({})
export const CanvasMaximized = createContext<(value: boolean | null) => void>(() => {})
export const ProjectTools = createContext<HTMLDivElement | null>(null)
function Project({ item }: { item: Item }) {
  const s = useStudio(),
    [sidebarOpen, toggle] = useState(innerWidth > 760)
  const editable =
    !s.readonly && !item.readOnly && !item.blocked && !item.guarded && !item.sourceBlob
  const [placement, place] = useState<Item[] | null>(null)
  const [tools, mountTools] = useState<HTMLDivElement | null>(null)
  const t = useTranslation()
  const views = s.registry.get('ux.ai.content')
  const [choice, choose] = useState(
      (item as Item & { view?: string }).view || (s.config.uxBoardFirst ? 'board' : 'canvas'),
    ),
    [activePath, highlight] = useState('')
  const [width, resize] = useState(s.state.projectWidth || 232)
  const id = views.find((v) => v.id === choice)?.id || views[0]?.id
  const [start, begin] = useState<StartPage>({ name: 'index.mdx' })
  const memory = useRef<{ x: number; y: number; z: number } | undefined>(undefined)
  const playing = id === 'play'
  const [full, expand] = useState(false)
  const [maximized, setMaximized] = useState<boolean | null>(null)
  const hideSidebar = playing || (id === 'canvas' && maximized !== false)
  const visible = sidebarOpen && !hideSidebar
  const dirty = Object.keys(s.state).some(
    (key) =>
      s.state[key] && (key === 'dirty:' + item.path || key.startsWith('dirty:' + item.path + '/')),
  )
  usePublicAction('ux.open-canvas', ({ path }) => path === item.path && switchView('canvas'))
  usePublicAction('ux.open-board', ({ path }) => path === item.path && switchView('board'))
  function switchView(next: string, from?: StartPage) {
    if (id !== next && dirty) {
      s.notice('Save project files first', 'warning')
      return false
    }
    if (next === 'play') begin(from ?? { name: 'index.mdx' })
    expand(false)
    choose(next)
    if (innerWidth < 760) toggle(false)
    return true
  }
  function openFile(input: Item | Item[]) {
    const files = Array.isArray(input) ? input : [input]
    const file = files[0]
    if (!file) return
    if (file.blocked || file.dir || !switchView('canvas')) return
    highlight(file.path)
    place(files)
  }
  return (
    <div
      data-studio-check={id ? 'ready' : 'failed'}
      className="relative flex min-h-0 flex-1 overflow-hidden"
    >
      <div className="desk">
        <div className="bar content-nav" style={full ? { display: 'none' } : undefined}>
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2 overflow-x-auto">
            <div className="flex shrink-0 items-center gap-1">
              <Tabs.Root value={id} onValueChange={(value) => switchView(value)}>
                <Tabs.List className="topnav" aria-label={t('Project views')}>
                  {views.map((v) => (
                    <Tabs.Trigger key={v.id} value={v.id} aria-label={t(v.title || v.id)}>
                      {v.icon}
                      {t(v.title || v.id)}
                    </Tabs.Trigger>
                  ))}
                </Tabs.List>
              </Tabs.Root>
              {!playing && (
                <Toolbar>
                  {editable && <Details item={item} dirty={!!dirty} />}
                  <Slot name="ux.ai.toolbar" item={item} />
                </Toolbar>
              )}
            </div>
            <div className="shrink-0" ref={mountTools} />
          </div>
          {!playing && (
            <IconButton
              label={'Project files'}
              disabled={hideSidebar}
              aria-pressed={visible}
              onClick={() => toggle(!visible)}
            >
              <PanelRight />
            </IconButton>
          )}
        </div>
        <ViewMemory.Provider value={memory}>
          <Playback.Provider value={(from) => switchView('play', from)}>
            <CanvasMaximized.Provider value={setMaximized}>
              <ProjectTools.Provider value={tools}>
                <Slot
                  name="ux.ai.content"
                  start={start}
                  full={full}
                  expand={expand}
                  placement={placement}
                  placed={() => place(null)}
                  select={id}
                  first
                  item={item}
                >
                  <EmptyState>
                    Open a project file or enable the canvas and board extensions.
                  </EmptyState>
                </Slot>
              </ProjectTools.Provider>
            </CanvasMaximized.Provider>
          </Playback.Provider>
        </ViewMemory.Provider>
        {!playing && (
          <footer className="flex min-w-0 shrink-0 border-t px-3 py-1">
            <ResourceStatus item={item}>
              {dirty && t('Unsaved')}
              <span>{t(views.find((v) => v.id === id)?.title ?? '')}</span>
            </ResourceStatus>
          </footer>
        )}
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
            name="ux.ai.sidebar"
            placeFile={id === 'canvas' ? openFile : null}
            item={item}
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
  const actions = useExtensionActions()
  const t = useTranslation()
  const [clipboard, stage] = useState<{ paths: string[]; operation: string }>()
  const writable =
    !s.readonly && !item.readOnly && !item.guarded && !item.blocked && !item.sourceBlob
  const fixed = (i: Item) => requiredFile(item.path, i.path)
  async function request(paths: string[], operation: string, target?: string) {
    if (!writable) return
    if (paths.length > 32) return s.notice(t('Select up to 32 items'), 'warning')
    try {
      if (operation === 'move' || operation === 'delete') {
        if (paths.some((path) => requiredFile(item.path, path)))
          return s.notice(t('Required project file'), 'warning')
        if (
          Object.keys(s.state).some(
            (k) =>
              s.state[k] &&
              (k === 'dirty:' + item.path || k.startsWith('dirty:' + item.path + '/')),
          )
        )
          return s.notice(t('Save project files first'), 'warning')
        const refs = await references(s, item.path, paths)
        if (refs.length)
          return s.notice(
            t('Remove references first') + ' · ' + refs.slice(0, 5).join(', '),
            'warning',
          )
      }
      const ok =
        operation === 'favorites'
          ? await actions.run('explorer.add-favorites', { paths })
          : operation === 'unfavorite'
            ? await actions.run('explorer.remove-favorite', { path: paths[0] })
            : await actions.run('explorer.request-file-operation', {
                paths,
                operation,
                ...(target === undefined ? {} : { target }),
              })
      if (ok && operation === 'move') stage(undefined)
      if (!ok && (operation === 'favorites' || operation === 'unfavorite'))
        s.notice(t('Operation failed'), 'warning')
    } catch (e) {
      s.notice((e as Error).message, 'error')
    }
  }
  const selection = useTreeSelection(
    item.path,
    writable ? (paths, target, copy) => request(paths, copy ? 'copy' : 'move', target) : undefined,
  )
  function shortcut(command: string) {
    const path = document.activeElement?.getAttribute('data-tree-path')
    if (!path || !writable) return
    const row = (parent(path) === item.path ? data : expanded[parent(path)])?.find(
      (i) => i.path === path,
    )
    if (!row || !selection.eligible(row)) return
    if (command === 'paste') {
      if (clipboard) request(clipboard.paths, clipboard.operation, row.dir ? path : parent(path))
      return
    }
    const entries = selection.targets(row)
    if (command !== 'copy' && entries.some((i) => i.readOnly || fixed(i))) return
    const paths = entries.map((i) => i.path)
    if (command === 'delete') request(paths, command)
    else stage({ paths, operation: command })
  }
  useKeybinding('ux.selectAll', selection.selectAll)
  useKeybinding('ux.copy', () => shortcut('copy'))
  useKeybinding('ux.cut', () => shortcut('move'))
  useKeybinding('ux.delete', () => shortcut('delete'))
  useKeybinding('ux.paste', () => shortcut('paste'))
  function groupMenu(rows: Item[]): Action[] {
    const paths = rows.map((i) => i.path)
    const files = rows.filter((i) => !i.dir)
    const disabled = !writable || rows.some((i) => i.readOnly || fixed(i))
    const copy = (value: string) => copyText(value).catch((e) => s.notice(e.message, 'error'))
    return menuGroups(
      [
        { title: t('Selected') + ' · ' + rows.length, disabled: true, run() {} },
        { title: 'Open', disabled: !files.length, run: () => selectFile(files) },
        ...(placeFile
          ? [{ title: 'Add to canvas', disabled: !files.length, run: () => placeFile(files) }]
          : []),
      ],
      [
        { title: 'Cut', disabled, run: () => stage({ paths, operation: 'move' }) },
        { title: 'Copy', disabled: !writable, run: () => stage({ paths, operation: 'copy' }) },
        { title: 'Copy relative path', run: () => copy(paths.join('\n')) },
        ...resourceCopyActions(
          rows[0],
          s.root,
          copy,
          rows.flatMap((i) => resourceAddress(i, s.root)?.uri ?? []),
        ),
      ],
      [
        { title: 'Move to', disabled, run: () => request(paths, 'move') },
        { title: 'Copy to', disabled: !writable, run: () => request(paths, 'copy') },
        { title: 'Favorites', disabled: !writable, run: () => request(paths, 'favorites') },
      ],
      [{ title: 'Delete', disabled, run: () => request(paths, 'delete') }],
    )
  }
  const list = (path: string) => s.api('list', { path })
  const [generation, bump] = useState(0)
  const paths = JSON.stringify(Object.keys(expanded))
  useEffect(
    () =>
      watchFiles(
        (events) => {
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
        },
        { subtrees: [item.path] },
      ),
    [paths, item.path],
  )
  const { data, error } = useData<Item[]>(() => list(item.path), [item.path, generation])
  async function toggle(i: Item) {
    if (Object.hasOwn(expanded, i.path)) {
      const next = { ...expanded }
      delete next[i.path]
      set(next)
    } else {
      try {
        const children = await list(i.path)
        set((previous) => ({ ...previous, [i.path]: children }))
      } catch (e) {
        s.notice((e as Error).message, 'error')
      }
    }
  }
  function select(i: Item) {
    if (!i.blocked) i.dir ? toggle(i) : selectFile(i)
  }
  const [dialog, show] = useState<'new' | 'rename'>()
  const [source, choose] = useState('')
  const [busy, wait] = useState(false)
  const [failure, fail] = useState('')
  function promptFile(mode: NonNullable<typeof dialog>, file?: Item) {
    fail('')
    choose(file?.name ?? '')
    show(mode)
  }
  async function submit({ value: name }: { value: string }) {
    if (!writable || busy) return
    wait(true)
    fail('')
    try {
      let filename = name.trim()
      if (!filename || /^[.]|[\\/:\x00-\x1f]/.test(filename)) throw Error(t('Invalid filename'))
      if (!/\.mdx$/i.test(filename)) filename += '.mdx'
      const path = item.path + '/' + filename
      if (dialog === 'rename') {
        if (!isPage(filename) || /^index\.mdx$/i.test(filename)) throw Error(t('Invalid filename'))
        if (
          Object.keys(s.state).some(
            (k) =>
              s.state[k] &&
              (k === 'dirty:' + item.path || k.startsWith('dirty:' + item.path + '/')),
          )
        )
          throw Error(t('Save project files first'))
        await renamePage(s, item.path, source, filename)
      } else {
        const base = filename.slice(0, -4)
        if (!isPage(filename) || /^index\.mdx$/i.test(filename)) throw Error(t('Invalid filename'))
        const text = blankPage(base)
        await s.api('save', { path, text })
      }
      show(undefined)
      bump((n) => n + 1)
      if (dialog !== 'rename') selectFile({ path, name: filename, dir: false })
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  function upload() {
    if (!writable) return
    pickFiles(false, async (files) => {
      try {
        for (const file of files) {
          if (/\.mdx$/i.test(file.name)) {
            const path = item.path + '/' + file.name
            const text = await file.text()
            if (!isPage(file.name)) throw Error(t('Invalid filename'))
            parsePage(text)
            await s.api('save', { path, text })
            selectFile({ path, name: file.name, dir: false })
          } else await uploadAsset(s, item.path, file)
        }
      } catch (e) {
        s.notice((e as Error).message, 'error')
      } finally {
        bump((n) => n + 1)
      }
    })
  }
  return (
    <>
      {dialog && (
        <GlobalPrompt
          title={dialog === 'rename' ? 'Rename' : 'New page'}
          confirm={dialog === 'rename' ? 'Rename' : 'Create'}
          input={{ label: t('File name'), placeholder: t('File name'), value: source }}
          busy={busy}
          disabled={!writable}
          error={failure}
          onCancel={() => show(undefined)}
          onConfirm={submit}
        />
      )}
      <div className="bar">
        <b className="truncate">{item.name}</b>
        {writable && (
          <MoreMenu
            label="Folder actions"
            items={menuGroups(
              [{ title: 'New page', run: () => promptFile('new') }],
              [
                { title: 'Import files', run: upload },
                {
                  title: 'Paste here',
                  disabled: !clipboard,
                  run: () => clipboard && request(clipboard.paths, clipboard.operation, item.path),
                },
              ],
            )}
          />
        )}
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
            <FileTree
              compactRootFiles
              items={data}
              expanded={expanded}
              toggle={toggle}
              select={select}
              selection={selection}
              active={active}
              actions={(i) => () =>
                selection.targets(i).length > 1
                  ? groupMenu(selection.targets(i))
                  : [
                      ...(writable && clipboard && i.dir && !i.readOnly && selection.eligible(i)
                        ? [
                            {
                              title: 'Paste here',
                              run: () => request(clipboard.paths, clipboard.operation, i.path),
                            },
                          ]
                        : []),
                      { title: 'Open', disabled: i.blocked, run: () => select(i) },
                      ...(writable &&
                      !i.readOnly &&
                      !i.guarded &&
                      !i.blocked &&
                      !i.dir &&
                      /\.mdx$/i.test(i.name) &&
                      parent(i.path) === item.path &&
                      isPage(i.name)
                        ? [
                            {
                              title: 'Import new version',
                              disabled: !!s.state['dirty:' + i.path],
                              run: () =>
                                pickFiles(false, async (files) => {
                                  try {
                                    if (files.length !== 1) throw Error(t('Select one file'))
                                    await importVersion(s, item.path, i.path, files[0])
                                  } catch (e) {
                                    s.notice((e as Error).message, 'error')
                                  }
                                }),
                            },
                            {
                              title: 'Rename',
                              disabled: i.name === 'index.mdx',
                              run: () => promptFile('rename', i),
                            },
                          ]
                        : []),
                      ...(writable && selection.eligible(i)
                        ? [
                            {
                              title: 'Cut',
                              disabled: i.readOnly || fixed(i),
                              run: () => stage({ paths: [i.path], operation: 'move' }),
                            },
                            {
                              title: 'Copy',
                              run: () => stage({ paths: [i.path], operation: 'copy' }),
                            },
                            {
                              title: 'Delete',
                              disabled: i.readOnly || fixed(i),
                              run: () => request([i.path], 'delete'),
                            },
                          ]
                        : []),
                      ...(placeFile && !i.dir && !i.blocked
                        ? [{ title: 'Add to canvas', run: () => placeFile(i) }]
                        : []),
                      ...resourceCopyActions(i, s.root, (value) =>
                        copyText(value).catch((e) => s.notice(e.message, 'error')),
                      ),
                      {
                        title: 'Properties',
                        disabled: i.blocked,
                        run: () => s.run('ux.properties', i),
                      },
                      {
                        title: s.state.favorites?.some((f: Item) => f.path === i.path)
                          ? 'Remove favorite'
                          : 'Favorites',
                        disabled: !writable || !selection.eligible(i),
                        run: () =>
                          request(
                            [i.path],
                            s.state.favorites?.some((f: Item) => f.path === i.path)
                              ? 'unfavorite'
                              : 'favorites',
                          ),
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
                    ]
              }
            />
          </>
        )}
      </div>
    </>
  )
}
const when = ({ item }: any) => item?.dir && item.ext === '.ux'
export default definePlugin([
  ...[
    ['page', 'New page', 'ux.page'],
    ['settings', 'Project settings', 'ux.settings'],
    ['export', 'Export project', 'ux.export'],
  ].map(([key, title, command]) => ({
    slot: 'project.menu',
    id: 'ux.' + key,
    projectType: 'ux:ai',
    title,
    command,
    condition: { 'item.projectType': 'ux:ai' },
    requiresWrite: key === 'page',
  })),
  {
    slot: 'project.menu',
    id: 'ux.status',
    projectType: 'ux:ai',
    title: 'Set status',
    command: 'ux.setStatus',
    condition: { 'item.ext': '.ux' },
    field: 'status',
    choices: projectStatuses,
    requiresWrite: true,
  },
  {
    slot: 'resource.types',
    id: 'ai',
    title: 'UX',
    match: { dir: true, extensions: ['.ux'] },
    create: {
      schema: { type: 'object', properties: {} },
      template: {
        ...template,
        'index.json': {
          ...template['index.json'],
          project: {
            ...template['index.json'].project,
            id: { $generate: 'uuid' },
            title: { $context: 'name' },
          },
        },
      },
    },
  },
  {
    slot: 'project.types',
    presentation: 'package',
    identify: { anyFiles: ['index.mdx'] },
    cardFile: 'index.json',
    cardSection: 'project',
    statuses: projectStatuses,
    template,
    match: { dir: true, extensions: ['.ux'] },
    id: 'ai',
    when,
  },
  {
    slot: 'project.icon',
    surface: 'glyph',
    glyph: 'Boxes',
    match: { dir: true, extensions: ['.ux'] },
    id: 'ai',
    when,
    view: ({ size }: any) => <Boxes size={size} color="var(--link)" />,
  },
  {
    slot: 'resource.views',
    role: 'primary',
    projectType: 'ux:ai',
    viewerCapabilities: { preview: true, edit: true, export: true },
    title: 'UX',
    match: { dir: true, extensions: ['.ux'] },
    id: 'ai',
    when,
    view: Project,
  },
  { slot: 'ux.ai.sidebar', id: 'ai.tree', view: ProjectTree },
])
