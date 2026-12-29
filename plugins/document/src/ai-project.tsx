import { DialogForm, Input, pickFiles, SelectField } from '@studio/ui'
import { renamePage, uploadAsset } from './imports'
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
import { createContext, useState, useEffect } from 'react'
import { Boxes, PanelRight } from 'lucide-react'
import { useStudio, definePlugin, Slot, type Item, useData, baseName, pathJoin } from '@studio/sdk'
import {
  ResourceProperties,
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
  const views = s.registry.get('ai.content')
  const [choice, choose] = useState(
      (item as Item & { view?: string }).view || (s.config.boardFirst ? 'board' : 'canvas'),
    ),
    [activePath, highlight] = useState('')
  const [width, resize] = useState(s.state.projectWidth || 232)
  const id = views.find((v) => v.id === choice)?.id || views[0]?.id
  const [maximized, setMaximized] = useState<boolean | null>(null)
  const hideSidebar = id === 'canvas' && maximized !== false
  const visible = sidebarOpen && !hideSidebar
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
                {editable && <Details item={item} dirty={!!dirty} />}
                <Slot name="ai.toolbar" item={item} />
              </Toolbar>
            </div>
            <div className="shrink-0" ref={mountTools} />
          </div>
          <IconButton
            label={'Project files'}
            disabled={hideSidebar}
            aria-pressed={visible}
            onClick={() => toggle(!visible)}
          >
            <PanelRight />
          </IconButton>
        </div>
        <CanvasMaximized.Provider value={setMaximized}>
          <ProjectTools.Provider value={tools}>
            <Slot
              name="ai.content"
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
  const [properties, inspect] = useState<Item>()
  const actions = useExtensionActions()
  const t = useTranslation()
  const [clipboard, stage] = useState<{ paths: string[]; operation: string }>()
  const writable =
    !s.readonly && !item.readOnly && !item.guarded && !item.blocked && !item.sourceBlob
  async function request(paths: string[], operation: string, target?: string) {
    if (!writable) return
    if (paths.length > 32) return s.notice(t('Select up to 32 items'), 'warning')
    try {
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
    if (command !== 'copy' && entries.some((i) => i.readOnly)) return
    const paths = entries.map((i) => i.path)
    if (command === 'delete') request(paths, command)
    else stage({ paths, operation: command })
  }
  useKeybinding('document.selectAll', selection.selectAll)
  useKeybinding('document.copy', () => shortcut('copy'))
  useKeybinding('document.cut', () => shortcut('move'))
  useKeybinding('document.delete', () => shortcut('delete'))
  useKeybinding('document.paste', () => shortcut('paste'))
  function groupMenu(rows: Item[]): Action[] {
    const paths = rows.map((i) => i.path)
    const files = rows.filter((i) => !i.dir)
    const disabled = !writable || rows.some((i) => i.readOnly)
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
  const [dialog, show] = useState<'new' | 'rename' | 'language'>()
  const [name, rename] = useState('')
  const [source, choose] = useState('')
  const [locale, language] = useState('zh')
  const [busy, wait] = useState(false)
  const [failure, fail] = useState('')
  const pages = (data ?? []).filter(
    (f) => !f.dir && !f.guarded && !f.blocked && /\.mdx$/i.test(f.name),
  )
  function promptFile(mode: NonNullable<typeof dialog>, file?: Item) {
    fail('')
    choose(file?.name ?? pages.find((f) => f.name === 'index.mdx')?.name ?? pages[0]?.name ?? '')
    rename(file?.name ?? '')
    show(mode)
  }
  const translated = source.replace(/\.mdx$/i, '-' + locale + '.mdx')
  async function submit() {
    if (!writable || busy) return
    wait(true)
    fail('')
    try {
      let filename = name.trim()
      if (dialog === 'language') filename = translated
      if (!filename || /^[.]|[\\/:\x00-\x1f]/.test(filename)) throw Error(t('Invalid filename'))
      if (!/\.mdx$/i.test(filename)) filename += '.mdx'
      const path = item.path + '/' + filename
      if (dialog === 'rename') {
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
        let text = '# ' + base.replace(/[<>{}]/g, '') + '\n'
        if (dialog === 'language') {
          const input = await s.api('read', { path: item.path + '/' + source })
          if (input.protectedFields || !input.editableText || !input.revision)
            throw Error(t('Read-only'))
          text = input.text
        }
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
        <DialogForm
          title={
            dialog === 'language'
              ? 'Add language version'
              : dialog === 'rename'
                ? 'Rename'
                : 'New page'
          }
          confirm={dialog === 'rename' ? 'Rename' : 'Create'}
          busy={busy}
          error={failure}
          onCancel={() => show(undefined)}
          onSubmit={submit}
        >
          {dialog === 'language' ? (
            <>
              <SelectField
                label="Source page"
                items={pages.map((f) => ({ value: f.name, label: f.name }))}
                value={source}
                onValueChange={choose}
              />
              <SelectField
                label="Language"
                items={[
                  'en',
                  'zh',
                  'zh-CN',
                  'zh-TW',
                  'ja',
                  'ko',
                  'de',
                  'fr',
                  'es',
                  'it',
                  'pt',
                  'ru',
                ].map((value) => ({
                  value,
                  label:
                    new Intl.DisplayNames([s.config.language || 'en'], { type: 'language' }).of(
                      value,
                    ) || value,
                }))}
                value={locale}
                onValueChange={language}
              />
              <span>{translated}</span>
            </>
          ) : (
            <Input
              required
              data-autofocus=""
              aria-label={t('File name')}
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
          )}
        </DialogForm>
      )}
      <div className="bar">
        <b className="truncate">{item.name}</b>
        {writable && (
          <MoreMenu
            label="Folder actions"
            items={menuGroups(
              [
                { title: 'New page', run: () => promptFile('new') },
                {
                  title: 'Add language version',
                  disabled: !pages.length,
                  run: () => promptFile('language'),
                },
              ],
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
            {properties && (
              <ResourceProperties item={properties} close={() => inspect(undefined)} />
            )}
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
                      parent(i.path) === item.path
                        ? [
                            { title: 'Add language version', run: () => promptFile('language', i) },
                            { title: 'Rename', run: () => promptFile('rename', i) },
                          ]
                        : []),
                      ...(writable && selection.eligible(i)
                        ? [
                            {
                              title: 'Cut',
                              disabled: i.readOnly,
                              run: () => stage({ paths: [i.path], operation: 'move' }),
                            },
                            {
                              title: 'Copy',
                              run: () => stage({ paths: [i.path], operation: 'copy' }),
                            },
                            {
                              title: 'Delete',
                              disabled: i.readOnly,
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
                      { title: 'Properties', disabled: i.blocked, run: () => inspect(i) },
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
const when = ({ item }: any) => item?.dir && item.ext === '.ax'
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
    condition: { 'item.ext': '.ax' },
    field: 'status',
    choices: projectStatuses,
    requiresWrite: true,
  },
  {
    slot: 'resource.types',
    id: 'ai',
    title: 'Interactive documents',
    match: { dir: true, extensions: ['.ax'] },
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
          canvas: {
            ...template['index.json'].canvas,
            nodes: template['index.json'].canvas.nodes.map((n) => ({
              ...n,
              title: { $context: 'name' },
            })),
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
    match: { dir: true, extensions: ['.ax'] },
    id: 'ai',
    when,
  },
  {
    slot: 'project.icon',
    surface: 'glyph',
    glyph: 'Boxes',
    match: { dir: true, extensions: ['.ax'] },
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
    match: { dir: true, extensions: ['.ax'] },
    id: 'ai',
    when,
    view: Project,
  },
  { slot: 'ai.sidebar', id: 'ai.tree', view: ProjectTree },
])
