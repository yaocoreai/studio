import { BrandIcon } from './brand'
import { KeySettings, Palette } from './keys'
import { TypeMappings } from './type-mappings'
import { usePublicAction } from '@studio/sdk'
import { Help, DeveloperInterfaces } from './help'
import { ConfirmDialog, PreferenceGroup, SelectField, useLabels } from '@studio/ui'
import { Fragment, useEffect, useRef, useState } from 'react'
import { Info, Globe, Github, ExternalLink, FileSliders, FolderCog, Settings2, Settings, Sun, Blocks, BookOpen, Keyboard, Trash2 } from 'lucide-react'
import {
  useData,
  defaultLanguages,
  useStudio,
  useTranslation,
  Slot,
  definePlugin,
  useKeybinding,
  useCommand,
  type Meta,
} from '@studio/sdk'
import { Button, IconButton, Modal, Switch, Input, EmptyState, Badge } from '@studio/ui'
function SkillInstructions({ id, language }: { id: string; language: string }) {
  const s = useStudio()
  const t = useTranslation()
  const label = useLabels()
  const skill = s.skills.find((row) => row.id === id)
  const { data, error } = useData<string>(
    (signal) => s.api('skillText', { id, language }, signal),
    [id, language, s.revision, s.skillStamp, skill?.distribution],
  )
  if (error === 'Skill unavailable' && skill && !skill.distribution)
    return (
      <p role="alert">
        {label(
          'Save your edits, restart the Studio server and refresh this page.',
        )}
      </p>
    )
  if (error) return <p role="alert">{t(error)}</p>
  return (
    <pre className="whitespace-pre-wrap wrap-anywhere text-sm mt-3 select-text">
      {data ?? t("Loading…")}
    </pre>
  )
}

const excludedFolders = '.git, node_modules, .studio-trash'
const excludedFiles = '.DS_Store, Thumbs.db'
const defaultRules = {
  directories: '', files: '', deletionDirectories: '.git', deletionFiles: '', hiddenDirectories: '', hiddenFiles: '',
  searchDirectories: excludedFolders, searchFiles: excludedFiles,
  indexDirectories: excludedFolders, indexFiles: excludedFiles,
}
const ruleGroups = [
  ['Read-only protection', [
    ['directories', 'Read-only folders', '.git, vendor'],
    ['files', 'Read-only files', 'LICENSE'],
  ]],
  ['Deletion protection', [
    ['deletionDirectories', 'Folders protected from deletion', 'backups, originals'],
    ['deletionFiles', 'Files protected from deletion', 'LICENSE, .env'],
  ]],
  ['Hidden items', [
    ['hiddenDirectories', 'Hidden folders', 'node_modules, dist'],
    ['hiddenFiles', 'Hidden files', '.DS_Store'],
  ]],
  ['Search exclusions', [
    ['searchDirectories', 'Folders excluded from search', 'dist, build'],
    ['searchFiles', 'Files excluded from search', 'debug.log'],
  ]],
  ['Automatic indexing exclusions', [
    ['indexDirectories', 'Folders excluded from automatic indexing', 'dist, build'],
    ['indexFiles', 'Files excluded from automatic indexing', 'debug.log'],
  ]],
] as const
type Rules = typeof defaultRules
function FileRules({ focusField, draft, setDraft }: { focusField: string; draft: Rules | null; setDraft: (rules: Rules | null) => void }) {
  const s = useStudio()
  const t = useTranslation()
  const target = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!focusField) return
    const frame = requestAnimationFrame(() => {
      target.current?.scrollIntoView({ block: 'center' })
      target.current?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [focusField])
  const rules: Rules = draft ?? { ...defaultRules, ...s.config.fileRules }
  const invalid = Object.values(rules).some(value => /[\\/]/.test(value))
  return (
    <fieldset disabled={s.readonly} className="my-5 grid min-w-0 gap-3 text-sm">
      <legend className="sr-only">File and folder rules</legend>
      <small>{t("Separate names with commas. Matches ignore case at every level in this environment. Hiding only affects the workspace view.")}</small>
      <div className="min-w-0">
        {ruleGroups.map(([group, fields]) => (
          <PreferenceGroup key={group} title={group}>
            {fields.map(([key, title, example]) => (
              <label key={key} className="setting flex-wrap">
                <span className="min-w-0 flex-1 basis-40">{t(title)}</span>
                <Input ref={key === focusField ? target : undefined} className="min-w-0 flex-1 basis-60" value={rules[key]}
                  placeholder={example} maxLength={2048}
                  onChange={e => setDraft({ ...rules, [key]: e.target.value })} />
              </label>
            ))}
          </PreferenceGroup>
        ))}
      </div>
      <small>{t("Deletion protection allows editing but blocks deletion, renaming and moving, including inside protected folders.")}</small>
      {invalid && <small role="alert">{t("Invalid filename")}</small>}
      {![rules.directories, rules.deletionDirectories].join(",").split(/[,，]/).some((name: string) => name.trim().toLowerCase() === '.git') &&
        <small role="alert">{t("Deleting .git can erase local Git history. Add .git to folders protected from deletion to prevent this.")}</small>}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={!draft || invalid || s.readonly} onClick={() => {
          s.configure('fileRules', rules)
          setDraft(null)
        }}>Save</Button>
        <Button variant="outline" onClick={() => setDraft(defaultRules)}>Restore defaults</Button>
      </div>
    </fieldset>
  )
}

