import { useState, useEffect, useRef } from 'react'
import { copyText, useStudio, useTranslation } from '@studio/sdk'
import { Badge, Button, IconButton, ConfirmDialog, Popover, Input } from '@studio/ui'
import { ChevronDown, Copy, ExternalLink, Folder, FolderOpen, Star, Terminal } from 'lucide-react'

type Space = {
  id: string
  name: string
  path: string
  current: boolean
  primary?: boolean
  terminal?: boolean
  url?: string
  readonly?: boolean
}
type Menu = { rows?: Space[]; version?: string; url: string }

export function SpaceMenu() {
  const s = useStudio()
  const t = useTranslation()
  const [open, show] = useState(false)
  const [menu, set] = useState<Menu>()
  const [attempt, retry] = useState(0)
  const [listError, setListError] = useState('')
  const [query, search] = useState('')
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [confirm, ask] = useState<Space>()
  const [copied, mark] = useState('')
  const seq = useRef(0)
  function changeOpen(next: boolean) {
    if (busy || confirm) return
    show(next)
    setListError('')
    fail('')
    search('')
    if (!next) set(undefined)
  }
  useEffect(() => {
    if (!open || busy || confirm) return
    // The layout header lives outside the workspace frame.
    const dismiss = () => changeOpen(false)
    window.addEventListener('blur', dismiss)
    return () => window.removeEventListener('blur', dismiss)
  }, [open, busy, confirm])
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => mark(''), 1500)
    return () => clearTimeout(timer)
  }, [copied])
  useEffect(() => {
    if (!open || busy || confirm) return
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let failures = 0
    const load = async () => {
      const id = ++seq.current
      try {
        const data = await s.api('manageSpaces', { action: 'list' })
        if (!live || seq.current !== id) return
        setListError('')
        set(data)
        failures = 0
        if (data.rows) timer = setTimeout(load, 3000)
      } catch (e: any) {
        if (!live || seq.current !== id) return
        if (++failures === 1) timer = setTimeout(load, 250)
        else setListError(e.message)
      }
    }
    void load()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [open, busy, confirm, attempt])
  async function run(action: string, row?: Space) {
    if (busy) return
    ++seq.current
    wait(true)
    fail('')
    try {
      const result = await s.api('manageSpaces', { action, id: row?.id, version: menu?.version })
      if (!result.switching) set(result)
      ask(undefined)
    } catch (e: any) {
      fail(e.message)
      ask(undefined)
    } finally {
      wait(false)
    }
  }
  function copy(url: string) {
    copyText(url).then(
      () => {
        mark(url)
        s.notice(t('Copied'), 'success')
        fail('')
      },
      () => fail('Copy failed. Check clipboard permissions.'),
    )
  }
  const rows: Space[] =
    menu?.rows ||
    (menu
      ? [
          {
            id: 'current',
            current: true,
            path: s.root,
            name: s.name,
            url: menu.url,
            readonly: s.readonly,
          },
        ]
      : [])
  const badges = [
    { label: 'Default', tone: 'bg-blue-500/10 text-blue-700 dark:text-blue-300' },
    { label: 'Terminal', tone: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
    { label: 'Recent', tone: 'bg-muted text-muted-foreground' },
  ]
  const group = (row: Space) => (row.primary ? 0 : row.terminal ? 1 : 2)
  const filter = query.trim().toLowerCase()
  const visibleRows = rows
    .filter((row) => row.path.toLowerCase().includes(filter))
    .sort((a, b) => group(a) - group(b))
  return (
    <>
      <Popover.Root open={open} onOpenChange={changeOpen} modal>
        <Popover.Trigger asChild>
          <Button
            className="min-w-0 shrink gap-1 px-1.5 font-semibold"
            title={s.root}
            aria-label={t('Switch workspace')}
          >
            <span className="truncate">{s.name || s.root}</span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          </Button>
        </Popover.Trigger>
        <Popover.Portal>
          <div
            aria-hidden="true"
            className="pointer-events-auto fixed inset-0 z-20 bg-transparent"
          />
        </Popover.Portal>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={10}
            collisionPadding={8}
            className="z-30 flex w-[368px] max-w-[calc(100vw-16px)] flex-col rounded-xl border bg-popover p-2.5 text-popover-foreground shadow-lg"
            style={{ maxHeight: 'min(80vh, var(--radix-popover-content-available-height))' }}
            aria-label={t('Workspaces')}
            onOpenAutoFocus={(e) => {
              e.preventDefault()
              if (e.target instanceof HTMLElement) e.target.focus({ preventScroll: true })
            }}
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-[16px] font-semibold">{t('Workspaces')}</span>
              {menu?.rows && !s.readonly && (
                <Button
                  className="h-7 gap-1 px-2 text-xs"
                  disabled={busy}
                  onClick={() => run('choose')}
                >
                  <FolderOpen />
                  {t('Open folder')}
                </Button>
              )}
            </div>
            {(rows.length > 4 || query.length > 0) && (
              <Input
                aria-label={t('Search workspaces')}
                placeholder={t('Search workspaces')}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            )}
            {listError && (
              <div role="alert" className="flex items-center justify-between gap-2 p-2 text-sm">
                <span>{t(listError)}</span>
                <Button
                  onClick={() => {
                    setListError('')
                    retry((n) => n + 1)
                  }}
                >
                  {t('Retry')}
                </Button>
              </div>
            )}
            {error && (
              <p role="alert" className="p-2 text-sm text-destructive">
                {t(error)}
              </p>
            )}
            <div className="mt-2 min-h-0 overflow-auto overscroll-contain">
              {!menu && !error && !listError && (
                <p className="p-2 text-muted-foreground">{t('Loading…')}</p>
              )}
              {menu && filter && !visibleRows.length && !listError && (
                <p role="status" className="p-2 text-sm text-muted-foreground">
                  {t('No matches')}
                </p>
              )}
              {visibleRows.map((r) => {
                const badge = badges[group(r)]
                return (
                  <div
                    key={r.id}
                    className={
                      'relative mb-2 rounded-lg border last:mb-0 ' +
                      (r.current ? 'border-foreground/20 bg-muted' : 'hover:bg-muted/60')
                    }
                  >
                    <Button
                      variant="unstyled"
                      aria-current={r.current ? 'true' : undefined}
                      aria-disabled={r.current || busy}
                      className={
                        'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-foreground focus-visible:ring-2 ' +
                        (r.current ? 'cursor-default' : 'cursor-pointer')
                      }
                      onClick={() => {
                        if (!r.current && !busy) void run('switch', r)
                      }}
                    >
                      <span className="relative grid size-8 shrink-0 place-items-center rounded-md border bg-background">
                        {r.terminal ? <Terminal size={16} /> : <Folder size={16} />}
                        {r.url && (
                          <span className="absolute -bottom-0.5 -right-0.5 size-2 rounded-full bg-emerald-500 ring-2 ring-background" />
                        )}
                      </span>
                      <span className="min-w-0 grow">
                        <span className="flex h-6 items-center gap-2 pr-[88px] text-[13px] font-semibold">
                          <span className="truncate" title={r.name}>
                            {r.name || r.path}
                          </span>
                          {menu?.rows && (
                            <Badge
                              className={
                                'h-[18px] shrink-0 rounded-md px-1.5 text-[11px] font-medium leading-none ' +
                                badge.tone
                              }
                            >
                              {t(badge.label)}
                            </Badge>
                          )}
                        </span>
                        <span
                          className="mt-1 block truncate text-xs leading-4 text-muted-foreground"
                          title={r.path}
                        >
                          {!r.url
                            ? t('Offline') + ' · '
                            : r.readonly
                              ? t('Read-only workspace') + ' · '
                              : ''}
                          {r.path}
                        </span>
                      </span>
                    </Button>
                    <div className="absolute right-2.5 top-2.5 flex items-center gap-0.5 text-muted-foreground [&_button]:relative [&_button]:size-[24px] [&_button]:p-0 [&_button]:after:absolute [&_button]:after:inset-[2px] [&_button]:after:rounded-[5px] [&_button]:after:border [&_button]:after:border-border [&_button:hover]:after:border-foreground/30 [&_svg]:size-[12px]!">
                      {r.url && menu?.rows && (
                        <IconButton
                          label={t('Open in browser') + ' ' + r.name}
                          title={t('Open in browser') + ' · ' + r.url}
                          disabled={busy}
                          onClick={() => run('browser', r)}
                        >
                          <ExternalLink />
                        </IconButton>
                      )}
                      {r.url && (
                        <IconButton
                          label={t('Copy workspace URL') + ' ' + r.name}
                          title={t('Copy workspace URL') + ' · ' + r.url}
                          onClick={() => copy(r.url!)}
                        >
                          <Copy className={copied === r.url ? 'text-emerald-600' : undefined} />
                        </IconButton>
                      )}
                      {r.primary ? (
                        <span
                          className="m-[2px] grid size-[20px] place-items-center rounded-[5px] border text-foreground"
                          title={t('Default workspace')}
                        >
                          <Star className="fill-current" aria-label={t('Default workspace')} />
                        </span>
                      ) : (
                        menu?.rows &&
                        !s.readonly &&
                        !r.readonly && (
                          <IconButton
                            disabled={busy}
                            label={t('Set as default workspace')}
                            onClick={() => ask(r)}
                          >
                            <Star />
                          </IconButton>
                        )
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {confirm && (
        <ConfirmDialog
          title={t('Set as default workspace')}
          confirm={t('Confirm')}
          busy={busy}
          onConfirm={() => run('default', confirm)}
          onCancel={() => ask(undefined)}
        >
          <p>{t('Studio will open this folder on the next launch. Your files will not move.')}</p>
          <p className="mt-2 break-all font-mono">{confirm.path}</p>
        </ConfirmDialog>
      )}
    </>
  )
}
