import { GlyphTriangleAlert as TriangleAlert } from '@studio/ui'
import { useEffect, useRef, useState } from 'react'
import {
  useStudio,
  editMapping,
  shortcutConflicts,
  useKeybinding,
  useKeybindings,
  shortcutChord,
  shortcutLabel,
  shortcutOptions,
  shortcutNextKey,
  useCommand,
} from '@studio/sdk/react'
import {
  EmptyState,
  InlineMessage,
  Button,
  PreferenceSwitch,
  PreferenceRow,
  GlyphKeyboard,
  Input,
  QuickList,
  ShortcutBadge,
  StatusOverlay,
  PreferenceGroup,
  SegmentedControl,
  useLabels,
} from '@studio/ui'

function useRows() {
  const s = useStudio(),
    l = useLabels()
  const { leader } = shortcutOptions(s.config.keybindings, s.state.keybindings)
  return useKeybindings().map((b) => ({
    ...b,
    configured: [b.primary, b.secondaryValue].map((key) => key.replace('Leader ', leader + ' → ')),
    display: [b.keys, b.secondary]
      .filter(Boolean)
      .join(' / ')
      .replaceAll('Leader ', leader + ' → '),
    label: l(b.title),
    plugin: s.plugins.find((p) => p.id === b.owner)?.title || b.owner,
  }))
}
type Row = ReturnType<typeof useRows>[number]
const matches = (r: Row, q: string, settings = false) =>
  [
    r.id,
    r.label,
    r.display,
    shortcutLabel(r.display),
    ...(settings
      ? [...r.configured, ...r.configured.map(shortcutLabel), r.primary, r.secondaryValue]
      : [r.keys, r.secondary]),
    r.plugin,
  ]
    .join(' ')
    .toLowerCase()
    .includes(q.trim().toLowerCase())
