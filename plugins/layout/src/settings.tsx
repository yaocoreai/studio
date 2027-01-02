import { SettingsPageHeader, pageDescriptions } from './settings-header'
import { WorkerSettings } from './worker-settings'
import { BrandIcon } from './brand'
import { KeySettings, Palette } from './keys'
import { TypeMappings } from './type-mappings'
import { copyText, requestProvider, usePublicAction } from '@studio/sdk/react'
import { Help, DeveloperInterfaces } from './help'
import { SettingsPanel, LoadingState, InlineMessage, ActionTooltip, ConfirmDialog, Disclosure, PreferenceGroup, PreferenceRow, SelectField, useLabels } from '@studio/ui'
import { Fragment, useEffect, useRef, useState } from 'react'
import { GlyphCopy as Copy, GlyphArrowLeft as ArrowLeft, GlyphInfo as Info, GlyphGlobe as Globe, GlyphGithub as Github, GlyphExternalLink as ExternalLink, GlyphFileSliders as FileSliders, GlyphFolder as Folder, GlyphFolderCog as FolderCog, GlyphSettings2 as Settings2, GlyphSettings as Settings, GlyphSun as Sun, GlyphBlocks as Blocks, GlyphBookOpen as BookOpen, GlyphCheck as Check, GlyphKeyboard as Keyboard, GlyphTrash2 as Trash2 } from '@studio/ui'
import {
  useData,
  TrustedText,
  useTrustedText,
  useStudio,
  useTranslation,
  Slot,
  definePlugin,
  useKeybinding,
  useCommand,
  type Meta,
} from '@studio/sdk/react'
import { TagInput, Button, IconButton, Modal, Switch, Input, EmptyState, ErrorState, Badge } from '@studio/ui'
const packLabels = {
  'ui.languages': 'Language packs',
  'ui.themes': 'Theme packs',
  'ui.icons': 'Icon packs',
  'ui.fonts': 'Font packs',
} as const

type GroupKind = NonNullable<Meta['declarationGroup']>['kind']

function useCurrentLanguagePack(id: string) {
  const s = useStudio()
  return s.registry.get('ui.languages').some(row => row.owner === id && row.id === s.config.language)
}

function PackRow({ entry, select }: { entry: Extension; select: (id: string) => void }) {
  const t = useTranslation()
  const { key, meta } = entry
  const group = meta.declarationGroup!
  const current = useCurrentLanguagePack(meta.id)
  const title = t(meta.title || meta.id)
  const status = !meta.active ? 'Disabled' : current ? 'Current language' : 'Active'
  return (
    <PreferenceRow compact label={group.kind === 'contracts' ? [title, group.count].join(' · ') : title}
      description={[meta.id, t(status)].join(' · ')}>
      <Button variant="outline" wrap onClick={() => select(key)}>{t('View details')}</Button>
    </PreferenceRow>
  )
}

function PackSettings({ entries, select, appearance = false, expanded }: {
  entries: Extension[]
  select: (id: string) => void
  appearance?: boolean
  expanded?: GroupKind
}) {
  const t = useTranslation()
  const rows = (items: Extension[]) => items.map(entry =>
    <PackRow key={entry.key} entry={entry} select={select} />)
  if (!appearance) {
    const contracts = entries.filter(e => e.meta.declarationGroup?.kind === 'contracts')
    return <>
      {!!contracts.length && <PreferenceGroup title={t('Contract plugins')}>{rows(contracts)}</PreferenceGroup>}
      <ContractBindings />
    </>
  }
  const groups = Object.entries(packLabels).flatMap(([kind, title]) => {
    const items = entries.filter(e => e.meta.declarationGroup?.kind === kind)
    return items.length ? [<Disclosure key={kind} lazy defaultOpen={expanded === kind}
      title={[t(title), items.length].join(' · ')}>{rows(items)}</Disclosure>] : []
  })
  return groups.length ? (
    <div className="mt-(--preference-gap)">
      <PreferenceGroup title={t('Appearance extensions')} card={false}>
        <div className="grid gap-2">{groups}</div>
      </PreferenceGroup>
    </div>
  ) : null
}

