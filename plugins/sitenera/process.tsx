import { EmptyState, InlineMessage } from '@studio/ui'
import { Advanced } from './advanced'
import { WebsiteForm } from './install'
import { useEffect, useState, useRef } from 'react'
import { useExtensionServices, useStudio } from '@studio/sdk/react'
import { Button } from '@studio/ui'
import labels from './languages/process.json'
export function useProcessLabels() {
  const studio = useStudio()
  return labels[studio.config.language?.split('-')[0] as keyof typeof labels] ?? labels.en
}
type Props = { project: string; revision: string; descriptor: string; locked: boolean }
type Role = 'web' | 'admin' | 'database'
type Rows = Partial<
  Record<
    Role,
    {
      state: 'running' | 'starting' | 'failed' | 'stopped' | 'ready'
      url?: string
      logs: string[]
      migrated?: boolean
      installation?: 'installed' | 'uninstalled'
      unavailable?: boolean
    }
  >
>
export function ProcessPanel(props: Props) {
  const raw = JSON.parse(props.descriptor)
  const roles: Role[] = []
  if (raw.service?.mode === 'local') roles.push('web')
  if (raw.admin?.mode === 'local' || (!raw.admin && raw.service?.mode === 'local'))
    roles.push('admin')
  return roles.length ? <Controls {...props} key={props.revision} roles={roles} /> : null
}
function Controls({ project, revision, locked, roles, descriptor }: Props & { roles: Role[] }) {
  const api = useExtensionServices(),
    t = useProcessLabels()
  const [session] = useState(() => crypto.randomUUID())
  const [rows, update] = useState<Rows>({})
  const [error, fail] = useState('')
  const [logs, view] = useState<Role>()
  const [plan, review] = useState<{ role: Role; approval: string; operation: string }>()
  const [busy, wait] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const active = useRef(false)
  const generation = useRef(0)
  const acting = useRef(false)
  async function call(operation: string, role?: Role, approval?: string, envelope?: string) {
    const signal = controller.current?.signal
    const result = JSON.parse(
      (await api.call(
        'sitenera.process',
        {
          project,
          revision,
          session,
          operation,
          ...(role && { role }),
          ...(envelope && { envelope }),
          ...(approval && { approval }),
        },
        operation === 'close' ? { timeout: 5000 } : { timeout: 0, signal },
      )) as string,
    )
    signal?.throwIfAborted()
    if (result.error) throw Error(result.error)
    return result
  }
  useEffect(() => {
    const task = new AbortController()
    controller.current = task
    const close = () => {
      task.abort()
      if (active.current) void call('close').catch(() => {})
    }
    let polling = false
    const timer = setInterval(async () => {
      if (!active.current || acting.current || polling || task.signal.aborted) return
      polling = true
      const current = generation.current
      try {
        const next = await call('status')
        if (current === generation.current) update(next)
      } catch {
        if (!task.signal.aborted && current === generation.current) {
          fail(t.failed)
          update({})
        }
      } finally {
        polling = false
      }
    }, 2000)
    window.addEventListener('pagehide', close)
    return () => {
      clearInterval(timer)
      window.removeEventListener('pagehide', close)
      close()
    }
  }, [])
  async function act(role: Role, operation: string, approval?: string) {
    if (acting.current) return
    acting.current = true
    generation.current++
    wait(true)
    fail('')
    review(undefined)
    try {
      if (operation === 'refresh') {
        update(await call('refresh'))
      } else if (!approval && operation !== 'stop') {
        const result = await call('review', role)
        review({ role, operation, approval: result.approval })
      } else {
        active.current = true
        await call(operation, role, approval)
        update(await call('status'))
      }
    } catch (error) {
      const code = error instanceof Error ? error.message : ''
      fail(
        code === 'environment' ||
          code === 'unsupported' ||
          code === 'busy' ||
          code === 'service' ||
          code === 'occupied' ||
          code === 'stale' ||
          code === 'prepare'
          ? t[code]
          : t.failed,
      )
    } finally {
      acting.current = false
      wait(false)
    }
  }
  const local = roles.includes('web')
  const db = rows.database
  const web = rows.web
  const site = web?.installation
  const initializing = db?.state === 'starting'
  const webActive = web?.state === 'running' || web?.state === 'starting'
  return (
    <section className="grid gap-3 border rounded-lg p-3 text-sm">
      <strong>{t.title}</strong>
      {local && (
        <div className="grid gap-1">
          <Advanced visible={initializing || db?.state === 'failed'}>
            <div className="flex flex-wrap items-center gap-2">
              <strong>SQLite</strong>
              <InlineMessage as="span" kind="status">
                {initializing
                  ? t.migrating
                  : web?.migrated || db?.state === 'ready'
                    ? t.ready
                    : db?.state === 'failed'
                      ? t.failed
                      : t.databaseHint}
              </InlineMessage>
              {!webActive && (
                <Button
                  variant="outline"
                  disabled={locked || busy || initializing}
                  onClick={() => act('database', 'start')}
                >
                  {t.initialize}
                </Button>
              )}
              {db && (
                <Button variant="outline" onClick={() => view(logs === 'database' ? undefined : 'database')}>
                  {t.logs}
                </Button>
              )}
            </div>
            <code className="break-all text-xs">
              source/apps/service/runtime/sqlite/default.sqlite
            </code>
            {logs === 'database' && (db?.logs.length ? (
              <pre className="max-h-40 overflow-auto">{db.logs.join('\n')}</pre>
            ) : <EmptyState compact>{t.empty}</EmptyState>)}
          </Advanced>
          {site && <InlineMessage as="p" kind="status">{t[site]}</InlineMessage>}
          {site === 'uninstalled' && web?.state === 'running' && (
            <WebsiteForm
              host="localhost"
              name={JSON.parse(descriptor).name ?? ''}
              locked={locked || busy}
              submit={async (envelope) => {
                const result = await call(envelope ? 'install' : 'seal', 'web', undefined, envelope)
                if (envelope) update(await call('refresh'))
                return result
              }}
            />
          )}
          {webActive && (
            <div className="flex items-center gap-2 flex-wrap">
              <Button variant="outline" disabled={busy || locked} onClick={() => act('web', 'refresh')}>
                {t.refresh}
              </Button>
              {rows.admin?.state === 'running' && (
                <span className="text-xs text-muted-foreground">{t.coupled}</span>
              )}
            </div>
          )}
          {web?.unavailable && <InlineMessage as="p" kind="alert">{t.unavailable}</InlineMessage>}
        </div>
      )}
      {roles.map((role) => {
        const state = rows[role]?.state ?? 'stopped'
        const running = state === 'running' || state === 'starting'
        return (
          <Advanced key={role} visible={role === 'web' || running}>
            <div className="flex flex-wrap items-center gap-2">
              <strong>{role === 'web' ? 'Web + Service' : 'Admin'}</strong>
              <InlineMessage as="span" kind="status">{t[state]}</InlineMessage>
              {rows[role]?.url && <code>{rows[role]?.url}</code>}
              <Button
                variant="outline"
                disabled={busy || locked || (role === 'web' ? initializing : local && !site)}
                onClick={() => act(role, running ? 'restart' : 'start')}
              >
                {running ? t.restart : t.start}
              </Button>
              {state === 'running' && !locked && role === 'web' && site === 'installed' && (
                <Button variant="outline" asChild>
                  <a href={rows.web?.url + '/'} target="_blank" rel="noopener noreferrer">
                    {t.visit}
                  </a>
                </Button>
              )}
              {state === 'running' &&
                !locked &&
                role === 'admin' &&
                (!local || site === 'installed') && (
                  <Button asChild variant="primary">
                    <a
                      href={rows.admin?.url + '/dashboard'}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t.manage}
                    </a>
                  </Button>
                )}
              {running && (
                <Button variant="outline" disabled={busy} onClick={() => act(role, 'stop')}>
                  {t.stop}
                </Button>
              )}
              <Advanced>
                <Button variant="outline" onClick={() => view(logs === role ? undefined : role)}>{t.logs}</Button>
                {logs === role && (rows[role]?.logs.length ? (
                  <pre className="w-full max-h-40 overflow-auto">{rows[role].logs.join('\n')}</pre>
                ) : <EmptyState compact>{t.empty}</EmptyState>)}
              </Advanced>
            </div>
          </Advanced>
        )
      })}
      {plan && (
        <div className="grid gap-2 break-all">
          <p>{plan.role === 'database' ? t.dbReview : t.review}</p>
          <code>
            {project}/source · {plan.role} · SHA-256 {plan.approval}
          </code>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={locked || busy}
              onClick={() => act(plan.role, plan.operation, plan.approval)}
            >
              {t.confirm}
            </Button>
            <Button variant="outline" onClick={() => review(undefined)}>{t.cancel}</Button>
          </div>
        </div>
      )}
      {error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>}
    </section>
  )
}
