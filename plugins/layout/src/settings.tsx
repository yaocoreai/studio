import { NativeSettings } from './native-trust'
import { BrandIcon } from './brand'
import { KeySettings, Palette } from './keys'
import { TypeMappings } from './type-mappings'
import { requestProvider, usePublicAction } from '@studio/sdk'
import { Help, DeveloperInterfaces } from './help'
import { LoadingState, InlineMessage, ActionTooltip, ConfirmDialog, Disclosure, PreferenceGroup, PreferenceRow, SelectField, useLabels } from '@studio/ui'
import { Fragment, useEffect, useRef, useState } from 'react'
import { Info, Globe, Github, ExternalLink, FileSliders, FolderCog, Settings2, Settings, Sun, Blocks, BookOpen, FileText, Keyboard, Trash2 } from 'lucide-react'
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
function GuideTitle({ instructions = false }: { instructions?: boolean }) {
  const t = useTranslation()
  const Icon = instructions ? FileText : BookOpen
  return (
    <span className="flex items-center gap-2">
      <Icon className="size-4 text-muted-foreground" aria-hidden />
      {instructions ? t('Current instructions') : t('AI guide')}
    </span>
  )
}

function GuideCode({ text }: { text: string }) {
  return (
    <pre className="mt-3 max-h-[45vh] min-w-0 overflow-auto rounded-md border bg-muted/50 p-3 text-sm leading-relaxed text-foreground whitespace-pre-wrap wrap-anywhere select-text">
      <code>{text}</code>
    </pre>
  )
}

