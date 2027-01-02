import { InlineMessage } from '@studio/ui'
import { useEffect, useRef, useState } from 'react'
import { useExtensionServices, useStudio } from '@studio/sdk/react'
import { Button, Input, Spinner } from '@studio/ui'
import translations from './languages/source.json'
import { officialSource, validateSource } from '@sitenera/studio-runtime/project'

export const initialRepo = { repository: officialSource, ref: '' }
type Repo = typeof initialRepo
function useLabels() {
  const studio = useStudio()
  return (
    translations[studio.config.language?.split('-')[0] as keyof typeof translations] ??
    translations.en
  )
}
export function Repository({
  value,
  set,
  disabled,
}: {
  value: Repo
  set: (v: Repo) => void
  disabled: boolean
}) {
  const t = useLabels()
  return (
    <>
      {(['repository', 'ref'] as const).map((k) => (
        <label key={k} className="grid gap-1">
          {t[k]}
          <Input
            disabled={disabled}
            value={value[k]}
            onChange={(e) => set({ ...value, [k]: e.target.value })}
          />
        </label>
      ))}
    </>
  )
}
type Plan = {
  state: 'missing' | 'install' | 'ready' | 'incomplete' | 'changed'
  runtime: boolean
  approval: string
  repository?: string
  ref?: string
}
export function SourcePanel({
  project,
  revision,
  locked,
  onReady,
}: {
  project: string
  revision: string
  locked: boolean
  onReady?: (path: string) => void
}) {
  const api = useExtensionServices(),
    studio = useStudio(),
    t = useLabels()
  const pending = useRef<AbortController | null>(null)
  const [plan, show] = useState<Plan>()
  const [repo, set] = useState(initialRepo)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  useEffect(() => {
    show(undefined)
    fail('')
    wait(false)
    return () => pending.current?.abort()
  }, [project, revision, locked])
  const changed =
    plan?.state === 'missing' &&
    (repo.repository !== plan.repository || repo.ref !== (plan.ref ?? ''))
  async function invoke(prepare = false) {
    const controller = new AbortController()
    pending.current = controller
    wait(true)
    fail('')
    try {
      const selected =
        plan?.state === 'missing'
          ? validateSource({
              repository: repo.repository,
              ref: repo.ref || undefined,
            })
          : {}
      const result = JSON.parse(
        (await api.call(
          'sitenera.source',
          {
            project,
            revision,
            operation: prepare ? 'prepare' : 'inspect',
            ...selected,
            ...(prepare && { approval: plan?.approval }),
          },
          { timeout: 0, signal: controller.signal },
        )) as string,
      )
      if (controller.signal.aborted) return
      if (result.error) throw Error(result.error)
      show(result)
      if (result.repository) set({ repository: result.repository, ref: result.ref ?? '' })
      if (result.state === 'ready' && result.runtime) onReady?.('source/')
    } catch (e) {
      if (controller.signal.aborted) return
      const code = e instanceof Error ? e.message : ''
      fail(code === 'git' ? t.git : code === 'npm' ? t.npm : code === 'stale' ? t.stale : t.failed)
      if (code === 'stale') show(undefined)
    } finally {
      if (!controller.signal.aborted) wait(false)
    }
  }
  const action = plan?.state === 'missing' || plan?.state === 'install'
  return (
    <section className="grid min-w-0 gap-2 rounded-lg border p-3 text-sm">
      <strong>source/</strong>
      {plan && (
        <InlineMessage as="p" kind="status">{plan.state === 'ready' && plan.runtime ? t.runtime : t[plan.state]}</InlineMessage>
      )}
      {plan?.state === 'missing' && <Repository value={repo} set={set} disabled={locked || busy} />}
      {error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>}
      {busy ? (
        <>
          <Spinner label={t.busy} />
          <Button
            variant="outline" wrap
            onClick={() => {
              pending.current?.abort()
              wait(false)
              show(undefined)
            }}
          >
            {t.cancel}
          </Button>
        </>
      ) : (
        <Button variant="outline" wrap disabled={locked} onClick={() => invoke(action && !changed)}>
          {!plan
            ? t.start
            : !action || changed
              ? t.review
              : plan.state === 'missing'
                ? t.clone
                : t.installNow}
        </Button>
      )}
    </section>
  )
}