function SettingControl({ field }: { field: any }) {
  const s = useStudio()
  const t = useTranslation()
  const value = s.config[field.id] ?? field.default
  const set = (next: any) => s.configure(field.id, next)
  if (field.options)
    return (
      <SelectField
        label={t(field.title)}
        value={String(value)}
        items={field.options.map((option: any) =>
          typeof option === 'object'
            ? { value: String(option.value), label: t(option.title) }
            : String(option),
        )}
        onValueChange={(v) => {
          const selected = field.options.find(
            (option: any) => String(typeof option === 'object' ? option.value : option) === v,
          )
          if (selected !== undefined) set(typeof selected === 'object' ? selected.value : selected)
        }}
      />
    )
  if (field.type === 'number')
    return (
      <Input
        aria-label={t(field.title)}
        type="number"
        min={field.min}
        max={field.max}
        value={value}
        onChange={(e) => set(e.target.valueAsNumber)}
      />
    )
  if (field.type === 'string')
    return (
      <Input
        aria-label={t(field.title)}
        value={value || ''}
        onChange={(e) => set(e.target.value)}
      />
    )
  return <Switch label={t(field.title)} value={!!value} onChange={set} />
}
function Entry() {
  const { run } = useStudio()
  return (
    <IconButton label={"Settings"} onClick={() => run('settings.open')}>
      <Settings size={19} />
    </IconButton>
  )
}
type Extension = {
  type: 'plugin' | 'skill'
  meta: Meta
  key: string
}

function extensionRows(type: Extension['type'], items: Meta[]): Extension[] {
  return items
    .filter((m) => m.installed !== false)
    .map((meta) => ({ type, meta, key: type + ':' + meta.id }))
}

function ConnectSkills() {
  const s = useStudio()
  const t = useTranslation()
  const [open, show] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function connect() {
    if (busy) return
    setBusy(true)
    try {
      await s.reload(await s.api('connectSkills', { confirmed: true }))
      show(false)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setError('')
          show(true)
        }}
      >
        Enable project skills
      </Button>
      {open && (
        <ConfirmDialog
          title={t("Enable project skills?")}
          confirm={t("Connect project")}
          busy={busy}
          error={error}
          onCancel={() => show(false)}
          onConfirm={connect}
        >
          <span className="block break-all">{s.root}/AGENTS.md</span>
          {t(
            "Studio will create the file or append a skill index. Skill changes update names, descriptions and commands inside the markers. Text outside stays intact.",
          )}
        </ConfirmDialog>
      )}
    </>
  )
}

