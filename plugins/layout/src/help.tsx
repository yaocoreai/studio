import { useState, type ReactNode } from 'react'
import {
  copyText,
  currentText,
  useExtensionCatalog,
  useStudio,
  useData,
  useTranslation,
  type PluginDescriptor,
} from '@studio/sdk/react'
import { GlyphCompass as Compass, GlyphLayers as Layers, GlyphBlocks as Blocks, GlyphBookOpen as BookOpen, GlyphSearch as Search, GlyphChevronDown as ChevronDown, GlyphCopy as Copy, GlyphTerminal as Terminal, GlyphCode2 as Code2 } from '@studio/ui'
import {
  InlineMessage,
  Accordion,
  Button,
  PreferenceGroup,
  Disclosure,
  Input,
  Tabs,
  useLabels,
  EmptyState,
} from '@studio/ui'
import { handbook } from './handbook'

type Entry = {
  name: string
  description: string
  typeOnly: boolean
  example?: string
  signature: string
  fields?: string[]
}
type Topic = { example?: string; title: string; body: string; code: string; owner?: string }
function Snippet({ text }: { text: string }) {
  const l = useLabels()
  const studio = useStudio()
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border bg-muted/40">
      <div className="flex items-center justify-between border-b px-3 py-1 text-xs text-muted-foreground">
        {text.trimStart().startsWith('studio ') ? (
          <span className="flex items-center gap-2">
            <Terminal size={14} />
            CLI
          </span>
        ) : (
          <Code2 size={15} />
        )}
        <Button
          size="sm"
          variant="ghost"
          className="h-7 text-xs"
          onClick={() =>
            copyText(text).then(
              () => studio.notice(l('Copied'), 'success'),
              () => studio.notice(l('Copy manually'), 'warning'),
            )
          }
        >
          <Copy size={13} />
          {l('Copy')}
        </Button>
      </div>
      <pre className="whitespace-pre-wrap wrap-anywhere p-3 text-xs leading-6 select-text">
        {text}
      </pre>
    </div>
  )
}
function groups(p: PluginDescriptor, l: ReturnType<typeof useLabels>) {
  return [
    [l('Offered slots'), p.exposedSlots],
    [l('Contributions'), p.contributions],
    [l('Public services'), p.services],
    [l('Manifest commands'), p.commands],
    [l('Public settings'), p.settings],
    [l('Dependencies'), [...p.dependencies, ...p.consumes.map(dep => typeof dep === 'string' ? dep : dep.contract + '@' + dep.version), ...p.consumesSettings]],
    [l('Host operations'), p.hostServices],
    [l('Permissions'), p.permissions],
    [l('Public actions'), p.actions],
    [l('Public events'), p.events],
    [l('Public contexts'), p.contexts],
    [l('Keyboard shortcuts'), p.keybindings || []],
  ] as const
}
function topics(p: PluginDescriptor, l: ReturnType<typeof useLabels>) {
  return groups(p, l).map(([title, rows], index) => ({
    title,
    rows: rows.map((row) => {
      const r = typeof row === 'string' ? { id: row } : row
      const id = 'key' in r ? r.key : r.id
      const name =
        index === 1 && 'slot' in r
          ? r.slot + ' · ' + id
          : (index >= 2 && index <= 4) || (index >= 8 && index <= 10)
            ? p.id + '.' + id
            : id
      const label =
        'title' in r
          ? l(r.title || '', ('titleEn' in r && r.titleEn) || currentText(r.title || ''))
          : ''
      const info =
        'description' in r
          ? l(r.description || '', r.descriptionEn || currentText(r.description || ''))
          : ''
      let example = ''
      let payload = 'payload'
      if ('example' in r && r.example) {
        try {
          payload = JSON.stringify(JSON.parse(r.example))
        } catch {
          /* Older examples may be prose. */
        }
      }
      if (index === 2)
        example =
          'const services = useExtensionServices()\nservices.call(' +
          JSON.stringify(name) +
          ', ' +
          payload +
          ')'
      if (index === 8)
        example =
          'const actions = useExtensionActions()\nactions.run(' +
          JSON.stringify(name) +
          ', ' +
          payload +
          ')'
      if (index === 9)
        example =
          'useExtensionEvent(' + JSON.stringify(name) + ', refresh, onError, ' + payload + ')'
      if (index === 10) example = 'const value = useExtensionContext(' + JSON.stringify(name) + ')'
      if (index === 11) example = 'useKeybinding(' + JSON.stringify(name) + ', handler)'
      if (index === 2 || (index >= 8 && index <= 10))
        example +=
          '\n\n' +
          JSON.stringify(
            {
              consumes: [name, ...('exampleConsumes' in r ? (r.exampleConsumes ?? []) : [])],
              permissions: ('permissions' in r && r.permissions) || [],
            },
            null,
            2,
          )
      if (index === 4)
        example =
          'const prefs = usePluginSettings(' +
          JSON.stringify(p.id) +
          ')\nprefs.get(' +
          JSON.stringify(id) +
          ')' +
          ('access' in r && r.access === 'readwrite'
            ? '\nprefs.set(' + JSON.stringify(id) + ', value)'
            : '')
      return {
        title: name,
        body: [label, info, 'keys' in r || 'primary' in r ? [r.primary ?? r.keys, r.secondary, r.scope].filter(Boolean).join(' · ') : '']
          .filter(Boolean)
          .join(' · '),
        code: [JSON.stringify(r, null, 2), example].filter(Boolean).join('\n\n'),
        owner: p.id,
      }
    }),
  }))
}