function SkillInstructions({ id, language }: { id: string; language: string }) {
  const s = useStudio()
  const t = useTranslation()
  const { data, error } = useData<string>(
    (signal) => s.api('skillText', { id }, signal),
    [id, language, s.revision],
  )
  if (error) return <InlineMessage as="p" kind="alert">{t(error)}</InlineMessage>
  if (data == null) return <LoadingState compact>{t('Loading…')}</LoadingState>
  return <GuideCode text={data} />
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
      <small>{t("Separate names with commas. Matches ignore case at every level in this environment. Hiding only affects the explorer view.")}</small>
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
      {invalid && <InlineMessage as="small" kind="alert">{t("Invalid filename")}</InlineMessage>}
      {![rules.directories, rules.deletionDirectories].join(",").split(/[,，]/).some((name: string) => name.trim().toLowerCase() === '.git') &&
        <InlineMessage as="small" kind="alert">{t("Deleting .git can erase local Git history. Add .git to folders protected from deletion to prevent this.")}</InlineMessage>}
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

export function SettingControl({ field }: { field: any }) {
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
  type: 'plugin'
  meta: Meta
  key: string
}

function extensionRows(items: Meta[]): Extension[] {
  return items
    .filter((m) => m.installed !== false)
    .map((meta) => ({ type: 'plugin', meta, key: 'plugin:' + meta.id }))
}

type Policy = { mode: string; path: string; parent: string }
async function policy(mode?:string,scope='folder'): Promise<Policy> {
  const response=await requestProvider('/install-review',{body:JSON.stringify({action:'development',mode,scope}),cache:'no-store'})
  if(!response.ok) throw Error('PERMISSION_DENIED')
  return (await response.json()).value
}

type Guide = { id: string; description?: string; paths: string[]; enabled: boolean; selectable: boolean }
type Change = { id: string; enabled: boolean; text: string; token: string }

export function Discovery({ prompt = false }: { prompt?: boolean }) {
  const s = useStudio()
  const t = useTranslation()
  const [pending, setPending] = useState<Change>()
  const [trust,setTrust]=useState<Policy>()
  const [mode,setMode]=useState('ask')
  const [parent,setParent]=useState(false)
  useEffect(()=>{
    let live=true
    if(s.canConnect) void policy().then(v=>{if(live){setTrust(v);setMode(v.mode)}}).catch(()=>{})
    return ()=>{live=false}
  },[s.canConnect,s.root])
  const options=trust && <>
    <PreferenceRow label={t('Enable project services')} description={t('Allow CLI and MCP to edit ordinary project data.')}>
      <Switch label={t('Enable project services')} value={mode!=='ask'} onChange={v=>setMode(v?'edit':'ask')} />
    </PreferenceRow>
    <PreferenceRow label={t('Trust local development')} description={t('Build dependencies run as your OS user. Allow local plugin builds and updates without prompts.')}>
      <Switch label={t('Trust local development')} value={mode==='develop'} onChange={v=>setMode(v?'develop':'edit')} />
    </PreferenceRow>
    {!prompt && <PreferenceRow label={t('Apply to all projects under')} description={trust.parent}>
      <Switch label={t('Apply to all projects under')} value={parent} onChange={setParent}/>
    </PreferenceRow>}
  </>
  async function savePolicy(){
    try{
      setBusy(true)
      const next=await policy(mode,parent?'parent':'folder')
      setTrust(next);setMode(next.mode);setParent(false);setError('')
    }catch(e){setError(String(e))}finally{setBusy(false)}
  }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [selected, select] = useState('')
  const language = s.config.language || 'en'
  const { data, error: failure } = useData<{ actual: string; guides: Guide[] } | undefined>(
    signal => prompt ? Promise.resolve(undefined) : s.api('connectDiscovery', { action: 'inspect' }, signal),
    [prompt, s.root, s.discoveryStamp, s.revision, language],
  )
  async function change(action: 'preview' | 'apply' | 'dismiss', id = 'studio', enabled = true) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await s.api('connectDiscovery', {
        action, id, enabled, confirmed: action === 'apply', token: pending?.token,
      })
      if(prompt && action==='apply' && trust && mode!==trust.mode) await policy(mode)
      if (action === 'preview') setPending({ id, enabled, ...result })
      else {
        setPending(undefined)
        await s.reload(result)
      }
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  const title = t('Workbench guide')
  function renderGuide(g: Guide) {
    const label = g.id === 'studio' ? title : t(s.plugins.find(p => p.id === g.id)?.title || g.id)
    return (
      <div className="guide-entry" key={g.id}>
        <PreferenceRow label={label} description={g.description}>
          {s.canConnect && (g.selectable || g.enabled) && (
            <Switch label={label} value={g.enabled} onChange={v => change('preview', g.id, v)} />
          )}
        </PreferenceRow>
        <Disclosure lazy title={<GuideTitle />}>
          {['', ...g.paths].map(path => {
            const id = path ? g.id + '/' + path : g.id
            return (
              <div key={id}>
                <Button variant="unstyled" className="block w-full py-1 text-left font-mono text-xs whitespace-normal wrap-anywhere hover:underline" aria-expanded={selected === id} onClick={() => select(selected === id ? '' : id)}>
                  studio extension skill {id}
                </Button>
                {selected === id && <SkillInstructions key={id} id={id} language={language} />}
              </div>
            )
          })}
        </Disclosure>
      </div>
    )
  }
  return (
    <>
      {prompt ? (
        <aside role="region" aria-label={title} className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-4 py-2 text-sm shrink-0 max-h-[35vh] overflow-auto">
          <div className="min-w-0 flex-1 basis-64">
            <strong>{t('Add the workbench guide to this folder?')}</strong>
            <ActionTooltip label={s.root + '/AGENTS.md'}>
              <div className="truncate text-muted-foreground">{s.root}/AGENTS.md</div>
            </ActionTooltip>
          </div>
          <div className="flex justify-end gap-2 flex-wrap">
            <Button variant="outline" disabled={busy} onClick={() => change('dismiss')}>{t('No thanks')}</Button>
            <Button disabled={busy} onClick={() => change('preview')}>{t('Preview')}</Button>
          </div>
          {!pending && error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>}
        </aside>
      ) : (
        <div className="workbench-settings">
          <PreferenceGroup title="Workbench information">
            <PreferenceRow label="Current folder"><code>{s.root || '—'}</code></PreferenceRow>
            <PreferenceRow label="Studio environment"><code>{s.home}</code></PreferenceRow>
            <PreferenceRow label="Program version">{s.version}</PreferenceRow>
            <PreferenceRow label="Plugin API">1</PreferenceRow>
          </PreferenceGroup>
          {trust && <PreferenceGroup title="Trust local development">
            <code className="break-all">{trust.path}</code>
            {options}
            <Button disabled={busy} onClick={savePolicy}>{t('Apply')}</Button>
          </PreferenceGroup>}
          <PreferenceGroup title="AI discovery">
            {(failure || (!pending && error)) && <InlineMessage as="p" kind="alert">{failure || error}</InlineMessage>}
            {data && <>
              {s.root && <Disclosure lazy title={<GuideTitle instructions />}>
                <code>{s.root}/AGENTS.md</code>
                <GuideCode text={data.actual || t('No instructions')} />
              </Disclosure>}
              {!s.canConnect && <small>{t('Guide changes unavailable')}</small>}
              {data.guides.filter(g => g.id === 'studio').map(renderGuide)}
            </>}
          </PreferenceGroup>
          {data && data.guides.some(g => g.id !== 'studio') && (
            <PreferenceGroup title="Proactive extension skills">
              <p className="text-sm text-muted-foreground">{t('Turning a skill off removes its hint. Resource addresses can still identify the extension.')}</p>
              {data.guides.filter(g => g.id !== 'studio').map(renderGuide)}
            </PreferenceGroup>
          )}
        </div>
      )}
      {pending && <ConfirmDialog title={t('Preview')}
        confirm={t('Apply')} busy={busy} error={error} onCancel={() => setPending(undefined)}
        onConfirm={() => change('apply', pending.id, pending.enabled)}>
        {prompt && <span className="block">{t('Help AI resolve Studio addresses. Extension skills stay off.')}</span>}
        <span className="mt-2 block break-all font-mono text-xs">{s.root}/AGENTS.md</span>
        {prompt && options}
        <GuideCode text={pending.text || t('No instructions')} />
      </ConfirmDialog>}
    </>
  )
}

function ExtensionControl({ entry }: { entry: Extension }) {
  const t = useTranslation()
  const s = useStudio(),
    { type, meta } = entry
  const [busy, setBusy] = useState(false)
  if (s.readonly) return <Badge>{meta.active ? "Active" : "Disabled"}</Badge>
  if (meta.toolkits?.length) return <Badge>Managed by toolkit</Badge>
  async function toggle(enabled: boolean) {
    if (busy) return
    if (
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
        <code>studio extension enable {meta.id} {meta.global ? '--global' : '--local'}</code>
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
          {m.active ? (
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
  const related = entries.filter(
    (other) =>
      other.key !== entry.key && other.meta.toolkits?.some((id) => meta.toolkits?.includes(id)),
  )
  return (
    <div className="extension-summary">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3>{t(meta.title || meta.id)}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{t("Plugin")}</Badge>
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
        {!s.readonly && !meta.toolkits?.length && (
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
      <p className="text-sm text-muted-foreground">{t(meta.description || "No description provided")}</p>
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
        error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>
      )}
      {s.changed.includes(meta.id) && <InlineMessage as="p" kind="alert">Local files changed. Verify the extension.</InlineMessage>}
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
      {meta.active && !s.readonly && meta.permissions?.includes('system.native.run') &&
        <NativeSettings key={meta.id} id={meta.id} />}
      <PreferenceRow label="Enable extension">
        <ExtensionControl entry={entry} />
      </PreferenceRow>
      {!!related.length && (
        <>
          <h4 className="extension-heading">Related plugins</h4>
          <ExtensionList entries={related} choose={choose} />
        </>
      )}
    </div>
  )
}

const versionHighlights: Record<string, string[]> = {
  '1.0.0-dev.4': [
    'Read and edit selected lines or exact text ranges using Studio addresses.',
  ],
  '1.0.0-dev.3': [
    'Studio now follows your system language by default and uses English for unsupported languages.',
  ],
  '1.0.0-dev.2': [
    'Studio now starts and finds running instances even when your home directory path includes a symbolic link.',
  ],
  '1.0.0-dev.1': [
    'Type mappings and file rules now have separate pages in Settings.',
    'Browse and edit .git in the explorer. Deletion protection is on by default.',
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
          <Button asChild variant="link" className="h-auto w-full whitespace-normal">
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
          </Button>
        </PreferenceGroup>
      ))}
      <PreferenceGroup title="Version highlights">
        {highlights ? (
          <ul className="list-disc space-y-2 py-3 pl-5 text-sm leading-6 marker:text-muted-foreground">
            {highlights.map(text => <li key={text}>{t(text)}</li>)}
          </ul>
        ) : (
          <Button asChild variant="link" className="h-auto w-full whitespace-normal">
            <a href="https://github.com/yaocoreai/studio/releases" target="_blank"
              rel="noopener noreferrer" className="setting flex items-center gap-2 hover:underline">
              {t('View releases on GitHub')} <ExternalLink size={15} />
            </a>
          </Button>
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
  const entries = extensionRows(s.plugins)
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
      category: e.meta.id,
      icon: <Blocks size={16} />,
      group: "Extensions",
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
    current &&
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
            {["General", "Extensions"].map((group) => {
              const items = visible.filter((c) => c.group === group)
              if (!items.length && filter.trim()) return null
              return (
                <Fragment key={group}>
                  <div>
                    <h4 className="extension-group">
                      {t(group)}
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
                          tooltip={entry ? `${c.title}（${status}）` : c.title}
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
        <section key={key} className={current ? "extension-settings" : undefined}>
          {!key ? (
            <EmptyState>No matching settings</EmptyState>
          ) : (
            <>
              {!current && key !== 'help' && key !== 'type-mappings' && <h3>{selected.title}</h3>}
              {key === 'about' && <About />}
              {key === 'help' && <Help key={helpQuery} initial={helpQuery} select={select} />}
              {key === 'general' && <Discovery />}
              {key === 'appearance' && (
                <>
                  <label className="flex items-center justify-between gap-3 mb-5 text-sm">
                    Language{' '}
                    <SelectField
                      label={"Language"}
                      value={s.config.languagePreference === 'system' ? 'system' : s.config.language}
                      onValueChange={(v) => s.configure('language', v)}
                      items={[
                        ...new Map(
                          [
                            { id: 'system', title: t("Follow system") },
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
                  {[
                    ['ui.themes','themeId','Theme'],
                    ['ui.icons','iconId','Icons'],
                    ['ui.fonts','sansFont','Font','sans'],
                    ['ui.fonts','monoFont','Monospace font','mono'],
                  ].map(([slot,field,title,role])=>{
                    const rows=s.registry.get(slot).filter(row=>!role||row.role===role)
                    if(!rows.length)return null
                    const items=rows.map(row=>({value:row.owner+':'+row.id,label:row.title||row.id}))
                    return <label key={field} className="flex items-center justify-between gap-3 mb-5 text-sm">
                      {t(title)}
                      <SelectField label={t(title)} value={items.some(i=>i.value===s.config[field])?s.config[field]:'default'}
                        items={[{value:'default',label:t('Default')},...items]} onValueChange={v=>s.configure(field,v)}/>
                    </label>
                  })}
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
              {key === 'file-rules' && <FileRules focusField={focusField} draft={ruleDraft} setDraft={setRuleDraft} />}
              {key === 'keys' && <KeySettings />}
              {current && <ExtensionInfo key={current.key} entry={current} entries={entries} choose={select} />}
              {custom && (
                <div className="extension-preferences">
                  <Slot name="settings.content" select={category} category={category} first />
                </div>
              )}
              {key !== 'help' && key !== 'about' &&
                (!current || (current.meta.active && !custom)) && (
                  <>
                    <Slot name="settings.sections" category={category} />
                    {fields
                      .filter((r) => r.category === category)
                      .map((r) => (
                        <PreferenceRow key={r.id} label={r.title || ''}>
                          <SettingControl field={r} />
                        </PreferenceRow>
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
              {current && (
                <DeveloperInterfaces
                  id={current.meta.id}
                  open={(id) => {
                    setHelpQuery(id)
                    select('help')
                  }}
                >
                  {current.meta.active && current.meta.hasGuide && (
                    <Disclosure lazy key={current.meta.id} title={label('AI guide')}>
                      <code className="break-all">studio extension skill {current.meta.id}</code>
                      <SkillInstructions id={current.meta.id} language={s.config.language || 'en'} />
                    </Disclosure>
                  )}
                </DeveloperInterfaces>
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
    category: 'layout',
    id: 'startPage',
    title: "Start page",
    default: 'dashboard',
    type: 'string',
    options: [
      { value: 'dashboard', title: "Welcome" },
      { value: 'explorer', title: "Explorer" },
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
      ['general', "Workbench", <Settings2 />],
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