function ExtensionControl({ entry }: { entry: Extension }) {
  const label = useLabels()
  const t = useTranslation()
  const s = useStudio(),
    { type, meta } = entry
  const [busy, setBusy] = useState(false)
  if (type === 'plugin' && meta.official && meta.active) return <Badge>Active</Badge>
  if (s.readonly) return <Badge>{meta.active ? "Active" : "Disabled"}</Badge>
  if (type === 'skill' && meta.projectDisconnected) return <ConnectSkills />
  if (type === 'skill' && meta.selected && !meta.active)
    return (
      <Button disabled={busy} variant="outline" onClick={() => toggle(false)}>
        {label('Deselect')}
      </Button>
    )
  if (
    type === 'skill' &&
    meta.reason &&
    !['active', 'unselected', 'shadowed'].includes(meta.reason)
  )
    return <Badge>{t("Disabled")}</Badge>
  if (type === 'plugin' && meta.toolkits?.length) return <Badge>Managed by toolkit</Badge>
  async function toggle(enabled: boolean) {
    if (busy) return
    if (
      type === 'plugin' &&
      !enabled &&
      Object.keys(s.state).some((k) => k.startsWith('dirty:') && s.state[k])
    ) {
      s.notice("Save changes first")
      return
    }
    setBusy(true)
    try {
      const data = await s.api('toggle', {
        id: meta.id,
        type,
        enabled,
        selectionVersion: meta.selectionVersion,
        global: meta.global,
      })
      await s.reload(data)
    } catch (error) {
      s.notice(String(error))
    } finally {
      setBusy(false)
    }
  }
  if (meta.pending)
    return (
      <div className="space-y-2">
        <strong>
          {meta.packageName || meta.id} @ {meta.version}
        </strong>
        <small>Permissions {meta.permissions?.join('、') || "None"}</small>
        <Button disabled={busy} variant="outline" onClick={() => toggle(true)}>
          Trust and enable
        </Button>
      </div>
    )
  return <Switch label={t(meta.title || meta.id)} value={meta.active} onChange={toggle} />
}

function ExtensionList({
  entries,
  choose,
}: {
  entries: Extension[]
  choose: (id: string) => void
}) {
  const t = useTranslation()
  return entries.length ? (
    entries.map((entry) => {
      const m = entry.meta
      const content = (
        <>
          <b>{t(m.title || m.id)}</b>
          <small>
            {m.id} · {m.version}
          </small>
        </>
      )
      return (
        <div className="setting gap-3" key={entry.key}>
          {m.active || entry.type === 'skill' ? (
            <Button className="extension-link" onClick={() => choose(entry.key)}>
              {content}
            </Button>
          ) : (
            <div className="px-2">{content}</div>
          )}
          <ExtensionControl entry={entry} />
        </div>
      )
    })
  ) : (
    <EmptyState>No extensions installed</EmptyState>
  )
}

function ExtensionInfo({
  entry,
  entries,
  choose,
}: {
  entry: Extension
  entries: Extension[]
  choose: (id: string) => void
}) {
  const t = useTranslation()
  const label = useLabels()
  const { meta, type } = entry
  const s = useStudio()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [path, preview] = useState('')
  async function uninstall(confirmed: boolean) {
    if (
      type === 'plugin' &&
      Object.keys(s.state).some((k) => k.startsWith('dirty:') && s.state[k])
    ) {
      setError("Save changes first")
      return
    }
    setBusy(true)
    setError('')
    try {
      const request = {
        type,
        id: meta.id,
        global: meta.global,
        action: 'uninstall',
      }
      if (!confirmed) {
        const plan = await s.api('extension', { ...request, dry: true })
        preview(plan.path)
        return
      }
      await s.reload(await s.api('extension', { ...request, confirmed: true }))
      choose('appearance')
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  const language = s.config.language || 'en'
  const related = entries.filter(
    (other) =>
      other.type !== type && other.meta.toolkits?.some((id) => meta.toolkits?.includes(id)),
  )
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3>{t(meta.title || meta.id)}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{type === 'plugin' ? t("Plugin") : label('Skill')}</Badge>
            {meta.distribution && (
              <Badge>
                {meta.distribution === 'official'
                  ? label('Official')
                  : meta.distribution === 'local'
                    ? label('Self-maintained')
                    : label('Community')}
              </Badge>
            )}
            {meta.installationScope && (
              <Badge>
                {meta.installationScope === 'global'
                  ? label('Global')
                  : meta.installationScope === 'local'
                    ? label('Project')
                    : label('Custom')}
              </Badge>
            )}
            <small className="wrap-anywhere">
              {meta.id} · {meta.version}
            </small>
          </div>
        </div>
        {!s.readonly && !meta.toolkits?.length && !(type === 'plugin' && meta.official) && (
          <IconButton
            label={t("Uninstall")}
            className="text-muted-foreground hover:text-destructive"
            disabled={busy || !!path}
            onClick={() => uninstall(false)}
          >
            <Trash2 />
          </IconButton>
        )}
      </div>
      {path ? (
        <ConfirmDialog
          title={t("Confirm uninstall") + ' ' + t(meta.title || meta.id) + '?'}
          confirm={t("Confirm uninstall")}
          destructive
          busy={busy}
          error={error}
          onCancel={() => {
            preview('')
            setError('')
          }}
          onConfirm={() => uninstall(true)}
        >
          <code className="block mb-2">{path}</code>
          {t("Settings and data will be kept")}
        </ConfirmDialog>
      ) : (
        error && <p role="alert">{error}</p>
      )}
      {s.changed.includes(meta.id) && <p role="alert">Local files changed. Verify the extension.</p>}
      {!!meta.requires?.length && <p>Dependencies {meta.requires.join('、')}</p>}
      {meta.tools?.map((tool) => (
        <p key={tool.name}>
          CLI tool · {tool.name} · {tool.available ? "Available" : "Not found. Install and restart Studio."}
        </p>
      ))}
      {!!meta.permissions?.length && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{t("Permissions")}</span>
          {meta.permissions.map((permission) => (
            <Badge key={permission}>{permission}</Badge>
          ))}
        </p>
      )}
      {meta.shadowedGlobalVersion && (
        <p className="text-sm text-muted-foreground">
          {label('Project version overrides global version')}{' '}
          {meta.shadowedGlobalVersion}
        </p>
      )}
      <p>{t(meta.description || "No description provided")}</p>
      {!(type === 'plugin' && meta.official && meta.active) && (
        <div className="setting">
          <span>
            {type === 'skill'
              ? label('Enable in this project')
              : t("Enable extension")}
          </span>
          <ExtensionControl entry={entry} />
        </div>
      )}
      {type === 'skill' && <SkillStatus meta={meta} />}
      {type === 'skill' && (
        <SkillInstructions key={meta.id + ':' + language} id={meta.id} language={language} />
      )}
      {!!related.length && (
        <>
          <h4 className="extension-heading">{type === 'plugin' ? "Related skills" : "Related plugins"}</h4>
          <ExtensionList entries={related} choose={choose} />
        </>
      )}
    </>
  )
}