function ContractBindings() {
  const studio = useStudio()
  const t = useTranslation()
  const entries = studio.contractCatalog ?? []
  if (!entries.length) return <EmptyState>{t('No contracts declared')}</EmptyState>
  const activeIds = new Set(studio.plugins.filter(plugin => plugin.active).map(plugin => plugin.id))
  const namespaces = new Map<string, Map<string, typeof entries>>()
  for (const entry of entries) {
    const namespace = entry.contract.split('.')[0]
    const groups = namespaces.get(namespace) ?? new Map<string, typeof entries>()
    namespaces.set(namespace, groups)
    const key = (entry.group ?? entry.contract) + '@' + entry.version
    groups.set(key, [...(groups.get(key) ?? []), entry])
  }
  function renderContract([key, members]: [string, typeof entries]) {
    const first = members[0]
    const consumers = [...new Set(members.flatMap(row => row.consumers).filter(id => activeIds.has(id)))]
    const saved = studio.config.contractBindings?.[key]
    const unused = first.error === 'SERVICE_NOT_FOUND' &&
      !consumers.length && !first.providers.length && !saved
    const optional = !saved && members.every(row => row.error === 'SERVICE_NOT_FOUND' &&
      !row.providers.length && (row.optional || !row.consumers.some(id => activeIds.has(id))))
    const providers = [...new Set([...first.providers, ...(saved ? [saved] : [])])]
    const details = [
      first.active?.length && [t('Active providers'), first.active.join(' → ')].join(' · '),
      consumers.length && [t('Contract consumers'), consumers.join(', ')].join(' · '),
    ].filter(Boolean).join('  ·  ')
    return (
      <div key={key} className="preference-entry">
        <PreferenceRow
          compact
          label={key}
          description={unused ? t('Unused') : optional ? t('Optional') : first.error ? (
            <ActionTooltip label={[first.error, details].filter(Boolean).join(' · ')}>
              <InlineMessage as="span" kind="alert" tabIndex={0}>
                {first.error === 'SERVICE_NOT_FOUND' ? t('Service unavailable') : first.error}
              </InlineMessage>
            </ActionTooltip>
          ) : first.active?.length ? (
            <span className="inline-flex items-baseline gap-1.5">
              <span aria-hidden className="size-1.5 shrink-0 self-center rounded-full bg-emerald-600" />
              {details}
            </span>
          ) : details}
        >
          {first.selection === 'single' && (
            <SelectField
              label={key}
              disabled={studio.readonly}
              value={saved ?? '@default'}
              items={[{ value: '@default', label: t('Default') },
                ...providers.map(id => ({ value: id, label: id }))]}
              onValueChange={value => studio.configure('contractBindings', {
                contract: first.contract, version: first.version, provider: value === '@default' ? null : value,
              })}
            />
          )}
        </PreferenceRow>
        {first.group && <Disclosure title={t('Services')}>
          {members.map(row => <div key={row.contract}>{row.contract}</div>)}
        </Disclosure>}
      </div>
    )
  }
  return <>{[...namespaces].map(([namespace, groups]) => (
    <PreferenceGroup key={namespace} title={namespace}>
      {[...groups].map(renderContract)}
    </PreferenceGroup>
  ))}</>
}

function GuideCode({ text }: { text: string }) {
  return (
    <pre className="mt-2 max-h-[45vh] min-w-0 overflow-auto rounded-md border bg-muted/50 p-3 text-sm leading-relaxed text-foreground whitespace-pre-wrap wrap-anywhere select-text">
      <code>{text}</code>
    </pre>
  )
}

function GuideLinks({ id: owner, paths }: { id: string; paths: string[] }) {
  const s = useStudio()
  const [selected, select] = useState('')
  return paths.map(path => {
    const id = path ? owner + '/' + path : owner
    return (
      <div key={id}>
        <Button variant="unstyled" className="block w-full py-1 text-left font-mono text-xs whitespace-normal wrap-anywhere hover:underline" aria-expanded={selected === id} onClick={() => select(selected === id ? '' : id)}>
          studio extension skill {id}
        </Button>
        {selected === id && <SkillInstructions id={id} language={s.config.language || 'en'} />}
      </div>
    )
  })
}