export function DeveloperInterfaces({ id, open, children }: { children?: ReactNode; id: string; open: (id: string) => void }) {
  const p = useExtensionCatalog().plugin(id),
    l = useLabels()
  if (!p) return null
  return (
    <div className="min-w-0 wrap-anywhere" data-developer={id}>
      <PreferenceGroup title={l('Developer')} card={false}>
        <Disclosure title={l('Developer interfaces')}>
          <div className="mb-2 text-sm">
            {p.id} · API {p.apiVersion} ·{' '}
            {p.active
              ? l('Active')
              : l('Inactive · declarations only')}
          </div>
          <div className="grid min-w-0 gap-2">
            {topics(p, l).map((group) => (
              <Disclosure key={group.title} lazy title={group.title + ' · ' + group.rows.length}>
                {!group.rows.length ? (
                  <EmptyState compact>{l('None declared')}</EmptyState>
                ) : (
                  <div className="grid min-w-0 gap-2">
                    {group.rows.map((row, i) => (
                      <Disclosure key={i} lazy title={<span className="font-mono text-xs break-all">{row.title}</span>}>
                        <div className="mb-2">{row.body}</div>
                        <Snippet text={row.code} />
                      </Disclosure>
                    ))}
                  </div>
                )}
              </Disclosure>
            ))}
          </div>
          <Button variant="outline" className="mt-3" onClick={() => open(id)}>
            {l('Open reference')}
          </Button>
        </Disclosure>
        {children}
      </PreferenceGroup>
    </div>
  )
}