function SkillStatus({ meta }: { meta: Meta }) {
  const l = useLabels()
  const reasons: Record<string, string> = {
    invalid: l('Repair .studio/skills.json'),
    disconnected: l('Project not connected'),
    disabled: l(
      'Disabled in its environment. Review the source before enabling via CLI.',
    ),
    changed: l('Integrity check failed'),
    pending: l('Pending approval'),
    shadowed: l('Source shadowed. Select again.'),
    unselected: l('Not selected'),
    active: l('Active'),
  }
  return <small>{reasons[meta.reason || '']}</small>
}

const versionHighlights: Record<string, string[]> = {
  '1.0.0-dev.2': [
    'Studio now starts and finds running instances even when your home directory path includes a symbolic link.',
  ],
  '1.0.0-dev.1': [
    'Type mappings and file rules now have separate pages in Settings.',
    'Browse and edit .git in the workspace. Deletion protection is on by default.',
    'Choose which files and folders to hide, protect, or exclude from search and automatic indexing independently.',
  ],
}

const aboutLinks = [
  { title: 'Product website', url: 'https://www.yaocoreai.com/product/studio', label: 'www.yaocoreai.com/product/studio', icon: Globe },
  { title: 'GitHub', url: 'https://github.com/yaocoreai/studio', label: 'yaocoreai/studio', icon: Github },
]

function About() {
  const { version } = useStudio()
  const highlights = versionHighlights[version]
  const t = useTranslation()
  return (
    <div className="min-w-0">
      <div className="mb-6 flex items-center gap-3">
        <BrandIcon />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <strong>Studio</strong>
            {version.includes('-dev') && <Badge>{t('Development build')}</Badge>}
          </div>
          <div className="mt-1 text-sm text-muted-foreground select-text">
            {t('Current version')} <span className="font-mono">{version}</span>
          </div>
        </div>
      </div>
      {aboutLinks.map(({ title, url, label, icon: Icon }) => (
        <PreferenceGroup key={url} title={title}>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="setting flex items-center gap-3 text-foreground hover:underline"
          >
            <Icon size={18} className="shrink-0" />
            <span className="min-w-0 flex-1 wrap-anywhere select-text">{label}</span>
            <ExternalLink size={15} className="shrink-0 text-muted-foreground" />
          </a>
        </PreferenceGroup>
      ))}
      <PreferenceGroup title="Version highlights">
        {highlights ? (
          <ul className="list-disc space-y-2 py-3 pl-5 text-sm leading-6 marker:text-muted-foreground">
            {highlights.map(text => <li key={text}>{t(text)}</li>)}
          </ul>
        ) : (
          <a href="https://github.com/yaocoreai/studio/releases" target="_blank"
            rel="noopener noreferrer" className="setting flex items-center gap-2 hover:underline">
            {t('View releases on GitHub')} <ExternalLink size={15} />
          </a>
        )}
      </PreferenceGroup>
      <PreferenceGroup title="Acknowledgments">
        <div className="py-4 text-sm leading-6 select-text">
          {t('Thank you for contributing to Studio.')}
        </div>
      </PreferenceGroup>
    </div>
  )
}