function SkillInstructions({ id, language }: { id: string; language: string }) {
  const s = useStudio()
  const t = useTranslation()
  const { data, error } = useData<string>(
    (signal) => s.api('skillText', { id }, signal),
    [id, language, s.revision],
  )
  if (error) return <ErrorState compact>{t(error)}</ErrorState>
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
  const invalidName = (value: string) => /[\\/\x00-\x1f]/.test(value)
  const invalid = Object.values(rules).some(invalidName)
  const tooLong = Object.values(rules).some(value => value.length > 2048)
  return (
    <fieldset disabled={s.readonly} className="grid min-w-0 gap-3 text-sm">
      <legend className="sr-only">{t('File and folder rules')}</legend>
      <div className="min-w-0">
        {ruleGroups.map(([group, fields]) => (
          <PreferenceGroup key={group} title={group}>
            {fields.map(([key, title, example]) => (
              <div key={key} className="setting flex-wrap gap-3">
                <span className="min-w-0 flex-1 basis-36">{t(title)}</span>
                <div className="min-w-0 flex-[2_1_18rem]">
                  <TagInput label={t(title)} inputRef={key === focusField ? target : undefined}
                    value={rules[key]} placeholder={example} disabled={s.readonly}
                    invalid={invalidName(rules[key]) || rules[key].length > 2048}
                    onChange={value => setDraft({ ...rules, [key]: value })} />
                </div>
              </div>
            ))}
          </PreferenceGroup>
        ))}
      </div>
      <small className="preference-note">{t("Press Enter or use commas to add names. Matching ignores case at every level. Hiding only affects the explorer view.")}</small>
      <small>{t("Deletion protection allows editing but blocks deletion, renaming and moving, including inside protected folders.")}</small>
      {tooLong && <InlineMessage as="small" kind="alert">{t('Each rule is limited to 2048 characters.')}</InlineMessage>}
      {invalid && <InlineMessage as="small" kind="alert">{t("Invalid filename")}</InlineMessage>}
      {![rules.directories, rules.deletionDirectories].join(",").split(/[,，]/).some((name: string) => name.trim().toLowerCase() === '.git') &&
        <InlineMessage as="small" kind="alert">{t("Deleting .git can erase local Git history. Add .git to folders protected from deletion to prevent this.")}</InlineMessage>}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={!draft || invalid || tooLong || s.readonly} onClick={() => {
          s.configure('fileRules', rules)
          setDraft(null)
        }}>Save</Button>
        <Button variant="outline" onClick={() => setDraft(defaultRules)}>Restore defaults</Button>
      </div>
    </fieldset>
  )
}