export function Palette() {
  const s = useStudio(),
    l = useLabels(),
    rows = useRows()
  const [open, show] = useState(false),
    [q, set] = useState('')
  const [context, remember] = useState<string[]>([])
  function launch({ viewCommands }: { viewCommands: string[] }) {
    remember(viewCommands)
    set('')
    show(true)
  }
  useKeybinding('layout.palette', launch)
  useKeybinding('layout.quick', launch)
  useKeybinding('layout.theme', () =>
    s.configure('theme', s.config.theme === 'dark' ? 'light' : 'dark'),
  )
  if (!open) return null
  const items = rows
    .filter(
      (b) =>
        b.active &&
        b.id !== 'layout.palette' &&
        b.id !== 'layout.quick' &&
        (s.availableBindings?.includes(b.id) || context.includes(b.id)) &&
        matches(b, q),
    )
    .map((b) => ({
      ...b,
      keys: b.display,
      detail: b.owner,
    }))
  return (
    <QuickList
      title={l('Command palette')}
      placeholder={l('Search commands or plugins')}
      query={q}
      onQuery={set}
      items={items}
      status={items.length ? '' : l('No matches')}
      onClose={() => show(false)}
      onSelect={(id) => {
        show(false)
        requestAnimationFrame(() => s.invokeBinding?.(id))
      }}
    />
  )
}
export function ShortcutHints() {
  const rows = useRows(),
    s = useStudio()
  const [ids, set] = useState<string[]>([])
  const options = shortcutOptions(s.config.keybindings, s.state.keybindings)
  useCommand('@shortcutHints', (value) => set(value))
  useEffect(() => {
    if (!ids.length) return
    const timer = setTimeout(() => set([]), options.delay)
    return () => clearTimeout(timer)
  }, [ids, options.delay])
  if (!ids.length) return null
  return (
    <StatusOverlay>
      <div className="mb-2 flex justify-between">
        <ShortcutBadge keys={options.leader} />
        <ShortcutBadge keys="Esc" />
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,155px),1fr))] gap-2 text-xs">
        {rows.flatMap((r) =>
          [r.keys, r.secondary]
            .filter((k, i) => ids.includes((i ? '$' : '') + r.id) && k.startsWith('Leader '))
            .map((k) => (
              <span className="flex min-w-0 items-center gap-2" key={r.id + k}>
                <ShortcutBadge keys={k.slice(7)} />
                <span className="truncate">{r.label}</span>
              </span>
            )),
        )}
      </div>
    </StatusOverlay>
  )
}
export function KeySettings() {
  const s = useStudio(),
    l = useLabels()
  const [q, set] = useState(''),
    [record, listen] = useState(''),
    [error, fail] = useState('')
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!record) return
    // Keep the recording instructions visible when the last row expands.
    panel.current?.querySelector('[data-recording]')?.scrollIntoView({ block: 'nearest' })
    // The dialog listens on document capture, before React button handlers.
    const cancel = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.isComposing ||
        !panel.current?.contains(event.target as Node)
      )
        return
      event.preventDefault()
      event.stopPropagation()
      stop()
    }
    window.addEventListener('keydown', cancel, true)
    return () => window.removeEventListener('keydown', cancel, true)
  }, [record])
  const projectMap = s.state.keybindings
  const options = shortcutOptions(s.config.keybindings, projectMap)
  const [received, report] = useState('')
  const [waiting, wait] = useState('')
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => wait(''), options.delay)
    return () => clearTimeout(timer)
  }, [waiting, options.delay])
  function stop() {
    listen('')
    wait('')
    fail('')
  }
  function save(id: string, value?: string | number | boolean) {
    panel.current
      ?.querySelector<HTMLElement>(`button[data-binding="${CSS.escape(id)}"]`)
      ?.focus({ preventScroll: true })
    const { local, next } = editMapping(s.config.keybindings, projectMap, id, value)
    if (local) s.set('keybindings', next)
    else s.configure('keybindings', next)
    stop()
  }
  const configured = useRows()
  function editor(id: string, keys: string, b?: Row) {
    const test = id === '$test',
      leader = id === '$leader'
    const conflict = b ? shortcutConflicts(configured, id, options.leader).map(x=>x.label) : []
    const risk = /^Mod\+(?:[LPWQTRN]|Shift\+[PTW])$|^F(?:1|5|11|12)$/.test(keys)
    return (
      <div data-recording={record === id || undefined} className="min-w-0 scroll-my-2 space-y-1">
        <div className="flex justify-end">
          <Button
            className={
              test || leader
                ? 'h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere'
                : 'h-auto min-h-8 w-full justify-end px-0 py-1 text-right whitespace-normal aria-pressed:pr-2 [&_kbd]:max-w-full [&_kbd]:whitespace-normal'
            }
            variant={test || leader ? 'outline' : 'ghost'}
            data-binding={id}
            aria-label={test ? (record === id ? l('Stop test') : undefined) : leader ? l('Leader key') : id}
            aria-pressed={record === id}
            onClick={(e) => {
              e.currentTarget.focus()
              stop()
              if (test && record === id) return
              listen(id)
              report('')
            }}
            onBlur={stop}
            onKeyDown={(e) => {
              if (record !== id || e.key === 'Tab' || e.nativeEvent.isComposing) return
              e.preventDefault()
              e.stopPropagation()
              if (e.repeat || ['Meta', 'Shift', 'Control', 'Alt'].includes(e.key)) return
              const chord = shortcutChord(e.nativeEvent)
              if (test) {
                report(chord || e.key)
                return
              }
              if (
                waiting !== id &&
                e.key === 'Backspace' &&
                !e.altKey &&
                !e.ctrlKey &&
                !e.metaKey
              ) {
                if (e.shiftKey || leader) save(id)
                else save(id, '')
                return
              }
              if (!leader && chord === options.leader) {
                wait(id)
                return
              }
              const tail = shortcutNextKey(e.nativeEvent)
              const value = waiting === id && tail ? 'Leader ' + tail : chord
              if (!value || (value === 'Delete' && b?.when !== 'tree')) {
                wait('')
                fail(l('Invalid shortcut'))
                return
              }
              save(id, value)
            }}
          >
            {record === id ? (
              test && received ? (
                <ShortcutBadge keys={received} />
              ) : waiting === id ? (
                shortcutLabel(options.leader) + ' → …'
              ) : (
                l('Press shortcut')
              )
            ) : test ? (
              <><GlyphKeyboard aria-hidden />{l('Start test')}</>
            ) : leader && keys ? (
              shortcutLabel(keys)
            ) : keys ? (
              <ShortcutBadge keys={keys.replace('Leader ', options.leader + ' → ')} />
            ) : (
              l('Unbound')
            )}
          </Button>
        </div>
        {record === id && !test && waiting !== id && (
          <InlineMessage className="text-balance text-muted-foreground" as="small" kind="status">
            {leader
              ? l('Backspace to reset · Esc to cancel')
              : l('Backspace to clear · Shift+Backspace to reset · Esc to cancel')}
          </InlineMessage>
        )}
        {record === id && error && <InlineMessage as="small" kind="alert">{error}</InlineMessage>}
        {!!conflict.length && (
          <span className="block text-xs font-medium text-foreground">
            <TriangleAlert aria-hidden="true" className="mr-1 inline size-3 align-text-bottom" />
            {l('Shortcut conflict')}
            <span className="block font-normal">{[...new Set(conflict)].join(', ')}</span>
          </span>
        )}
        {risk && <small className="text-muted-foreground">{l('May be reserved by host')}</small>}
      </div>
    )
  }
  const visible = configured.filter((b) => matches(b, q, true))
  return (
    <div ref={panel} className="space-y-3">
      <Input
        value={q}
        aria-label={l('Search commands, plugins or shortcuts')}
        placeholder={l('Search shortcuts')}
        onChange={(e) => set(e.target.value)}
      />
      <PreferenceGroup>
        {(['primary', 'secondary'] as const).map((k) => (
          <PreferenceSwitch
            key={k}
            label={k === 'primary' ? l('Primary shortcut') : l('Secondary shortcut')}
            value={options[k]}
            onChange={(v) => save('$' + k, v)}
          />
        ))}
        <PreferenceRow
          label={l('Leader key')}
          description={l('Press this combination before the next key in a sequence.')}
        >
          {editor('$leader', options.leader)}
        </PreferenceRow>
        <PreferenceRow label={l('Sequence timeout')}>
          <SegmentedControl
            label={l('Sequence timeout')}
            value={String(options.delay)}
            onChange={(v) => save('$delay', Number(v))}
            options={[1000, 2000, 3000, 5000].map((v) => ({
              value: String(v),
              label: l('{n}s').replace('{n}', String(v / 1000)),
            }))}
          />
        </PreferenceRow>
        <PreferenceRow
          label={l('Shortcut test')}
          description={
            <InlineMessage as="span" kind="status" aria-atomic="true">
              {record !== '$test' ? l('Check which keys are detected without changing your shortcuts.')
                : received ? l('Detected {keys}. Keep testing or press Esc to exit.').replace('{keys}', shortcutLabel(received))
                : l('Press a shortcut. Press Esc to exit.')}
            </InlineMessage>
          }
        >
          {editor('$test', '')}
        </PreferenceRow>
      </PreferenceGroup>
      {!visible.length && <EmptyState compact>{l('No matches')}</EmptyState>}
      {s.plugins.map((p) => {
        const list = visible.filter((b) => b.owner === p.id)
        return list.length ? (
          <PreferenceGroup key={p.id} title={p.title}>
            {list.map((b) => (
              <div className="setting flex-wrap" key={b.id}>
                <div className="min-w-0 flex-[1_1_180px] wrap-anywhere">
                  <span>{b.label}</span>
                  {!b.active && <small className="text-muted-foreground">{l('Inactive')}</small>}
                </div>
                <div className="ml-auto grid min-w-0 flex-[0_1_340px] grid-cols-[repeat(auto-fit,minmax(min(100%,108px),1fr))] gap-x-3 gap-y-2 text-right wrap-anywhere">
                  {[b.primary, b.secondaryValue].map((keys, i) => {
                    const id = (i ? '$' : '') + b.id
                    return (
                      <div key={id}>
                        <small className="text-xs text-muted-foreground">
                          {i ? l('Secondary shortcut') : l('Primary shortcut')}
                        </small>
                        {editor(id, keys, b)}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </PreferenceGroup>
        ) : null
      })}
    </div>
  )
}