function SettingsWindow() {
  const label = useLabels()
  const t = useTranslation()
  const s = useStudio(),
    [open, set] = useState(false),
    [tab, choose] = useState('appearance'),
    [filter, query] = useState('')
  const [helpQuery, setHelpQuery] = useState('')
  const before = useRef<HTMLElement | null>(null)
  const [focusField, setFocusField] = useState('')
  const [ruleDraft, setRuleDraft] = useState<Rules | null>(null)
  const [initialType, setInitialType] = useState('')
  const [initialKind, setInitialKind] = useState('all')
  usePublicAction('layout.open-settings', ({ pluginId, type, resourceKind }) => {
    setInitialKind(['file', 'directory', 'project'].includes(resourceKind) ? resourceKind : 'all')
    setInitialType((type || '').slice(0, 128))
    if (pluginId && !s.plugins.some((p) => p.id === pluginId)) return false
    query('')
    choose(pluginId ? 'plugin:' + pluginId : type || resourceKind ? 'type-mappings' : 'general')
    set(true)
  })
  usePublicAction('layout.open-help', ({ query: text }) => {
    query('')
    setHelpQuery((text || '').slice(0, 200))
    choose('help')
    set(true)
  })
  usePublicAction('layout.navigate', ({ id }) => {
    if (!s.registry.get('layout.content').some((r) => r.id === id)) return false
    s.navigate(id)
  })
  usePublicAction('layout.notify', ({ message }, caller) =>
    s.notice(caller + ' · ' + message.slice(0, 400)),
  )
  useCommand('settings.open', (payload) => {
    setFocusField(payload?.category === 'file-rules' && typeof payload.field === 'string' ? payload.field : '')
    setInitialKind(
      ['file', 'project', 'directory'].includes(payload?.resourceKind)
        ? payload.resourceKind
        : 'all',
    )
    setInitialType(typeof payload?.type === 'string' ? payload.type : '')
    if (payload?.type || payload?.resourceKind) select('type-mappings')
    else if (['general', 'type-mappings', 'file-rules'].includes(payload?.category))
      select(payload.category)
    before.current = document.activeElement as HTMLElement
    set(true)
  })
  useKeybinding('layout.settings', () => s.run('settings.open'))
  function close(v: boolean) {
    set(v)
    if (!v) {
      setFocusField('')
      setTimeout(() => before.current?.focus(), 0)
    }
  }
  const entries = [...extensionRows('skill', s.skills), ...extensionRows('plugin', s.plugins)]
  const fields = s.registry.get('settings.fields')
  const categories = [
    ...s.registry
      .get('settings.categories')
      .filter((c) => ['appearance', 'general', 'type-mappings', 'file-rules', 'keys'].includes(c.id))
      .map((c) => ({
        id: c.id,
        title: t(c.title as string),
        category: c.id,
        icon: c.icon,
        group: "General",
      })),
    {
      id: 'help',
      category: 'help',
      group: "General",
      title: label('Help'),
      icon: <BookOpen size={16} />,
    },
    {
      id: 'about',
      category: 'about',
      group: "General",
      title: t('About us'),
      icon: <Info size={16} />,
    },
    ...entries.map((e) => ({
      id: e.key,
      title: t(e.meta.title || e.meta.id),
      category: e.type === 'skill' ? e.key : e.meta.id,
      icon: e.type === 'plugin' ? <Blocks size={16} /> : <BookOpen size={16} />,
      group: e.type === 'plugin' ? "Plugin" : "Skills",
    })),
  ]
  const menuTitle = (item: { id: string; title: string }) =>
    item.id === 'file-rules' ? t('File rules') : item.title
  const matches = (text: string) => text.toLowerCase().includes(filter.trim().toLowerCase())
  const visible = categories.filter(
    (c) =>
      matches(c.title) || matches(menuTitle(c)) ||
      matches(c.id) ||
      (c.id === 'about' && (
        aboutLinks.some(link => matches(t(link.title)) || matches(link.url)) ||
        [t('Thank you for contributing to Studio.'), t('Acknowledgments'), t('Current version'),
          t('Version highlights'), s.version].some(matches)
      )) ||
      (c.id === 'file-rules' && ruleGroups.some(([group, rows]) =>
        matches(t(group)) || rows.some(([, title]) => matches(t(title))),
      )) ||
      entries.some((entry) => entry.key === c.id && matches(t(entry.meta.description || ''))) ||
      fields.some((r) => r.category === c.category && matches(t(r.title || ''))),
  )
  const selected = visible.find((c) => c.id === tab) || visible[0]
  const key = selected?.id
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    const bar = nav.current
    if (!open || !bar) return
    const reveal = () => {
      const active = bar.querySelector('button[aria-pressed="true"]')
      if (!active || bar.scrollWidth <= bar.clientWidth) return
      const bounds = bar.getBoundingClientRect()
      const item = active.getBoundingClientRect()
      if (item.left < bounds.left + 6 || item.right > bounds.right - 6)
        bar.scrollLeft += (item.left + item.right - bounds.left - bounds.right) / 2
    }
    const observer = new ResizeObserver(reveal)
    observer.observe(bar)
    return () => observer.disconnect()
  }, [open, key])
  const category = selected?.category
  const current = entries.find((e) => e.key === key)
  const custom =
    current?.type === 'plugin' &&
    current.meta.active &&
    s.registry.get('settings.content', { category }).some((r) => r.id === category && r.view)
  function select(id: string) {
    query('')
    choose(id)
  }
  return (
    <Modal title={"Settings"} wide open={open} onOpenChange={close}>
      <div className="settings-body">
        <aside>
          <Input placeholder={"Search settings"} value={filter} onChange={(e) => query(e.target.value)} />
          <nav ref={nav} className="settings-menu">
            {["General", "Skills", "Plugin"].map((group) => {
              const items = visible.filter((c) => c.group === group)
              if (!items.length && filter.trim()) return null
              return (
                <Fragment key={group}>
                  <div>
                    <h4 className="extension-group">
                      {group === "Plugin" ? label('Plugins') : t(group)}
                    </h4>
                  </div>
                  {!items.length && <EmptyState compact>No extensions installed</EmptyState>}
                  {items.map((c) => {
                    const entry = entries.find((e) => e.key === c.id)
                    const status = entry ? t(entry.meta.active ? "Active" : "Disabled") : undefined
                    return (
                      <div key={c.id}>
                        <Button
                          className="h-auto min-h-9"
                          aria-pressed={key === c.id}
                          aria-description={status}
                          title={entry ? `${c.title}（${status}）` : c.title}
                          onClick={() => {
                            setHelpQuery('')
                            choose(c.id)
                          }}
                        >
                          {c.icon}
                          {entry ? (
                            <>
                              <span className="min-w-0 max-w-[50vw] truncate text-left">
                                {c.title}
                              </span>
                              <span
                                aria-hidden="true"
                                className={`ml-auto size-2 shrink-0 rounded-full ${entry.meta.active ? 'bg-emerald-500' : 'bg-muted-foreground'}`}
                              />
                            </>
                          ) : (
                            <span className="min-w-0 truncate text-left">
                              {menuTitle(c)}
                            </span>
                          )}
                        </Button>
                      </div>
                    )
                  })}
                </Fragment>
              )
            })}
          </nav>
        </aside>
        <section key={key}>
          {!key ? (
            <EmptyState>No matching settings</EmptyState>
          ) : (
            <>
              {!current && key !== 'help' && key !== 'type-mappings' && <h3>{selected.title}</h3>}
              {key === 'about' && <About />}
              {key === 'help' && <Help key={helpQuery} initial={helpQuery} select={select} />}
              {key === 'general' &&
                s.missingSkills?.map((id) => (
                  <p className="wrap-anywhere" key={id}>
                    {id} · {label('Missing skill source')} · studio skill unselect{' '}
                    {id}
                  </p>
                ))}
              {key === 'appearance' && (
                <>
                  <label className="flex items-center justify-between gap-3 mb-5 text-sm">
                    Language{' '}
                    <SelectField
                      label={"Language"}
                      value={s.config.language || 'en'}
                      onValueChange={(v) => s.configure('language', v)}
                      items={[
                        ...new Map(
                          [
                            ...defaultLanguages,
                            ...s.registry.get('ui.languages').map((row) => ({
                              id: row.id,
                              title: row.title || row.id,
                            })),
                          ].map((row) => [row.id, row]),
                        ).values(),
                      ].map((row) => ({ value: row.id, label: row.title }))}
                    />
                  </label>
                  <div className="theme-picks">
                    {[
                      ['light', "Paper light"],
                      ['dark', "Midnight dark"],
                    ].map(([k, v]) => (
                      <Button
                        variant="unstyled"
                        key={k}
                        data-theme={k}
                        aria-pressed={(s.config.theme || 'light') === k}
                        onClick={() => s.configure('theme', k)}
                      >
                        <span>
                          <i />
                          <i />
                          <i />
                        </span>
                        {t(v)}
                      </Button>
                    ))}
                  </div>
                </>
              )}
              {key === 'general' && (
                <>
                  <p>Current workspace</p>
                  <code>{s.root}</code>
                  <p>Studio environment</p>
                  <code>{s.home}</code>
                  <p>Program version {s.version}</p>
                  <p>Plugin API 1</p>
                </>
              )}
              {key === 'file-rules' && <FileRules focusField={focusField} draft={ruleDraft} setDraft={setRuleDraft} />}
              {key === 'keys' && <KeySettings />}
              {current && <ExtensionInfo entry={current} entries={entries} choose={select} />}
              {custom && (
                <div className="extension-preferences">
                  <Slot name="settings.content" select={category} category={category} first />
                </div>
              )}
              {key !== 'help' && key !== 'about' &&
                (!current || (current.type === 'plugin' && current.meta.active && !custom)) && (
                  <>
                    <Slot name="settings.sections" category={category} />
                    {fields
                      .filter((r) => r.category === category)
                      .map((r) => (
                        <div key={r.id} className="setting">
                          <span>{t(r.title || '')}</span>
                          <div className="flex gap-2 items-center">
                            <SettingControl field={r} />
                          </div>
                        </div>
                      ))}

                    {key === 'type-mappings' && (
                      <TypeMappings
                        key={initialKind + initialType}
                        initial={initialType}
                        initialKind={initialKind}
                      />
                    )}
                    <Slot name="settings.actions" category={category} />
                  </>
                )}
              {current?.type === 'plugin' && (
                <DeveloperInterfaces
                  id={current.meta.id}
                  open={(id) => {
                    setHelpQuery(id)
                    select('help')
                  }}
                />
              )}
            </>
          )}
        </section>
      </div>
    </Modal>
  )
}
export default definePlugin([
  { slot: 'layout.overlay', id: 'palette', surface: 'overlay', view: Palette },
  {
    slot: 'settings.fields',
    category: 'general',
    id: 'startPage',
    title: "Start page",
    default: 'dashboard',
    type: 'string',
    options: [
      { value: 'dashboard', title: "Welcome" },
      { value: 'workspace', title: "Space" },
    ],
  },
  {
    slot: 'settings.fields',
    category: 'appearance',
    id: 'compact',
    title: "Compact interface",
    default: false,
  },
  {
    slot: 'settings.fields',
    category: 'appearance',
    id: 'showComponents',
    title: "Show components",
    default: false,
  },
  {
    slot: 'settings.fields',
    id: 'fontSize',
    category: 'appearance',
    title: "Interface font size",
    type: 'number',
    default: 16,
    min: 12,
    max: 22,
  },
  {
    slot: 'settings.fields',
    id: 'reduceMotion',
    category: 'appearance',
    title: "Reduce motion",
    default: false,
  },
  { slot: 'layout.settings', surface: 'button', id: 'settings', view: Entry },
  {
    slot: 'layout.overlay',
    surface: 'overlay',
    command: 'settings.open',
    id: 'settings',
    view: SettingsWindow,
  },
  ...(
    [
      ['appearance', "Appearance", <Sun />],
      ['general', "General", <Settings2 />],
      ['type-mappings', "Type mappings", <FileSliders />],
      ['file-rules', "File and folder rules", <FolderCog />],
      ['keys', "Keyboard shortcuts", <Keyboard />],
    ] as const
  ).map(([id, title, icon], order) => ({
    slot: 'settings.categories',
    id,
    title,
    icon,
    order,
  })),
])
