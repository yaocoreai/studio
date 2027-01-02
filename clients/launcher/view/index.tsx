import { useEffect, useState } from 'react'
import {
  definePlugin,
  useStudio,
  useWorkbenchPopover,
  useTranslation,
  useExtensionActions,
} from '@studio/sdk/react'
import {
  ActionTooltip,
  LoadingState,
  Button,
  MoreMenu,
  menuGroups,
  Shadcn,
  WorkbenchPopover,
  PreferenceGroup,
  PreferenceRow,
  SelectField,
  Badge,
  Modal,
  Input,
  InlineMessage,
} from '@studio/ui'
import { ChevronDown, Settings, Plus, Check, Folder, FolderOpen, RefreshCw } from 'lucide-react'

type Row = {
  id: string
  path: string
  name: string
  current: boolean
  missing: boolean
  url?: string
}
type Menu = {
  needsFolder?: boolean
  rows: Row[]
  version: string
  startup: string
  fixed?: string
  window: string
}
function Folders({ close, required = false }: { close?: () => void; required?: boolean }) {
  const actions = useExtensionActions()
  const s = useStudio(),
    t = useTranslation()
  const [menu, set] = useState<Menu>(),
    [error, fail] = useState(''),
    [query, search] = useState(''),
    [busy, wait] = useState(false)
  const [editing, edit] = useState(''),
    [name, rename] = useState('')
  async function run(action: string, row?: Row, value?: unknown) {
    if (busy) return
    wait(true)
    fail('')
    try {
      const result = await s.api('clientRequest', {
        action,
        navigate: action === 'switch' || action === 'choose',
        id: row?.id,
        version: menu?.version,
        value,
      })
      if (action === 'list' && !result.rows) throw Error(t('Unavailable'))
      if (!result.switching && result.rows) set((previous) => ({ ...previous, ...result }))
      if (
        !result.switching &&
        (action === 'switch' || (action === 'choose' && result.version !== menu?.version))
      )
        close?.()
      edit('')
    } catch (e) {
      const message = (e as Error).message || t('Unavailable')
      if (!menu || action === 'rename') fail(message)
      else s.notice(message, 'error')
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    void run('list')
  }, [])
  if (!menu && !error) return <LoadingState compact>{t('Reading…')}</LoadingState>
  if (!menu)
    return (
      <div className="p-4">
        {error && <InlineMessage kind="alert">{error}</InlineMessage>}
        <Button onClick={() => run('list')}>{t('Refresh')}</Button>
      </div>
    )
  const needle = query.trim().toLowerCase()
  const matches = (row: Row) => (row.name + ' ' + row.path).toLowerCase().includes(needle)
  const names = new Set<string>()
  const duplicates = new Set<string>()
  for (const row of menu.rows) {
    if (names.has(row.name)) duplicates.add(row.name)
    names.add(row.name)
  }
  const locked = busy || s.readonly
  const shared = (
    <>
      {menu.rows.length > 6 && (
        <Input
          autoFocus={!!close || required}
          aria-label={t('Search projects')}
          placeholder={t('Search projects')}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {needle && !menu.rows.some(matches) && (
        <p className="p-2 text-sm text-muted-foreground">{t('No results')}</p>
      )}
    </>
  )
  if (close || required) {
    async function manage() {
      wait(true)
      try {
        if (
          !s.shellOwner ||
          (await actions.run(s.shellOwner + '.open-settings', {
            pluginId: 'launcher-ui',
          })) === false
        )
          throw Error(t('Unavailable'))
        close?.()
      } catch {
        s.notice(t('Unavailable'), 'error')
        wait(false)
      }
    }
    const item = 'w-full justify-start text-left font-normal'
    return (
      <div
        className="flex min-h-0 flex-col gap-1"
        style={{ maxHeight: required ? '70vh' : 'inherit', padding: required ? 12 : 4 }}
        onKeyDown={(event) => {
          if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return
          const options = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>('button:enabled, input:enabled'),
          )
          if (!options.length) return
          event.preventDefault()
          const index = options.indexOf(event.target as HTMLElement)
          options[
            (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
          ].focus()
        }}
      >
        {shared}
        <div style={{ overflowY: 'auto', minHeight: 0 }}>
          {menu.rows.filter(matches).map((row) => (
            <Button
              key={row.id}
              variant="ghost"
              tooltip={row.path}
              className={item}
              style={{ height: 'auto', minHeight: 32, opacity: row.current ? 1 : undefined }}
              disabled={busy || row.current || row.missing}
              aria-current={row.current || undefined}
              onClick={() => run('switch', row)}
            >
              {row.current ? <FolderOpen /> : <Folder />}
              <span className="min-w-0 flex-1 truncate">
                {row.name}
                {duplicates.has(row.name) && (
                  <small className="block truncate text-muted-foreground">{row.path}</small>
                )}
              </span>
              {row.current && <Check />}
              {row.missing && (
                <small className="text-muted-foreground">{t('Folder missing')}</small>
              )}
            </Button>
          ))}
        </div>
        {!!menu.rows.length && <Shadcn.Separator />}
        <div>
          <Button className={item} disabled={locked} onClick={() => run('choose')}>
            <Plus />
            {t('Add project')}
          </Button>
          {!required && (
            <Button className={item} disabled={busy} onClick={manage}>
              <Settings />
              {t('Manage projects')}
            </Button>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="preference-stack min-w-0">
      <div className="grid min-w-0 gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">{t('Manage projects')}</h4>
          <div className="flex items-center gap-1">
            <Button
              size="icon-sm"
              aria-label={t('Refresh')}
              tooltip={t('Refresh')}
              disabled={busy}
              onClick={() => run('list')}
            >
              <RefreshCw />
            </Button>
            <Button variant="outline" size="sm" disabled={locked} onClick={() => run('choose')}>
              <Plus />
              {t('Add project')}
            </Button>
          </div>
        </div>
        {shared}
        {menu.rows.some(matches) && (
          <PreferenceGroup>
            {menu.rows.map((row, i) =>
              !matches(row) ? null : (
                <div key={row.id} className="border-b py-3 last:border-b-0">
                  <div className="flex items-center gap-2">
                    {row.current ? (
                      <FolderOpen size={16} className="shrink-0" />
                    ) : (
                      <Folder size={16} className="shrink-0 text-muted-foreground" />
                    )}
                    <Button
                      variant="unstyled"
                      className="min-w-0 flex-1 text-left text-sm"
                      tooltip={row.path}
                      style={{ opacity: row.current ? 1 : undefined }}
                      disabled={busy || row.current || row.missing}
                      onClick={() => run('switch', row)}
                    >
                      <span className="block truncate font-medium">{row.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {row.path}
                      </span>
                    </Button>
                    {row.current && <Badge>{t('Current project')}</Badge>}
                    {row.missing && <small>{t('Folder missing')}</small>}
                    <MoreMenu
                      side="left"
                      align="start"
                      label={row.name + ' · ' + t('Project actions')}
                      items={menuGroups(
                        [
                          {
                            title: 'Rename',
                            disabled: locked,
                            run: () => {
                              fail('')
                              edit(row.id)
                              rename(row.name)
                            },
                          },
                          {
                            title: 'Relocate folder',
                            disabled: locked,
                            run: () => run('relocate', row),
                          },
                          {
                            title: 'Open on startup',
                            checked: menu.fixed === row.path,
                            disabled: locked || row.missing,
                            run: () => run('startup', row, 'fixed'),
                          },
                        ],
                        [
                          {
                            title: 'Move up',
                            disabled: locked,
                            run: () => run('move', row, i - 1),
                          },
                          {
                            title: 'Move down',
                            disabled: locked,
                            run: () => run('move', row, i + 1),
                          },
                        ].filter((_, direction) =>
                          direction === 0 ? i > 0 : i + 1 < menu.rows.length,
                        ),
                        [
                          {
                            title: 'Remove from list',
                            disabled: locked,
                            run: () => run('remove', row),
                          },
                        ],
                      )}
                    />
                  </div>
                  {editing === row.id && (
                    <form
                      className="mt-2 flex flex-wrap gap-2"
                      onSubmit={(event) => {
                        event.preventDefault()
                        if (!locked && name.trim()) void run('rename', row, name)
                      }}
                    >
                      {error && <InlineMessage kind="alert">{error}</InlineMessage>}
                      <Input
                        autoFocus
                        className="min-w-0 flex-1"
                        aria-label={t('Name')}
                        value={name}
                        onChange={(e) => {
                          fail('')
                          rename(e.target.value)
                        }}
                      />
                      <Button type="submit" variant="primary" disabled={!name.trim() || locked}>
                        {t('Save')}
                      </Button>
                      <Button
                        onClick={() => {
                          fail('')
                          edit('')
                        }}
                      >
                        {t('Cancel')}
                      </Button>
                    </form>
                  )}
                </div>
              ),
            )}
          </PreferenceGroup>
        )}
      </div>
      <PreferenceGroup title="Startup preferences">
        <PreferenceRow label="Open on startup">
          <SelectField
            className="w-44 max-w-full"
            label="Open on startup"
            disabled={locked}
            value={
              menu.startup === 'fixed'
                ? menu.rows.find((row) => row.path === menu.fixed)?.id
                : menu.startup
            }
            items={[
              { value: 'last', label: 'Restore last project' },
              { value: 'choose', label: 'Always choose a project' },
              ...menu.rows.map((row) => ({
                value: row.id,
                label: duplicates.has(row.name) ? row.path : row.name,
                disabled: row.missing,
              })),
            ]}
            onValueChange={(value) => {
              const row = menu.rows.find((row) => row.id === value)
              void run('startup', row, row ? 'fixed' : value)
            }}
          />
        </PreferenceRow>
        <PreferenceRow label="Open projects in">
          <SelectField
            className="w-44 max-w-full"
            label="Open projects in"
            disabled={locked}
            value={menu.window}
            items={[
              { value: 'reuse', label: 'Current window' },
              { value: 'new', label: 'Open in new window' },
            ]}
            onValueChange={(value) => run('window', undefined, value)}
          />
        </PreferenceRow>
      </PreferenceGroup>
    </div>
  )
}
function Entry() {
  const choose = useWorkbenchPopover('launcher-ui.choose')
  const s = useStudio(),
    t = useTranslation()
  const [current, setCurrent] = useState<Row>()
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function follow() {
      do {
        const data = await s.api('clientRequest', { action: 'list' }, signal)
        if (signal.aborted || !data.rows) return
        setAvailable(true)
        setCurrent(data.rows.find((row: Row) => row.current))
        if (!(await s.api('clientRequest', { watch: true, version: data.version }, signal))) return
      } while (!signal.aborted)
    }
    void follow().catch(() => {
      // Keep the switcher reachable for a retry after a transient client error.
      if (!signal.aborted) setAvailable(true)
    })
    return () => controller.abort()
  }, [s.api])
  const title = (
    <ActionTooltip dense label={current?.path || s.name}>
      <span className="truncate font-semibold">{current?.name || s.name}</span>
    </ActionTooltip>
  )
  return (
    <div className="flex h-full w-full items-center" style={{ background: 'var(--paper)' }}>
      {available ? (
        <Button
          aria-label={t('Switch project')}
          aria-haspopup="dialog"
          className="min-w-0 max-w-full"
          style={{ paddingInline: 4, flexShrink: 1 }}
          onClick={(event) => choose(event.currentTarget)}
        >
          {title}
          <ChevronDown size={14} className="text-muted-foreground" />
        </Button>
      ) : (
        title
      )}
    </div>
  )
}
function Overlay() {
  const s = useStudio(),
    t = useTranslation()
  const [required, requireFolder] = useState(false)
  useEffect(() => {
    let live = true
    s.api('clientRequest', { action: 'list' })
      .then((data) => {
        if (live && data.needsFolder) {
          requireFolder(true)
        }
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  return required ? (
    <Modal open title={t('Choose a project')} onOpenChange={() => {}}>
      <Folders required />
    </Modal>
  ) : (
    <WorkbenchPopover command="launcher-ui.choose" label={t('Switch project')}>
      {(close) => <Folders close={close} />}
    </WorkbenchPopover>
  )
}
export default definePlugin([
  { slot: 'explorer.sidebarTitle', id: 'launcher-ui', view: Entry },
  {
    slot: 'layout.overlay',
    id: 'launcher-ui',
    surface: 'overlay',
    view: Overlay,
  },
  {
    slot: 'settings.content',
    id: 'launcher-ui',
    surface: 'settings',
    view: Folders,
  },
])