export function Help({ initial, select }: { initial: string; select: (key: string) => void }) {
  const l = useLabels(),
    s = useStudio(),
    catalog = useExtensionCatalog(),
    t = useTranslation()
  const [tab, setTab] = useState(initial ? '1' : '0'),
    [q, search] = useState(initial),
    [page, setPage] = useState(0)
  const { data, error } = useData<Record<'sdk' | 'ui', Entry[]>>(
    (signal) => s.api('reference', {}, signal),
    [s.build],
  )
  const names = [
    l('Guide'),
    l('Framework'),
    l('Plugins'),
    l('AI guide'),
  ]
  const chapters: Topic[][] = handbook(l).map((items) =>
    items.map(([title, body, code]) => ({ title, body, code })),
  )
  for (const p of catalog.plugins()) {
    for (const group of topics(p, l))
      for (const row of group.rows)
        chapters[1].push({
          ...row,
          title: group.title + ' / ' + row.title,
          body: p.id + ' · ' + (p.active ? t("Active") : t("Disabled")) + ' · ' + row.body,
        })
  }
  for (const key of ['sdk', 'ui'] as const)
    for (const entry of data?.[key] || []) {
      chapters[1].push({
        title: key.toUpperCase() + ' / ' + entry.name,
        body: l(entry.description),
        example: entry.example,
        code:
          'import { ' +
          (entry.typeOnly ? 'type ' : '') +
          entry.name +
          ' } from "@studio/' +
          key +
          '"\n\n' +
          entry.signature +
          (entry.fields?.length ? '\n\n' + entry.fields.join('\n') : ''),
      })
    }
  const query = q.trim().toLowerCase()
  const items = query
    ? chapters
        .flat()
        .filter((r) =>
          [r.title, r.body, r.code, r.example || ''].some((v) => v.toLowerCase().includes(query)),
        )
        .sort(
          (a, b) =>
            Number(b.owner === query) - Number(a.owner === query) ||
            Number(b.title.toLowerCase().includes(query)) -
              Number(a.title.toLowerCase().includes(query)),
        )
    : chapters[+tab]
  const icons = [Compass, Layers, Blocks, BookOpen]
  const pageSize = 20
  const last = Math.max(0, Math.ceil(items.length / pageSize) - 1)
  const current = Math.min(page, last)
  const start = current * pageSize
  const placeholder = l('Search all topics, UI and APIs')
  return (
    <div className="@container min-w-0" data-help="">
      <div className="relative mb-4 w-full">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          size={15}
        />
        <Input
          type="search"
          className="pl-9"
          aria-label={placeholder}
          placeholder={placeholder}
          value={q}
          onChange={(e) => {
            search(e.target.value)
            setPage(0)
          }}
        />
      </div>
      <Tabs.Root
        value={tab}
        onValueChange={(value) => {
          setTab(value)
          search('')
          setPage(0)
        }}
      >
        <Tabs.List className="w-full" aria-label={l('Help')}>
          {names.map((name, i) => {
            const Icon = icons[i]
            return (
              <Tabs.Trigger
                className="min-w-0 flex-1 px-1 text-xs @md:text-sm"
                key={i}
                value={String(i)}
              >
                <Icon aria-hidden className="hidden @md:block size-4" />
                {name}
              </Tabs.Trigger>
            )
          })}
        </Tabs.List>
        {error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>}
        {names.map((name, i) => (
          <Tabs.Content key={name} value={String(i)} className="mt-3 min-w-0">
            {last > 0 && (
              <div className="flex items-center justify-between mb-2 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  {start + 1}–{Math.min(start + pageSize, items.length)} / {items.length}
                </span>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!current}
                    onClick={() => setPage(current - 1)}
                  >
                    {l('Previous')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={current === last}
                    onClick={() => setPage(current + 1)}
                  >
                    {l('Next')}
                  </Button>
                </div>
              </div>
            )}
            {!items.length ? (
              <EmptyState>{l('No matches')}</EmptyState>
            ) : (
              <Accordion.Root
                key={query + '-' + current}
                type="single"
                collapsible
                defaultValue="0"
                className="space-y-2"
              >
                {items.slice(start, start + pageSize).map((item, j) => (
                  <Accordion.Item
                    key={j}
                    value={String(j)}
                    className="rounded-lg border bg-background data-[state=open]:shadow-sm"
                  >
                    <Accordion.Header asChild>
                      <h4>
                        <Accordion.Trigger className="group flex w-full items-center gap-3 rounded-lg p-3 @md:px-4 text-left text-sm font-medium hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:outline-none">
                          <span
                            aria-hidden
                            className="rounded-md bg-muted px-2 py-1 font-mono text-xs text-muted-foreground group-data-[state=open]:bg-primary group-data-[state=open]:text-primary-foreground"
                          >
                            {String(start + j + 1).padStart(2, '0')}
                          </span>
                          <span className="min-w-0 flex-1 wrap-anywhere">{item.title}</span>
                          <ChevronDown
                            aria-hidden
                            className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
                          />
                        </Accordion.Trigger>
                      </h4>
                    </Accordion.Header>
                    <Accordion.Content className="min-w-0 space-y-3 px-3 pb-4 @md:px-4 wrap-anywhere">
                      {item.body && (
                        <p className="text-sm leading-6 text-foreground/80 select-text">
                          {item.body}
                        </p>
                      )}
                      {item.example && <Snippet text={item.example} />}
                      {item.code && <Snippet text={item.code} />}
                      {item.owner && (
                        <Button variant="outline" onClick={() => select('plugin:' + item.owner)}>
                          {item.owner} · {l('Plugin settings')}
                        </Button>
                      )}
                      {item.title.startsWith('UI /') && (
                        <Button variant="outline" onClick={() => select('appearance')}>
                          {l('Appearance')}
                        </Button>
                      )}
                    </Accordion.Content>
                  </Accordion.Item>
                ))}
              </Accordion.Root>
            )}
          </Tabs.Content>
        ))}
      </Tabs.Root>
    </div>
  )
}
