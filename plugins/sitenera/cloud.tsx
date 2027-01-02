import { Advanced } from './advanced'
import delivery from './languages/studio-delivery.json'
import { FieldHistory } from './field-history'
import { digest, pagesTicket, validRun } from './deployment'
import { WebsiteForm, useInstallLabels } from './install'
import { useEffect, useRef, useState } from 'react'
import { pluginStorage, useStudio, useExtensionServices } from '@studio/sdk/react'
import { Button, Input, Textarea, InlineMessage, LoadingState } from '@studio/ui'
import { cloudTarget } from '@sitenera/studio-runtime/project'
import { useBroker } from './online'
import { connect, serviceBase, type Connection } from './remote'
import labels from './languages/cloud.json'

export type EntryConflicts = {
  total: number
  fields: { model: string; entry: string; field: string }[]
}
type Issue = EntryConflicts['fields'][number]
type Side = 'local' | 'online'
type Conversion = {
  from: string
  to: string
  blocked: boolean
  items: { id: string; before: unknown; after?: unknown; needsInput?: boolean }[]
}
type Comparison = {
  issue: Issue
  approval: string
  values?: {
    local: unknown
    online: unknown
    version: string
    migration?: Record<Side, Conversion>
  }
}
type Plan = {
  role: string
  approval: string
  transfer: boolean
  offset: number
  retry?: boolean
  restored?: boolean
}
export function CloudPanel({
  issues,
  reportIssues,
  connected,
  skipped,
  skip,
  project,
  revision,
  text,
  locked,
  saveTarget,
  activate,
}: {
  issues?: EntryConflicts
  reportIssues: (value: EntryConflicts | undefined) => void
  skipped: string[]
  skip: React.Dispatch<React.SetStateAction<string[]>>
  connected: boolean
  project: string
  revision: string
  text: string
  locked: boolean
  saveTarget: (raw: unknown) => Promise<void>
  activate: (config: Connection, publishPages: boolean) => Promise<void>
}) {
  const studio = useStudio(),
    api = useExtensionServices(),
    broker = useBroker()
  const t = labels[studio.config.language?.split('-')[0] as keyof typeof labels] ?? labels.en
  const u = useInstallLabels()
  const store = pluginStorage(studio, 'config')
  const [comparison, show] = useState<Comparison>()
  const schemaKind = (entry?: string) =>
    entry === '@model'
      ? t.model
      : entry === '@entry'
        ? t.entryField
        : entry === '@module'
          ? t.moduleField
          : ''
  const structure = schemaKind(comparison?.issue.entry)
  const deletion = comparison?.issue.field === '@delete'
  const issueLabel = ({ model, entry, field }: Issue) =>
    [
      model,
      schemaKind(entry) || entry,
      entry === '@model'
        ? field === 'delete'
          ? t.deleted
          : ''
        : field === '@delete'
          ? t.deletion
          : field,
    ]
      .filter(Boolean)
      .join(' / ')
  const [direction, selectDirection] = useState<Side>()
  const [fixes, replace] = useState<Record<string, string>>({})
  const conversion = direction && comparison?.values?.migration?.[direction]
  const unresolved = conversion?.items.filter((item) => item.needsInput) ?? []
  const [draft, edit] = useState('')
  const [setup, configure] = useState(false)
  const publish = (
    delivery[studio.config.language?.split('-')[0] as keyof typeof delivery] ?? delivery.en
  ).publishSite
  const [plan, set] = useState<Plan>()
  const [installing, install] = useState<Plan>()
  const [progress, track] = useState('')
  const checkpoint = useRef<
    | {
        key: string
        revision: string | null
        fingerprint: string
        runId: string
      }
    | undefined
  >(undefined)
  const [busy, wait] = useState(false),
    [message, report] = useState('')
  const pending = useRef<AbortController | undefined>(undefined)
  const disabled = useRef(locked)
  disabled.current = locked
  useEffect(() => () => pending.current?.abort(), [])
  const raw = JSON.parse(text)
  const [account, accountChange] = useState(raw.cloudflare?.accountId ?? '')
  const [domain, domainChange] = useState(raw.cloudflare?.domain ?? raw.cloudflare?.host ?? '')
  const [resumePages, restorePages] = useState(false)
  const [unfinished, restore] = useState(false)
  useEffect(() => {
    let closed = false
    async function read() {
      if (!raw.cloudflare?.domain) return
      const { accountId, origin } = cloudTarget(raw)
      const previous = await store.read(
        'deploy-' + (await digest(JSON.stringify([project, accountId, origin]))),
      )
      const ticket = await pagesTicket(store, project, text)
      if (!closed) {
        restorePages(!connected && !!ticket.runId)
        const marker = previous?.value as { descriptor?: string } | undefined
        restore(!ticket.runId && marker?.descriptor === (await digest(text)))
      }
    }
    void read().catch(() => {})
    return () => {
      closed = true
    }
  }, [project, text, connected])
  if (raw.version !== 3) return null
  let target: ReturnType<typeof cloudTarget>
  try {
    target = cloudTarget(raw)
  } catch {
    if (raw.cloudflare?.workers) return <p>{t.setup}</p>
    return (
      <section className="grid gap-2 rounded border p-3 text-sm">
        <Button variant="outline" wrap aria-expanded={setup} onClick={() => configure(!setup)}>
          {publish} · Cloudflare
        </Button>
        {setup && (
          <>
            <label>
              {t.account}
              <Input
                value={account}
                disabled={locked || busy}
                onChange={(e) => accountChange(e.target.value)}
              />
            </label>
            <label>
              {t.domain}
              <Input
                placeholder="north.example"
                value={domain}
                disabled={locked || busy}
                onChange={(e) => domainChange(e.target.value)}
              />
            </label>
            <Button
              variant="primary" wrap
              disabled={locked || busy || !account || !domain}
              onClick={async () => {
                wait(true)
                try {
                  const next = {
                    ...raw,
                    cloudflare: {
                      ...raw.cloudflare,
                      accountId: account.trim(),
                      domain: domain.trim().toLowerCase(),
                    },
                  }
                  cloudTarget(next)
                  await saveTarget(next)
                } catch {
                  report(t.failed)
                } finally {
                  wait(false)
                }
              }}
            >
              {t.save}
            </Button>
            {message && <InlineMessage as="p" kind="status">{message}</InlineMessage>}
          </>
        )}
      </section>
    )
  }
  const { origin, siteId, workers, accountId } = target
  const pages = target.prefix && workers.service ? target.prefix + '-pages' : ''
  const roles = Object.keys(workers)
  const title = (role: string) =>
    role === 'connect'
      ? t.connect
      : role === 'migrate'
        ? t.migrate
        : role === 'all'
          ? t.all
          : role === 'web'
            ? 'Web + Service'
            : role === 'admin'
              ? 'Admin'
              : 'Service'
  async function invoke(
    role: string,
    operation: string,
    signal: AbortSignal,
    approval?: string,
    unit?: string,
    envelope?: string,
    choice?: string,
  ) {
    const key =
      role === 'all' && approval && ['advance', 'install', 'resume'].includes(operation)
        ? 'live-' +
          (await digest(JSON.stringify([project, accountId, origin, unit ? workers[unit] : 'cms'])))
        : ''
    const prior = key ? await store.read(key) : null
    const result = JSON.parse(
      (await api.call(
        'sitenera.cloud',
        {
          operation,
          role: role === 'pages' ? 'connect' : role,
          revision,
          project,
          ...(approval && { approval }),
          ...(choice && { choice }),
          ...(role === 'all' &&
            approval &&
            checkpoint.current && { runId: checkpoint.current.runId }),
          ...(unit && { unit }),
          ...(prior && { previous: JSON.stringify(prior.value) }),
          ...(envelope && { envelope }),
        },
        { timeout: 0, signal },
      )) as string,
    )
    if (
      !result.error &&
      result.siteId &&
      ['resume', 'install', 'reconnect', 'deploy', 'resolve'].includes(operation) &&
      ['all', 'migrate', 'entries'].includes(role)
    )
      reportIssues(result.conflicts)
    if (key && !result.error) {
      if (result.baseline && JSON.stringify(result.baseline) !== JSON.stringify(prior?.value))
        await store.write(key, result.baseline, prior?.revision ?? null)
      if (result.unchanged) skip((prev) => [...new Set([...prev, unit ? title(unit) : 'CMS'])])
    }
    return result
  }
  async function historyCall(approval?: string, choice?: Record<string, unknown>) {
    if (disabled.current || pending.current) throw Error()
    const controller = (pending.current = new AbortController())
    wait(true)
    report('')
    set(undefined)
    show(undefined)
    install(undefined)
    try {
      const operation = !approval ? 'review' : choice?.history === 'restore' ? 'resolve' : 'compare'
      const result = await invoke(
        'entries',
        operation,
        controller.signal,
        approval,
        undefined,
        undefined,
        choice && JSON.stringify(choice),
      )
      controller.signal.throwIfAborted()
      if (result.error) throw Error()
      return result
    } finally {
      pending.current = undefined
      wait(false)
    }
  }
  async function handleField(
    issue: Issue,
    operation: 'review' | 'compare' | 'resolve',
    mode?: string,
  ) {
    if (disabled.current || pending.current) return
    const controller = (pending.current = new AbortController())
    if (operation === 'review') {
      selectDirection(undefined)
      replace({})
      show(undefined)
      edit('')
    }
    wait(true)
    report('')
    set(undefined)
    try {
      let value
      const values = comparison?.values
      if (mode === 'manual') {
        try {
          value =
            typeof values?.local === 'string' && typeof values.online === 'string'
              ? draft
              : JSON.parse(draft)
        } catch {
          report(t.invalidValue)
          return
        }
      }
      let migration
      if (operation === 'resolve' && values?.migration) {
        if (!conversion || mode !== direction || conversion.blocked) return
        try {
          migration = {
            backup: true,
            replacements: unresolved.map((item) => ({
              id: item.id,
              value: JSON.parse(fixes[item.id], (_, v) => {
                if (
                  typeof v === 'number' &&
                  (!Number.isFinite(v) || (Number.isInteger(v) && !Number.isSafeInteger(v)))
                )
                  throw Error()
                return v
              }),
            })),
          }
        } catch {
          report(t.invalidValue)
          return
        }
      }
      const choice =
        operation === 'review'
          ? undefined
          : JSON.stringify({ ...issue, mode, version: values?.version, value, ...migration })
      const result = await invoke(
        'entries',
        operation,
        controller.signal,
        operation === 'review' ? undefined : comparison?.approval,
        undefined,
        undefined,
        choice,
      )
      controller.signal.throwIfAborted()
      if (result.error) throw Error(result.error)
      if (operation === 'review' && result.approval) show({ issue, approval: result.approval })
      else if (operation === 'compare' && result.comparison) {
        const { local, online } = result.comparison
        edit(
          typeof local === 'string' && typeof online === 'string'
            ? local
            : JSON.stringify(local, null, 2),
        )
        show({
          issue,
          approval: comparison!.approval,
          values: result.comparison,
        })
      } else if (operation === 'resolve' && result.siteId) {
        if (conversion) report(t.convertedDone)
        replace({})
        selectDirection(undefined)
        show(undefined)
        edit('')
      } else throw Error()
    } catch {
      report(
        conversion
          ? t.conversionFailed
          : operation === 'review'
            ? t.failed
            : structure
              ? t.schemaBlocked
              : deletion
                ? t.blocked
                : t.outdated,
      )
      if (!conversion) show(undefined)
    } finally {
      pending.current = undefined
      wait(false)
    }
  }
  async function act(role: string, reviewed?: Plan, envelope?: string) {
    if (disabled.current || pending.current) return
    const controller = (pending.current = new AbortController())
    const signal = controller.signal
    show(undefined)
    edit('')
    const approval = reviewed?.approval
    const managed = role === 'all' && !!target.domain
    let offset = reviewed?.offset ?? 0
    let status = ''
    let id = siteId
    wait(true)
    set(undefined)
    install(undefined)
    report('')
    track('')
    if (!approval) skip([])
    const step = (label: string) => track(offset + 1 + ' / ' + (roles.length + 2) + ' · ' + label)
    async function mark(next: number) {
      const saved = checkpoint.current!
      signal.throwIfAborted()
      saved.revision = await store.write(
        saved.key,
        {
          fingerprint: saved.fingerprint,
          offset: next,
          runId: saved.runId,
          descriptor: await digest(text),
        },
        saved.revision,
      )
      offset = next
    }
    function retry() {
      if (reviewed) set({ ...reviewed, offset, retry: true })
    }
    try {
      if (role) {
        let result
        if (managed && approval) {
          if (!offset && !reviewed?.restored && !reviewed?.retry)
            checkpoint.current!.runId = crypto.randomUUID()
          await mark(offset)
          while (offset < roles.length) {
            const unit = roles[offset]
            step(title(unit))
            result = await invoke(role, 'advance', signal, approval, unit)
            signal.throwIfAborted()
            if (result.error) break
            if (result.completed?.length !== 1 || result.completed[0] !== unit) throw Error()
            await mark(offset + 1)
          }
          if (offset === roles.length) {
            step(envelope ? u.running : reviewed?.transfer ? u.check : t.lookup)
            result = await invoke(
              role,
              envelope ? 'install' : 'resume',
              signal,
              approval,
              undefined,
              envelope,
            )
            signal.throwIfAborted()
            if (result.error === 'install' || result.error === 'setup') {
              install({ ...reviewed!, offset })
              report(result.error === 'setup' ? u.failed : '')
              return
            }
            if (!result.error && result.siteId) await mark(offset + 1)
          } else if (offset > roles.length) {
            step(u.connect)
            result = await invoke(role, 'reconnect', signal, approval)
          }
          if (!result.error && !result.siteId) throw Error()
          status = offset ? t.done + ' ' + roles.slice(0, offset).map(title).join(', ') + '. ' : ''
        } else result = await invoke(role, approval ? 'deploy' : 'review', signal, approval)
        signal.throwIfAborted()
        if (result.error) {
          if (!['stale', 'drift'].includes(result.error)) retry()
          const hints: Record<string, string> = {
            drift: t.drift,
            infrastructure: t.infra,
            database: t.database,
            media: t.database,
            install: t.retry,
            profile: t.profile,
            prepare: t.prepare,
            stale: t.stale,
            build: t.build,
            publish: t.publish,
            receipt: t.publish,
          }
          report(
            status +
              (result.current ? title(result.current) + ' · ' : '') +
              (hints[result.error] ?? t.failed),
          )
          return
        }
        if (result.siteId) id = result.siteId
        if (!approval) {
          if (!result.approval) throw Error()
          let restored = false
          if (managed) {
            const key = 'deploy-' + (await digest(JSON.stringify([project, accountId, origin])))
            const fingerprint = await digest(result.approval)
            const saved = await store.read(key)
            checkpoint.current = {
              key,
              fingerprint,
              revision: saved?.revision ?? null,
              runId: crypto.randomUUID(),
            }
            const value = saved?.value as
              { fingerprint: string; offset: number; runId: string } | undefined
            if (
              value?.fingerprint === fingerprint &&
              Number.isInteger(value.offset) &&
              validRun(value.runId) &&
              value.offset >= 0 &&
              value.offset <= roles.length + 1
            ) {
              checkpoint.current.runId = value.runId
              restored = true
              offset = value.offset
            } else if (saved) report(t.stale)
          }
          set({
            role,
            approval: result.approval,
            transfer: result.transfer,
            offset,
            restored,
          })
          return
        }
      }
      if (role === 'entries') {
        report(t.syncEntries + ' ✓')
        return
      }
      if (managed) step(u.connect)
      report(status + t.connect)
      const config = { url: origin, siteId: id }
      await broker.authorize(serviceBase(config))
      signal.throwIfAborted()
      const client = await connect(config, broker.request, signal, broker.transfer)
      try {
        const site = await client.readSite()
        if (site.id !== id) throw Error('site')
        await client.readManifest()
      } finally {
        client.close()
      }
      signal.throwIfAborted()
      if (disabled.current) throw Error('locked')
      await activate(config, !!pages && (role === 'all' || role === 'pages'))
      if (managed && checkpoint.current?.revision)
        await store.remove(checkpoint.current.key, checkpoint.current.revision).catch(() => {})
    } catch {
      retry()
      if (signal.aborted) report(t.publish)
      else report(status + (status || !role ? t.retry : t.failed))
    } finally {
      pending.current = undefined
      wait(false)
    }
  }
  return (
    <section className="grid gap-2 rounded border p-3 text-sm">
      <strong>{publish} · Cloudflare Workers</strong>
      {!busy && !plan && !installing && (resumePages || unfinished) && (
        <Button variant="outline" wrap disabled={locked} onClick={() => act(resumePages ? 'pages' : 'all')}>
          {[u.resume, resumePages ? 'Pages' : t.review].join(' · ')}
        </Button>
      )}
      <p className="break-all">
        {accountId} · {origin} · {siteId}
      </p>
      <div className="flex flex-wrap gap-2">
        <Advanced visible={roles.length === 1 && !target.domain}>
          {roles.map((role) => (
            <Button variant="outline" wrap key={role} disabled={locked || busy} onClick={() => act(role)}>
              {[t.review, title(role), '·', workers[role]].join(' ')}
            </Button>
          ))}
        </Advanced>
        {(roles.length > 1 || target.domain) && (
          <Button variant="primary" disabled={locked || busy} onClick={() => act('all')}>
            {t.review + ' ' + t.all + (pages ? ' + Pages' : '')}
          </Button>
        )}
        <Advanced>
          {pages && (
            <Button variant="outline" wrap disabled={locked || busy} onClick={() => act('pages')}>
              {t.connect + ' + Pages'}
            </Button>
          )}
          <Button variant="outline" wrap disabled={locked || busy} onClick={() => act(target.domain ? 'connect' : '')}>
            {t.connect}
          </Button>
        </Advanced>
      </div>
      {target.domain && (
        <>
          <p>{t.auto}</p>
          <Advanced>
            <Button variant="outline" wrap disabled={locked || busy} onClick={() => act('entries')}>
              {t.syncEntries}
            </Button>
            <FieldHistory t={t} disabled={locked || busy} call={historyCall} />
            <Button variant="outline" wrap disabled={locked || busy} onClick={() => act('migrate')}>
              {t.migrate}
            </Button>
          </Advanced>
        </>
      )}
      {plan && (
        <>
          <p>
            {plan.role === 'entries'
              ? t.syncEntries
              : ['pages', 'connect'].includes(plan.role)
                ? t.lookup
                : plan.role === 'migrate'
                  ? t.transfer
                  : t.confirm}{' '}
            {plan.approval.slice(0, 12)}
          </p>
          {target.domain && plan.role === 'all' && <p>{t.incremental}</p>}
          {plan.transfer && (
            <p>
              {t.schema} {plan.role === 'all' ? t.transfer : ''}
            </p>
          )}
          {pages && ['pages', 'all'].includes(plan.role) && (
            <p>
              {t.pages} · {pages} / main
            </p>
          )}
          <Button variant="primary" wrap disabled={locked || busy} onClick={() => act(plan.role, plan)}>
            {plan.retry
              ? u.retry
              : plan.restored
                ? u.resume
                : ['pages', 'connect', 'migrate', 'entries'].includes(plan.role)
                  ? t.proceed
                  : t.deploy +
                    ' ' +
                    title(plan.role) +
                    (pages && ['pages', 'all'].includes(plan.role) ? ' + Pages' : '')}
          </Button>
          {(plan.restored || plan.offset > 0) && (
            <>
              <p>
                {plan.offset ? t.done : t.review}{' '}
                {roles.slice(0, plan.offset).map(title).join(', ')}
              </p>
              <Button
                variant="primary" wrap
                disabled={locked || busy}
                onClick={() =>
                  act(plan.role, {
                    ...plan,
                    offset: 0,
                    restored: false,
                    retry: false,
                  })
                }
              >
                {u.start}
              </Button>
            </>
          )}
        </>
      )}
      {issues && issues.total > 0 && (
        <InlineMessage kind="alert">
          <strong>
            {issues.fields.some((i) => schemaKind(i.entry))
              ? t.schemaConflict
              : issues.fields.some((i) => i.field === '@delete')
                ? t.deletion
                : t.conflictTitle}{' '}
            · {issues.total}
          </strong>
          <p>{t.resolve}</p>
          <ul className="max-h-64 overflow-auto break-all">
            {issues.fields.map((issue) => {
              const { model, entry, field } = issue
              return (
                <li key={JSON.stringify([model, entry, field])}>
                  <span>{issueLabel(issue)}</span>
                  <Button variant="outline" wrap disabled={locked || busy} onClick={() => handleField(issue, 'review')}>
                    {schemaKind(entry)
                      ? t.compareSchema
                      : field === '@delete'
                        ? t.compareEntry
                        : t.compare}
                  </Button>
                </li>
              )
            })}
          </ul>
          {comparison && (
            <section className="grid min-w-0 gap-2">
              <strong>{issueLabel(comparison.issue)}</strong>
              {!comparison.values ? (
                <Button
                  variant="primary" wrap
                  disabled={locked || busy}
                  onClick={() => handleField(comparison.issue, 'compare')}
                >
                  {t.proceed} · {comparison.approval.slice(0, 12)}
                </Button>
              ) : conversion && direction ? (
                <section className="grid gap-2 min-w-0">
                  <strong>
                    {t.migrateTarget} · {direction === 'online' ? t.local : t.online} ·{' '}
                    {conversion.from} → {conversion.to}
                  </strong>
                  <p>
                    {t.needsInput} · {unresolved.length} / {conversion.items.length}
                  </p>
                  <div className="grid max-h-72 gap-3 overflow-auto">
                    {conversion.items.map((item) => (
                      <div key={item.id} className="grid min-w-0 gap-1 border-b pb-2 break-all">
                        <strong>{item.id}</strong>
                        <div>
                          {t.original} · {JSON.stringify(item.before)}
                        </div>
                        {item.needsInput ? (
                          <label>
                            {t.replacement}
                            <Textarea
                              disabled={locked || busy}
                              value={fixes[item.id] ?? ''}
                              onChange={(e) => replace({ ...fixes, [item.id]: e.target.value })}
                            />
                          </label>
                        ) : (
                          <div>
                            {t.converted} · {JSON.stringify(item.after)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <p>{conversion.blocked ? t.unsupportedConversion : t.backupNote}</p>
                  <Button
                    variant="outline" wrap
                    disabled={
                      locked ||
                      busy ||
                      conversion.blocked ||
                      unresolved.some((item) => !fixes[item.id]?.trim())
                    }
                    onClick={() => handleField(comparison.issue, 'resolve', direction)}
                  >
                    {t.convert}
                  </Button>
                  <Button
                    variant="outline" wrap
                    disabled={busy}
                    onClick={() => {
                      selectDirection(undefined)
                      replace({})
                      report('')
                    }}
                  >
                    {t.backToSchema}
                  </Button>
                </section>
              ) : (
                <>
                  <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
                    {(['local', 'online'] as const).map((side) => (
                      <div key={side} className="min-w-0">
                        <strong>{t[side]}</strong>
                        <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all">
                          {(structure || deletion) && comparison.values![side] === null
                            ? t.deleted
                            : JSON.stringify(comparison.values![side], null, 2)}
                        </pre>
                        <Button
                          variant="outline" wrap
                          disabled={locked || busy}
                          onClick={() =>
                            comparison.values?.migration
                              ? selectDirection(side)
                              : handleField(comparison.issue, 'resolve', side)
                          }
                        >
                          {comparison.values?.migration
                            ? t.previewConversion +
                              ' · ' +
                              (side === 'local' ? t.keepLocal : t.keepOnline)
                            : structure &&
                                (comparison.values!.local === null ||
                                  comparison.values!.online === null)
                              ? comparison.values![side] === null
                                ? t.removeSchema
                                : t.restoreSchema
                              : deletion
                                ? comparison.values![side] === null
                                  ? t.deleteEntry
                                  : t.restoreEntry
                                : side === 'local'
                                  ? t.keepLocal
                                  : t.keepOnline}
                        </Button>
                      </div>
                    ))}
                  </div>
                  {comparison.values?.migration ? null : structure ? (
                    <p>{t.schemaBlocked}</p>
                  ) : deletion ? (
                    <p>{t.blocked}</p>
                  ) : (
                    <>
                      {' '}
                      <label>
                        {t.manual}
                        {typeof comparison.values.local === 'string' &&
                        typeof comparison.values.online === 'string'
                          ? ''
                          : ' · JSON'}
                        <Textarea
                          disabled={locked || busy}
                          value={draft}
                          onChange={(e) => edit(e.target.value)}
                        />
                      </label>
                      <Button
                        variant="primary" wrap
                        disabled={locked || busy}
                        onClick={() => handleField(comparison.issue, 'resolve', 'manual')}
                      >
                        {t.apply}
                      </Button>
                    </>
                  )}
                </>
              )}
              <Button
                variant="outline" wrap
                disabled={busy}
                onClick={() => {
                  show(undefined)
                  selectDirection(undefined)
                  replace({})
                  edit('')
                }}
              >
                {t.close}
              </Button>
            </section>
          )}
          {issues.total > issues.fields.length && (
            <p>
              {issues.fields.length} / {issues.total}
            </p>
          )}
        </InlineMessage>
      )}
      {!!skipped.length && (
        <p>
          {t.unchanged} · {skipped.join(', ')}
        </p>
      )}
      {progress && <InlineMessage as="p" kind="status">{progress}</InlineMessage>}
      {installing && (
        <WebsiteForm
          key={installing.approval}
          host={target.domain!}
          name={raw.name ?? ''}
          locked={locked || busy}
          submit={async (envelope) => {
            if (envelope) {
              await act('all', installing, envelope)
              return {}
            }
            if (disabled.current) throw Error()
            return invoke('all', 'seal', new AbortController().signal, installing.approval)
          }}
        />
      )}
      {busy && (
        <>
          <LoadingState size="inline">{t.running}</LoadingState>
          <Button variant="outline" wrap onClick={() => pending.current?.abort()}>{u.stop}</Button>
        </>
      )}
      {message && <InlineMessage as="p" kind="status">{message}</InlineMessage>}
    </section>
  )
}