function Entry() {
  const { run } = useStudio()
  return (
    <IconButton label={"Settings"} onClick={() => run('@layout/settings')}>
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

type Verification = {provider:string;method:string;available:boolean;methods:{id:string;title:string;available:boolean}[]}
function WorkbenchPath({ label, path }: { label: string; path?: string }) {
  const s = useStudio()
  const t = useTranslation()
  if (!path) return <PreferenceRow label={label}>—</PreferenceRow>
  return (
    <PreferenceRow label={label}>
      <ActionTooltip label={path}>
        <code className="min-w-0 truncate" tabIndex={0}>{path}</code>
      </ActionTooltip>
      <IconButton label={[t('Copy path'), t(label)].join(' · ')} title={t('Copy path')}
        onClick={async () => {
          try {
            await copyText(path)
            s.notice(t('Copied'), 'success')
          } catch {
            s.notice(t('Copy failed. Check clipboard permissions.'), 'error')
          }
        }}>
        <Copy />
      </IconButton>
    </PreferenceRow>
  )
}

function AuthorizationSettings(){
  const t=useTranslation()
  const [status,setStatus]=useState<Verification>()
  const [busy,setBusy]=useState(false)
  const [failed,setFailed]=useState(false)
  async function request(method?:string){
    const res=await requestProvider('/install-review',{body:JSON.stringify({action:'verification',method}),cache:'no-store'})
    if(!res.ok)throw Error()
    return (await res.json()).value as Verification
  }
  useEffect(()=>{
    let live=true
    void request().then(v=>{if(live)setStatus(v)}).catch(()=>{if(live)setFailed(true)})
    return ()=>{live=false}
  },[])
  async function change(method:string){
    setBusy(true);setFailed(false)
    try{setStatus(await request(method))}catch{setFailed(true)}finally{setBusy(false)}
  }
  return <PreferenceGroup
    title="Authorization"
    description={status ? 'Applies to all projects. Your privacy vault is separate.' : undefined}
  >
    {status&&<>
      <div className="preference-entry text-muted-foreground"><PreferenceRow compact label="Verification provider"><code>{status.provider}</code></PreferenceRow></div>
      {status.methods.map(m=><PreferenceRow key={m.id} label={t(m.title)}>
        <div className="flex flex-wrap items-center gap-2">
          {m.id===status.method&&<span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Check size={14} aria-hidden />{t('Active')}</span>}
          {!m.available?<span>{t('Unavailable')}</span>:
           <Button variant="outline" wrap className="w-[8em]" disabled={busy||!status.available} onClick={()=>void change(m.id)}>
             {t(m.id===status.method?'Reconfigure':'Use this method')}
           </Button>}
        </div>
      </PreferenceRow>)}
    </>}
    {(failed||status?.available===false)&&<InlineMessage kind="alert">{t('Authentication unavailable or cancelled')}</InlineMessage>}
  </PreferenceGroup>
}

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
    <PreferenceRow label={t('Trust local plugin builds')} description={t('Build dependencies run as your OS user. Allow local plugin builds and updates without prompts.')}>
      <Switch label={t('Trust local plugin builds')} value={mode==='develop'} onChange={v=>setMode(v?'develop':'ask')} />
    </PreferenceRow>
    {!prompt && <PreferenceRow label={t('Include all projects under the parent folder')}>
      <Switch label={t('Include all projects under the parent folder')} value={parent} onChange={setParent}/>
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
      <div className="preference-entry guide-entry" key={g.id}>
        <PreferenceRow label={label} description={g.description}>
          {s.canConnect && (g.selectable || g.enabled) && (
            <Switch label={label} value={g.enabled} onChange={v => change('preview', g.id, v)} />
          )}
        </PreferenceRow>
        {g.id === 'studio' && <Disclosure lazy title={t('AI guide')}>
          <GuideLinks id={g.id} paths={['', ...g.paths]} />
        </Disclosure>}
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
            <Button variant="outline" disabled={busy} onClick={() => change('preview')}>{t('Preview')}</Button>
          </div>
          {!pending && error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>}
        </aside>
      ) : (
        <div className="workbench-settings">
          <PreferenceGroup title="Workbench information">
            <WorkbenchPath label="Current folder" path={s.root} />
            <WorkbenchPath label="Studio environment" path={s.home} />
            <PreferenceRow label="Program version">{s.version}</PreferenceRow>
            <PreferenceRow label="Plugin API">1</PreferenceRow>
          </PreferenceGroup>
          {s.canConnect && <AuthorizationSettings/>}
          {trust && (
            <PreferenceGroup title="Plugin development">
              {options}
              <div className="flex items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
                  <Folder className="size-4 shrink-0" aria-hidden />
                  <span className="min-w-0 select-text">{parent ? trust.parent : s.root}</span>
                </div>
                <Button variant="primary" disabled={busy} onClick={savePolicy}>
                  {t('Apply')}
                </Button>
              </div>
            </PreferenceGroup>
          )}
          <PreferenceGroup title="AI discovery">
            {(failure || (!pending && error)) && <InlineMessage as="p" kind="alert">{failure || error}</InlineMessage>}
            {data && <>
              {s.root && <Disclosure lazy title={t('Current instructions')}>
                <code>{s.root}/AGENTS.md</code>
                <GuideCode text={data.actual || t('No instructions')} />
              </Disclosure>}
              {!s.canConnect && <small>{t('Guide changes unavailable')}</small>}
              {data.guides.filter(g => g.id === 'studio').map(renderGuide)}
            </>}
          </PreferenceGroup>
          {data && data.guides.some(g => g.id !== 'studio') && (
            <PreferenceGroup
              title="AI skills"
              description="Turning a skill off removes its hint. Resource addresses can still identify the extension."
            >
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
        {prompt && options && <div className="text-foreground">{options}</div>}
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
      s.notice("Save changes first", 'warning')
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
      s.notice(String(error), 'error')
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
  back,
  entry,
  entries,
  choose,
}: {
  back?: { label: string; onClick: () => void }
  entry: Extension
  entries: Extension[]
  choose: (id: string) => void
}) {
  const trusted = useTrustedText()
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
  const currentLanguage = useCurrentLanguagePack(meta.id)
  const related = entries.filter(
    (other) =>
      other.key !== entry.key && other.meta.toolkits?.some((id) => meta.toolkits?.includes(id)),
  )
  return (
    <div className="extension-summary">
      <div className="grid min-w-0 gap-2">
        <div className="flex items-center gap-2">
          {back && (
            <IconButton variant="outline" size="icon-sm" label={back.label} onClick={back.onClick}>
              <ArrowLeft />
            </IconButton>
          )}
          <h3 className="min-w-0 flex-1 wrap-anywhere">{t(meta.title || meta.id)}</h3>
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
        <div className="flex flex-wrap items-center gap-2">
          {!back && <Badge>{t("Plugin")}</Badge>}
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
        {meta.description && <p className="text-sm text-muted-foreground">{t(meta.description)}</p>}
      </div>
      {path ? (
        <TrustedText><ConfirmDialog
          title={trusted("Confirm uninstall") + ' ' + t(meta.title || meta.id) + '?'}
          confirm={trusted("Confirm uninstall")}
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
          {trusted("Settings and data will be kept")}
        </ConfirmDialog></TrustedText>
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
      {meta.active && !s.readonly && meta.runtime === 'server' && meta.permissions?.includes('system.native.run') &&
        <TrustedText><WorkerSettings key={meta.id} id={meta.id} /></TrustedText>}
      <PreferenceRow label="Enable extension" description={currentLanguage && meta.active
        ? t('Disabling this pack may change the interface language or fall back to English.') : undefined}>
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
  usePublicAction('layout.open-settings', ({ pluginId, type, resourceKind, fileRule }) => {
    if (pluginId !== undefined && !s.plugins.some(p => p.id === pluginId && p.installed !== false))
      return false
    if (fileRule !== undefined && (pluginId || type || resourceKind ||
      !ruleGroups.some(([, fields]) => fields.some(([key]) => key === fileRule)))) return false
    before.current = document.activeElement as HTMLElement
    setFocusField(fileRule ?? '')
    setInitialKind(['file', 'directory', 'project'].includes(resourceKind) ? resourceKind : 'all')
    setInitialType((type || '').slice(0, 128))
    query('')
    choose(fileRule ? 'file-rules' : pluginId ? 'plugin:' + pluginId : type || resourceKind ? 'type-mappings' : 'general')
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
  useCommand('@layout/settings', () => {
    setFocusField('')
    setInitialKind('all')
    setInitialType('')
    before.current = document.activeElement as HTMLElement
    set(true)
  })
  useKeybinding('layout.settings', () => s.run('@layout/settings'))
  function close(v: boolean) {
    set(v)
    if (!v) {
      setFocusField('')
      setTimeout(() => before.current?.focus(), 0)
    }
  }
  const entries = extensionRows(s.plugins)
  const navigation = s.registry.get('layout.navigation')
  const fields = s.registry.get('settings.fields')
  const grouped = entries.filter(({ meta }) =>
    meta.declarationGroup && !fields.some(field => field.category === meta.id) &&
    !s.registry.get('settings.content', { category: meta.id }).some(row => row.id === meta.id && row.view),
  )
  const groups = new Map(grouped.map(e => [e.key, e.meta.declarationGroup!.kind]))
  const [expanded, expand] = useState<GroupKind>()
  const categories = [
    ...s.registry
      .get('settings.categories')
      .filter((c) => ['appearance', 'general', 'type-mappings', 'contracts', 'file-rules', 'keys'].includes(c.id))
      .map((c) => ({
        id: c.id,
        title: t(c.title as string),
        description: t(pageDescriptions[c.id]),
        category: c.id,
        icon: c.icon,
        group: "General",
      })),
    {
      id: 'help',
      category: 'help',
      group: "General",
      title: label('Help'),
      description: t(pageDescriptions.help),
      icon: <BookOpen size={16} />,
    },
    {
      id: 'about',
      category: 'about',
      group: "General",
      title: t('About us'),
      description: t(pageDescriptions.about),
      icon: <Info size={16} />,
    },
    ...entries.map((e) => ({
      id: e.key,
      title: t(e.meta.title || e.meta.id),
      description: e.meta.description ? t(e.meta.description) : '',
      category: e.meta.id,
      icon: (
        <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center [&_svg]:size-4">
          {navigation.find(row => row.owner === e.meta.id && row.icon)?.icon ?? <Blocks size={16} />}
        </span>
      ),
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
      matches(c.description) ||
      fields.some((r) => r.category === c.category && matches(t(r.title || ''))),
  )
  const selected = visible.find((c) => c.id === tab) || visible[0]
  const key = selected?.id
  const searching = !!filter.trim()
  const kind = groups.get(key)
  const parent = kind === 'contracts' ? 'contracts' : kind ? 'appearance' : undefined
  const menuKey = !searching && parent ? parent : key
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
  }, [open, key, menuKey])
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
              const items = visible.filter((c) => c.group === group && (searching || !groups.has(c.id)))
              if (!items.length && (searching || grouped.length)) return null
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
                          aria-pressed={menuKey === c.id}
                          aria-description={status}
                          tooltip={[entry ? `${c.title}（${status}）` : c.title, c.description].filter(Boolean).join(' · ')}
                          onClick={() => {
                            setHelpQuery('')
                            if (groups.has(c.id)) select(c.id)
                            else choose(c.id)
                          }}
                        >
                          {c.icon}
                          {entry ? (
                            <>
                              <span className="min-w-0 max-w-[50vw] truncate text-left">
                                {c.title}
                              </span>
                              <span aria-hidden="true" className="ml-auto grid size-4 shrink-0 place-items-center">
                                <span className={`size-1.5 rounded-full ${entry.meta.active ? 'bg-emerald-600/75' : 'border border-muted-foreground'}`} />
                              </span>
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
              {!current && key !== 'type-mappings' && (
                <SettingsPageHeader title={selected.title} description={selected.description} />
              )}
              {key === 'about' && <About />}
              {key === 'help' && <Help key={helpQuery} initial={helpQuery} select={select} />}
              {key === 'general' && <Discovery />}
              {key === 'file-rules' && <FileRules focusField={focusField} draft={ruleDraft} setDraft={setRuleDraft} />}
              {key === 'contracts' && <PackSettings entries={grouped} select={select} />}
              {key === 'keys' && <KeySettings />}
              {current && (
                <ExtensionInfo key={current.key} entry={current} entries={entries} choose={select}
                  back={parent ? {
                    label: [t('Back'), t(parent === 'contracts' ? 'Plugin contracts' : 'Appearance')].join(' · '),
                    onClick: () => { expand(kind); select(parent) },
                  } : undefined}
                />
              )}
              {custom && (
                <div className="extension-preferences">
                  <Slot name="settings.content" select={category} category={category} first />
                </div>
              )}
              {key !== 'help' && key !== 'about' &&
                (!current || (current.meta.active && !custom)) && (
                  <SettingsPanel category={category}>
                    {key === 'type-mappings' && (
                      <TypeMappings
                        key={initialKind + initialType}
                        initial={initialType}
                        initialKind={initialKind}
                        description={selected.description}
                      />
                    )}
                  </SettingsPanel>
                )}
              {key === 'appearance' && <PackSettings appearance entries={grouped} select={select} expanded={expanded} />}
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
                      <code className="guide-command break-all">studio extension skill {current.meta.id}</code>
                      <GuideLinks id={current.meta.id} paths={current.meta.guidePaths ?? []} />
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
    id: 'noticePosition',
    title: 'Notification position',
    type: 'string',
    default: 'top-center',
    options: [
      { value: 'top-center', title: 'Top center' },
      { value: 'top-right', title: 'Top right' },
      { value: 'bottom-right', title: 'Bottom right' },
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
    id: 'settings',
    view: SettingsWindow,
  },
  ...(
    [
      ['appearance', "Appearance", <Sun />],
      ['general', "Workbench", <Settings2 />],
      ['keys', "Keyboard shortcuts", <Keyboard />],
      ['type-mappings', "Type mappings", <FileSliders />],
      ['file-rules', "File and folder rules", <FolderCog />],
      ['contracts', "Plugin contracts", <Blocks />],
    ] as const
  ).map(([id, title, icon], order) => ({
    slot: 'settings.categories',
    id,
    title,
    icon,
    order,
  })),
])
