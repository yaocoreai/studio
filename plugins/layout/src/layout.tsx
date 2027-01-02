import { InstallPrompt } from './install-review'
import { Discovery } from './settings'
import { ShortcutHints } from './keys'
import { BrandIcon } from './brand'
import { useRef, useEffect, createContext, useContext } from 'react'
import { TrustedText, type ShellEvent, definePlugin, Slot, useStudio, useTranslation } from '@studio/sdk/react'
import { ActionTooltip, OverlayHost, NoticeHost, useNotice, PromptHost, Tabs, EmptyState, ordered } from '@studio/ui'
import { GlyphBlocks as Blocks, GlyphLayoutGrid as LayoutGrid } from '@studio/ui'
function Logo() {
  const { config } = useStudio()
  const t = useTranslation()
  const name = config.brandName?.trim() || t("Studio")
  return (
    <div className="brand min-w-0 max-w-[35vw]">
      <BrandIcon />
      <ActionTooltip label={name}>
        <b className="truncate">
          {name}
        </b>
      </ActionTooltip>
    </div>
  )
}
const Notifications = createContext<ReturnType<typeof useNotice>['current'] | null>(null)
function Notices() {
  const current = useContext(Notifications)
  const { config } = useStudio()
  return <><ShortcutHints/>{current && <NoticeHost current={current} position={config.noticePosition} />}</>
}
function Layout({ event }: { event?: ShellEvent }) {
  const t = useTranslation()
  const { current, notice } = useNotice()
  useEffect(() => {
    if (!event) return
    if (event.kind === 'configSaved') notice("Settings saved", 'success', true)
    else if (event.kind === 'saveFailed') notice(event.message || "Save failed", 'error')
    else if (event.kind === 'notice') notice(event.message, event.tone, event.automatic)
  }, [event?.id, notice])
  const { registry, page, navigate, state, config, initialResource, askDiscovery } = useStudio()
  useEffect(() => {
    const receiver = registry.get('layout.navigation').find(row => row.acceptsResources)
    if (initialResource && !state.route && receiver) navigate(receiver.id)
  }, [initialResource?.path])
  const dirty = Object.entries(state).some(([k, v]) => k.startsWith('dirty:') && v)
  const available = registry
    .get('layout.navigation')
    .filter((x)=>!x.onDemand||x.id===page)
    .filter((x) => config.showComponents || x.id !== 'ui-explorer')
    .filter((x) => registry.get('layout.content').some((y) => y.id === x.id))
  const visited = useRef(new Set<string>())
  const sorted = ordered(available, config.navigation)
  const pages = sorted.length ? sorted : available
  const active = pages.find((x) => x.id === page) || pages[0]
  useEffect(() => {
    if (page === 'ui-explorer' && active && active.id !== page) navigate(active.id)
  }, [active?.id, page])
  if (active?.cache) visited.current.add(active.id)
  const status =
    registry.get('layout.status.left').length || registry.get('layout.status.right').length
  return (
    <div className="shell">
      <header className="mast">
        <Slot name="layout.logo" first>
          <Logo />
        </Slot>
        <Slot name="layout.client" first />
        <div className="grow" />
        {active && (
          <Tabs.Root value={active.id} onValueChange={navigate}>
            <Tabs.List aria-label={"Page navigation"} className="topnav">
              {pages.map((p) => (
                <Tabs.Trigger key={p.id} value={p.id} aria-label={t(p.title || p.id)}>
                  {p.icon}
                  <span>{t(p.title || p.id)}</span>
                </Tabs.Trigger>
              ))}
            </Tabs.List>
          </Tabs.Root>
        )}
        <div className="utilities">
          <Slot name="layout.actions" />
          <Slot name="layout.settings" first />
        </div>
      </header>
      {askDiscovery && <Discovery prompt />}
      <TrustedText><InstallPrompt /></TrustedText>
      <main style={{position:"relative"}}>
        {active ? (
          pages.map((p) =>
            p === active || visited.current.has(p.id) || (dirty && p.cache) ? (
              <div className="page-host" key={p.id}
                hidden={p !== active}
                inert={p !== active}>
                <Slot name="layout.content" select={p.id} first />
              </div>
            ) : null,
          )
        ) : (
          <Slot name="layout.welcome">
            <EmptyState>No pages available. Enable a page extension in Settings.</EmptyState>
          </Slot>
        )}
      </main>
      {!!status && (
        <footer>
          <Slot name="layout.status.left" />
          <div className="grow" />
          <Slot name="layout.status.right" />
        </footer>
      )}
      <OverlayHost />
      <PromptHost action={'layout.show-prompt'} />
      <Notifications.Provider value={current}>
        <Slot name="layout.overlay" />
      </Notifications.Provider>
    </div>
  )
}
export default definePlugin([
  { id: 'layout', slot: 'shell.root', view: Layout },
  { id: 'layout.notifications', slot: 'layout.overlay', view: Notices },
])
