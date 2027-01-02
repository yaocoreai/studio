import { ThemeWorkspace, type ThemeSnapshot } from './theme-workspace'
import { Advanced } from './advanced'
import { digest as deploymentDigest, pagesTicket, validRun } from './deployment'
import { useProcessLabels } from './process'
import { SourcePanel } from './source'
import { projectSync } from './sync'
import { mergeTheme } from '@sitenera/studio-runtime/sync'
import { useEffect, useRef, useState } from 'react'
import {
  writeStream,
  copyText,
  pluginStorage,
  projectFiles,
  useExtensionServices,
  useStudio,
} from '@studio/sdk/react'
import { Button, EmptyState, Input, InlineMessage, LoadingState, SelectField } from '@studio/ui'
import type { ServiceClient } from '@sitenera/sdk/service'
import { readSources, themeReader, type Sources } from './theme-source'
import { AssetPanel, createAsset, digest } from './asset-panel'
import type { RequestJSON } from './remote'
import translations from './languages/studio-delivery.json'

type Props = {
  session: string
  onDirty: (dirty: boolean) => void
  claimPages: () => boolean
  request: RequestJSON
  client: ServiceClient
  project: string
  files: ReturnType<typeof projectFiles>
  revision: string
  config: {
    url: string
    siteId: string
    ssgTheme?: string
    cloudflare?: import('./publish').Config['cloudflare']
  }
  locked: boolean
  remoteTheme: string
}
type Review = {
  fingerprint?: string
  previewId: string
  buildId: string
  pages: number
  files: number
  version: string
  origin: string
}
type Response = Review & {
  logs?: string[]
  chunk: string
  last: boolean
  url: string
  artifact: string
  live: boolean
  error?: string
}
export function StudioDelivery({
  session,
  onDirty,
  claimPages,
  request,
  client,
  project,
  files,
  revision,
  config,
  locked,
  remoteTheme,
}: Props) {
  const studio = useStudio()
  const api = useExtensionServices()
  const labelsRun = useProcessLabels()
  const [events, display] = useState<string[]>()

  const store = pluginStorage(studio, 'config')
  const lang = studio.config.language?.split('-')[0] as keyof typeof translations
  const t = translations[lang] ?? translations.en
  const cf = config.cloudflare
  const [options, set] = useState({
    webunit: '',
    theme: config.ssgTheme ?? '',
    source: 'themes',
    service: new URL(config.url).origin,
    account: cf?.accountId ?? '',
    project: cf?.pages?.project ?? '',
    branch: cf?.pages?.branch ?? '',
  })
  const [choices, choose] = useState<string[]>([])
  const [review, show] = useState<Review>()
  const [watching, watchPreview] = useState<Review>()
  const [live, serve] = useState('')
  const [frame, reload] = useState(0)
  const [artifact, build] = useState('')
  const [published, link] = useState('')
  const [confirm, ask] = useState(false)
  const [status, report] = useState('')
  const [busy, wait] = useState('')
  const [expanded, expand] = useState(true)
  const pending = useRef<AbortController | undefined>(undefined)
  const mounted = useRef(true)
  const active = useRef(false)
  const lastSources = useRef('')
  const fingerprint = async (sources: Sources) =>
    Array.from(
      new Uint8Array(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(sources))),
      ),
    ).join('.')
  const settings = useRef<{ key: string; revision: string | null } | undefined>(undefined)
  const touched = useRef(false)
  const [workspace, displaySource] = useState<ThemeSnapshot>()
  const [editing, markEditing] = useState(false)
  const [saved, savedSource] = useState(0)
  const enabled = !locked && !busy && !editing
  const run = async (operation: string, fn: (signal: AbortSignal) => Promise<void>) => {
    if (pending.current || locked) return
    const task = new AbortController()
    pending.current = task
    wait(operation)
    report('')
    ask(false)
    try {
      await fn(task.signal)
    } catch (e) {
      if (!mounted.current) return
      const code = e instanceof Error ? e.message : 'failed'
      if (['expired', 'stale'].includes(code)) {
        show(undefined)
        build('')
      }
      report(
        task.signal.aborted
          ? operation === 'deploy'
            ? t.unknown
            : t.cancelled
          : Object.hasOwn(t, code)
            ? t[code as keyof typeof t]
            : t.failed,
      )
    } finally {
      pending.current = undefined
      if (mounted.current) wait('')
    }
  }
  const invoke = deliveryCaller(api, session, project, revision)
  const close = () => {
    pending.current?.abort()
    if (active.current) void invoke('close').catch(() => {})
    active.current = false
  }
  useEffect(() => {
    mounted.current = true
    const pulse = window.setInterval(() => {
      if (active.current)
        void invoke('pulse')
          .then((r) => {
            if (!r.live && mounted.current) serve('')
          })
          .catch(() => {
            if (mounted.current && !pending.current) {
              active.current = false
              serve('')
              show(undefined)
              build('')
              report(t.expired)
            }
          })
    }, 12000)
    window.addEventListener('pagehide', close)
    return () => {
      sync.current = undefined
      mounted.current = false
      clearInterval(pulse)
      window.removeEventListener('pagehide', close)
      close()
    }
  }, [])
  useEffect(() => {
    if (!expanded) return
    let disposed = false
    void (async () => {
      const bytes = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(JSON.stringify([project, config.url, config.siteId])),
      )
      const key =
        'delivery-' +
        Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, '0')).join('')
      const localSource = (await files.list('')).some(
        (row) => row.name === 'source' && row.dir && !row.guarded && !row.blocked,
      )
      const saved = await store.read(key)
      if (disposed) return
      settings.current = { key, revision: saved?.revision ?? null }
      if (!touched.current && localSource) {
        set((prev) => ({ ...prev, webunit: 'source/' }))
      }
      if (!touched.current && saved?.value && typeof saved.value === 'object') {
        const data = saved.value as Record<string, unknown>
        set((prev) => ({
          ...prev,
          ...Object.fromEntries(
            Object.keys(prev)
              .filter((k) => typeof data[k] === 'string' && !(localSource && k === 'webunit'))
              .map((k) => [k, data[k]]),
          ),
        }))
      }
    })().catch(() => {
      if (!disposed) report(t.settingsFailed)
    })
    return () => {
      disposed = true
    }
  }, [expanded])
  const reset = () => {
    show(undefined)
    build('')
    ask(false)
    link('')
  }
  const change = (patch: Partial<typeof options>) => {
    touched.current = true
    if (Object.keys(patch).some((k) => ['theme', 'source', 'webunit', 'service'].includes(k))) {
      reset()
      displaySource(undefined)
      close()
      serve('')
    }
    set((prev) => ({ ...prev, ...patch }))
    ask(false)
    report('')
    link('')
  }
  const { theme, source, webunit, service, account, branch } = options
  const target = { account, project: options.project, branch }
  function load(source: string) {
    void run('themes', async (signal) => {
      const names =
        source === 'themes'
          ? (await files.list('themes', signal))
              .filter((row) => row.dir && !row.guarded && !row.blocked)
              .map((row) => row.name)
          : (
              await client.request<{ items: { id: string }[] }>('theme.list', {}, { signal })
            ).items.map((item) => item.id)
      if (!names.length) throw Error('invalid')
      choose(names)
      change({
        source,
        theme:
          source === 'remote-themes' && names.includes(remoteTheme)
            ? remoteTheme
            : names.includes(theme)
              ? theme
              : names[0],
      })
    })
  }
  const [assetEpoch, refreshAssets] = useState(0)
  const sync = useRef<{
    key: string
    version?: string
    site: Sources
  }>(undefined)
  const lastCMS = useRef('')
  async function deliverySources(signal: AbortSignal, { theme, source } = options) {
    const key = JSON.stringify([project, revision, config.url, config.siteId, theme])
    const previous = sync.current?.key === key ? sync.current : undefined
    const remote = themeReader(config, request, theme, signal)
    const exists =
      source === 'remote-themes' ||
      (await client.request<{ items: { id: string }[] }>('theme.list', {}, { signal })).items.some(
        (r) => r.id === theme,
      )
    const index = exists ? await remote.index() : undefined
    const site: Sources = !index
      ? {}
      : previous?.version === index.revision
        ? previous.site
        : await readSources(project, files, remote, 'remote-themes', theme, signal, false, index)
    const onDisk =
      source === 'themes' ||
      ((await files.list('', signal)).some((r) => r.name === 'themes' && r.dir) &&
        (await files.list('themes', signal)).some((r) => r.name === theme && r.dir))
    const revisions = new Map<string, string>()
    const local: Sources = onDisk
      ? await readSources(
          project,
          files,
          remote,
          'themes',
          theme,
          signal,
          false,
          undefined,
          revisions,
        )
      : {}
    const verify = async (s: AbortSignal) => {
      s.throwIfAborted()
      if ((await files.read('project.json', s)).revision !== revision) throw Error('stale')
    }
    const ledger = index ? await projectSync(files, config, theme, local, signal) : undefined
    const merged = mergeTheme(local, site, ledger?.baseline)
    if (!merged.sources['manifest.ts'] || Object.keys(merged.sources).length > 2048)
      throw Error('invalid')
    let total = 0
    for (const value of Object.values(merged.sources)) {
      if (typeof value !== 'string') total += atob(value.base64).length
      if (total > 24 * 1024 * 1024) throw Error('assetLimit')
    }
    for (const [name, value] of Object.entries(site)) {
      if (typeof value === 'string' || !name.startsWith('assets/') || Object.hasOwn(local, name))
        continue
      const data = Uint8Array.from(atob(value.base64), (c) => c.charCodeAt(0))
      await createAsset(
        studio,
        project,
        files,
        'themes/' + theme + '/',
        verify,
        name,
        new Blob([data]),
        await digest(data),
        signal,
      )
      merged.baseline.set(name, value.base64)
      refreshAssets((v) => v + 1)
    }
    signal.throwIfAborted()
    await ledger?.save(merged.baseline, verify)
    sync.current = { key, site, version: index?.revision }
    signal.throwIfAborted()
    const upstream = Object.keys(site).filter((name) => merged.states[name] === 'not-downloaded')
    displaySource({ theme, sources: merged.sources, revisions, remote: new Set(upstream) })
    return merged.sources
  }
  async function capture(signal: AbortSignal, selected = options) {
    const { webunit, theme, source, service } = selected
    if (
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(theme) ||
      (webunit !== 'source/' && !webunit.startsWith('/'))
    )
      throw Error('invalid')
    const sources = await deliverySources(signal, selected)
    const snapshot = await client.readStaticSnapshot({ signal })
    if (
      snapshot.siteId !== config.siteId ||
      (await files.read('project.json', signal)).revision !== revision
    )
      throw Error('stale')
    return { webunit, theme, source, service, sources, snapshot }
  }
  async function saveRelease(signal: AbortSignal) {
    const name = 'site-' + artifact.slice(0, 12) + '-' + crypto.randomUUID().slice(0, 8) + '.zip'
    const parts: ArrayBuffer[] = []
    for (let index = 0; ; index++) {
      const result = await invoke('archive', signal, { artifact, index })
      parts.push(Uint8Array.from(atob(result.chunk), (c) => c.charCodeAt(0)).buffer)
      if (result.last) break
    }
    await writeStream(
      project + '/' + name,
      new Blob(parts, { type: 'application/zip' }),
      '',
      signal,
    )
    report(t.exported + ' · ' + name)
  }
  // Only consume the in-memory publication request once, after CMS authorization.
  useEffect(() => {
    if (locked || busy) return
    const timer = setTimeout(() => {
      if (!claimPages()) return
      touched.current = true
      expand(true)
      void run('deploy', async (signal) => {
        report(t.review)
        const snapshot = await client.readStaticSnapshot({ signal })
        if (snapshot.origin !== config.url || snapshot.siteId !== config.siteId)
          throw Error('stale')
        const theme = config.ssgTheme || snapshot.themeId
        const local =
          (await files.list('', signal)).some((r) => r.name === 'themes' && r.dir) &&
          (await files.list('themes', signal)).some((r) => r.name === theme && r.dir)
        const selected = {
          ...options,
          theme,
          source: local ? 'themes' : 'remote-themes',
          service: config.url,
          webunit: 'source/',
          account: cf?.accountId ?? '',
          project: cf?.pages?.project ?? '',
          branch: cf?.pages?.branch ?? '',
        }
        set(selected)
        const target = {
          account: selected.account,
          project: selected.project,
          branch: selected.branch,
        }
        const input = await capture(signal, selected)
        active.current = true
        const doc = await files.read('project.json', signal)
        if (doc.revision !== revision) throw Error('stale')
        const ticket = await pagesTicket(store, project, doc.text)
        if (!ticket.runId || !ticket.revision) throw Error('stale')
        const reviewed = await invoke('review', signal, {
          ...input,
          ...(ticket.sending && { lookup: ticket.runId }),
        })
        const liveKey =
          'published-' +
          (await deploymentDigest(JSON.stringify([project, config.siteId, config.url, target])))
        const prior = await store.read(liveKey)
        const previous = prior?.value as { runId: string; fingerprint: string } | undefined
        if (prior && !validRun(previous?.runId)) throw Error('stale')
        const fingerprint = reviewed.fingerprint ?? reviewed.buildId
        async function remember(value = fingerprint) {
          if (!ticket.runId || !ticket.revision || !value) throw Error('stale')
          await store.write(
            liveKey,
            { runId: ticket.runId, fingerprint: value },
            prior?.revision ?? null,
          )
        }
        if (reviewed.url) {
          await remember(ticket.fingerprint ?? fingerprint)
          await store.remove(ticket.key, ticket.revision)
          if (ticket.fingerprint && ticket.fingerprint !== fingerprint) throw Error('stale')
          link(reviewed.url)
          report(t.submitted)
          return
        }
        if (previous && previous.fingerprint === fingerprint) {
          await store.remove(ticket.key, ticket.revision)
          report(t.unchanged)
          return
        }
        show(reviewed)
        const approval = reviewed.buildId
        report(t.build)
        const built = await invoke('build', signal, { ...input, approval })
        build(built.artifact)
        const fresh = await capture(signal, selected)
        report(t.deploy)
        const receipt = await store.write(
          ticket.key,
          { runId: ticket.runId, sending: true, fingerprint },
          ticket.revision,
        )
        signal.throwIfAborted()
        const published = await invoke('deploy', signal, {
          ...fresh,
          publication: ticket.runId,
          ...(previous && { previous: previous.runId }),
          approval,
          artifact: built.artifact,
          target,
        })
        await remember()
        await store.remove(ticket.key, receipt)
        link(published.url)
        report(t.submitted)
      })
    }, 0)
    return () => clearTimeout(timer)
  }, [locked, busy, claimPages])
  function action(operation: 'review' | 'preview' | 'restart' | 'build' | 'deploy') {
    void run(operation, async (signal) => {
      const input = await capture(signal)
      if (operation === 'review') active.current = true
      let selected = review?.version === input.snapshot.version ? artifact : ''
      if (operation === 'deploy' && !selected) {
        const result = await invoke('build', signal, {
          ...input,
          approval: review?.buildId,
        })
        signal.throwIfAborted()
        selected = result.artifact
        show(
          (prev) =>
            prev && { ...prev, version: result.version, pages: input.snapshot.pages.length },
        )
        build(selected)
        Object.assign(input, await capture(signal))
      }
      const result = await invoke(operation, signal, {
        ...input,
        approval:
          operation === 'restart'
            ? watching?.previewId
            : operation === 'preview'
              ? review?.previewId
              : review?.buildId,
        artifact: selected,
        target,
      })
      signal.throwIfAborted()
      if (operation === 'review') {
        if (!live) lastSources.current = await fingerprint(input.sources)
        if (review?.buildId !== result.buildId || review?.version !== result.version) {
          build('')
          link('')
        }
        show(result)
      } else if (operation === 'preview' || operation === 'restart') {
        // Astro requires same-origin subrequests. Only the separate loopback
        // preview server may retain its origin inside the sandbox.
        const origin = new URL(result.url)
        if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(result.url) || origin.origin === location.origin)
          throw Error('invalid')
        lastSources.current = await fingerprint(input.sources)
        lastCMS.current = input.snapshot.version
        watchPreview(operation === 'restart' ? watching : review)
        serve(result.url)
        reload((v) => v + 1)
      } else if (operation === 'build') {
        show(
          (prev) =>
            prev && { ...prev, version: result.version, pages: input.snapshot.pages.length },
        )
        build(result.artifact)
        link('')
        report(t.ready)
      } else {
        link(result.url)
        report(t.submitted)
      }
    })
  }
  useEffect(() => {
    if (!live || locked || busy || !watching) return
    const controller = new AbortController()
    const { signal } = controller
    let debounce: number | undefined
    let checking = false
    let queued = false
    const schedule = () => {
      clearTimeout(debounce)
      debounce = window.setTimeout(() => void checkFiles(), 300)
    }
    const checkFiles = async () => {
      if (signal.aborted) return
      if (checking) {
        queued = true
        return
      }
      checking = true
      let refreshing = false
      try {
        const sources = await deliverySources(signal)
        const hash = await fingerprint(sources)
        signal.throwIfAborted()
        const snapshot = await client.readStaticSnapshot({ signal })
        signal.throwIfAborted()
        if (hash === lastSources.current && snapshot.version === lastCMS.current) return
        refreshing = true
        const result = await invoke('refresh', signal, {
          webunit,
          theme,
          source,
          service,
          sources,
          snapshot,
          approval: watching.previewId,
        })
        signal.throwIfAborted()
        if (result.url !== live) throw Error('stale')
        if (lastSources.current !== hash) reset()
        else {
          show(
            (prev) => prev && { ...prev, version: snapshot.version, pages: snapshot.pages.length },
          )
          build('')
          link('')
          ask(false)
        }
        lastCMS.current = snapshot.version
        lastSources.current = hash
        reload((v) => v + 1)
        report(t.updated)
      } catch (e) {
        if (signal.aborted) return
        if (refreshing && e instanceof Error && e.message === 'stale') {
          watchPreview(undefined)
          reset()
          report(t.changed)
        } else report(t.failed)
      } finally {
        checking = false
        if (queued && !signal.aborted) {
          queued = false
          schedule()
        }
      }
    }
    const unwatch = files.watch((rows) => {
      if (
        rows.some(
          (r) => r.type === 'reset' || ('/' + r.path + '/').includes('/themes/' + theme + '/'),
        )
      )
        schedule()
    })
    schedule()
    window.addEventListener('focus', schedule)
    const poll = setInterval(() => void checkFiles(), 5000)
    return () => {
      controller.abort()
      clearTimeout(debounce)
      window.removeEventListener('focus', schedule)
      clearInterval(poll)
      unwatch?.()
    }
  }, [live, locked, busy, watching, saved])
  const field = (
    name: Exclude<keyof typeof options, 'source'>,
    label: string,
    placeholder = '',
  ) => (
    <label className="grid gap-1 min-w-0">
      <span className="text-xs">{label}</span>
      <Input
        disabled={!enabled}
        value={options[name]}
        placeholder={placeholder}
        onChange={(e) => change({ [name]: e.target.value })}
      />
    </label>
  )
  return (
    <section className="grid gap-3 rounded-lg border p-4 min-w-0">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="font-semibold">{t.title}</h2>
        <Button variant="outline" wrap disabled={!!busy || editing} onClick={() => expand(!expanded)}>
          {expanded ? t.hide : t.open}
        </Button>
      </div>
      {expanded && (
        <>
          <Advanced visible={!webunit}>
            <p>
              {labelsRun.remote} · {config.url}
            </p>
            <SourcePanel
              project={project}
              revision={revision}
              locked={!enabled || !!live}
              onReady={(path) => change({ webunit: path })}
            />
          </Advanced>
          <Advanced>
            <div
              className="grid gap-3"
              style={{
                gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,230px),1fr))',
              }}
            >
              {field('webunit', t.runtime, '/…/webunit')}
              {field('service', t.service, 'https://api.example.com')}
            </div>
          </Advanced>
          <div className="flex gap-2 flex-wrap">
            <Button variant="outline" wrap disabled={!enabled} onClick={() => load('themes')}>
              {t.local}
            </Button>
            <Button variant="outline" wrap disabled={!enabled} onClick={() => load('remote-themes')}>
              {t.remote}
            </Button>
          </div>
          {choices.length ? (
            <SelectField
              label={source === 'themes' ? t.local : t.remote}
              value={theme}
              items={choices.map((value) => ({ label: value, value }))}
              onValueChange={(value) => {
                if (enabled) change({ theme: value })
              }}
            />
          ) : (
            field('theme', source === 'themes' ? t.local : t.remote)
          )}
          {!workspace && theme && (
            <Button
              variant="outline" wrap
              disabled={!enabled}
              onClick={() =>
                void run('source', async (signal) => {
                  await deliverySources(signal)
                })
              }
            >
              {t.editSource}
            </Button>
          )}
          <AssetPanel
            key={JSON.stringify([project, theme, revision, assetEpoch])}
            {...{
              theme,
              client,
              files,
              project,
              config,
              request,
              revision,
              t,
              enabled,
              run,
              reset,
              locked,
            }}
            cancel={() => pending.current?.abort()}
          />
          <p className="text-xs opacity-80">{t.trust}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline" wrap
              disabled={!enabled || !theme || !webunit || !service}
              onClick={() => action('review')}
            >
              {t.review}
            </Button>
            <Button
              variant="primary"
              disabled={!enabled || !review}
              onClick={() => action('preview')}
            >
              {live ? t.refresh : t.preview}
            </Button>
            <Advanced>
              <Button variant="outline" wrap disabled={!enabled || !review} onClick={() => action('build')}>
                {t.build}
              </Button>
              {live && (
                <Button variant="outline" wrap disabled={!enabled || !watching} onClick={() => action('restart')}>
                  {labelsRun.restart}
                </Button>
              )}
              {(live || watching) && (
                <Button
                  variant="outline" wrap
                  disabled={!enabled}
                  onClick={() =>
                    void run('logs', async (signal) =>
                      display((await invoke('logs', signal)).logs ?? []),
                    )
                  }
                >
                  {labelsRun.logs}
                </Button>
              )}
            </Advanced>
            {live && (
              <Button
                variant="outline" wrap
                disabled={locked || !!busy}
                onClick={() =>
                  void run('stop', async (signal) => {
                    await invoke('stop', signal)
                    serve('')
                  })
                }
              >
                {t.stop}
              </Button>
            )}
          </div>
          <Advanced>
            {' '}
            {events && (events.length ? (
              <pre className="max-h-40 overflow-auto text-xs">{events.join('\n')}</pre>
            ) : <EmptyState compact>{labelsRun.empty}</EmptyState>)}
          </Advanced>
          {review && (
            <div className="grid gap-1 text-xs break-all">
              <strong>
                {review.origin} · {review.files} {t.files} · {review.pages} {t.pages}
              </strong>
              <Advanced>
                <code>CMS {review.version}</code>
                <code>SSR {review.previewId}</code>
                <code>SSG {review.buildId}</code>
              </Advanced>
            </div>
          )}
          {live && (
            <>
              <div className="flex gap-2 items-center flex-wrap">
                <code>{live}</code>
                <Button
                  onClick={() =>
                    void copyText(live).then(
                      () => studio.notice(t.copied, 'success'),
                      () => studio.notice(t.failed, 'error'),
                    )
                  }
                >
                  {t.copy}
                </Button>
              </div>
            </>
          )}
          {workspace && workspace.theme === theme && (
            <ThemeWorkspace
              onSelection={(pick) =>
                void invoke('select', undefined, pick).catch(() => {
                  if (pick) report(t.failed)
                })
              }
              key={theme}
              files={files}
              snapshot={workspace}
              url={live}
              frame={frame}
              locked={!!busy || locked}
              onDirty={(value) => {
                markEditing(value)
                onDirty(value)
              }}
              changed={(next) => {
                displaySource(next)
                reset()
                savedSource((v) => v + 1)
              }}
            />
          )}
          <Advanced>
            {' '}
            <h3 className="font-medium border-t pt-3">Cloudflare Pages</h3>
            <div
              className="grid gap-3"
              style={{
                gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,180px),1fr))',
              }}
            >
              {field('account', t.account)}
              {field('project', t.project)}
              {field('branch', t.branch)}
            </div>
            <p className="text-xs opacity-80">{t.auth}</p>
            {artifact && (
              <div className="grid gap-2">
                <code className="break-all text-xs">
                  {t.artifact} · {artifact}
                </code>
                <Button variant="outline" wrap disabled={!enabled} onClick={() => void run('archive', saveRelease)}>
                  {t.zip}
                </Button>
              </div>
            )}
          </Advanced>
          <div className="flex gap-2 flex-wrap">
            <Advanced>
              {' '}
              <Button
                variant="primary" wrap
                disabled={!enabled}
                onClick={() =>
                  void run('save', async () => {
                    if (
                      !settings.current ||
                      (webunit !== 'source/' && !webunit.startsWith('/')) ||
                      new URL(service).origin !== service ||
                      !service.startsWith('https://') ||
                      (account && !/^[a-f0-9]{32}$/.test(account)) ||
                      [options.project, branch, theme].some(
                        (v) => v && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v),
                      )
                    )
                      throw Error('settingsFailed')
                    settings.current.revision = await store.write(
                      settings.current.key,
                      options,
                      settings.current.revision,
                    )
                    studio.notice(t.saved, 'success')
                  })
                }
              >
                {t.save}
              </Button>
            </Advanced>
            {account && options.project && branch && (
              <Button
                variant="primary"
                disabled={
                  !enabled ||
                  !!published ||
                  !review ||
                  !account ||
                  !options.project ||
                  !branch ||
                  confirm
                }
                onClick={() => ask(true)}
              >
                {artifact || !review ? t.deploy : t.direct}
              </Button>
            )}
          </div>
          {confirm && (
            <div className="grid gap-2 rounded border p-3">
              <strong>
                {!artifact && t.build + ' → '}
                {t.warning}
              </strong>
              <code className="break-all">
                {account} / {options.project} / {branch}
              </code>
              <p>{service}</p>
              <div className="flex gap-2">
                <Button variant="outline" wrap onClick={() => ask(false)}>{t.cancel}</Button>
                <Button variant="primary" disabled={!enabled} onClick={() => action('deploy')}>
                  {t.confirm}
                </Button>
              </div>
            </div>
          )}
          {published && (
            <div className="flex gap-2 flex-wrap">
              <code className="break-all">{published}</code>
              <Button
                onClick={() =>
                  void copyText(published).then(
                    () => studio.notice(t.copied, 'success'),
                    () => studio.notice(t.failed, 'error'),
                  )
                }
              >
                {t.copy}
              </Button>
            </div>
          )}
          {busy && (
            <div className="flex gap-2 items-center">
              <LoadingState size="inline">{t.running}</LoadingState>
              <Button variant="outline" wrap onClick={() => pending.current?.abort()}>{t.cancel}</Button>
            </div>
          )}
          {status && <InlineMessage kind="status">{status}</InlineMessage>}
        </>
      )}
    </section>
  )
}

export function deliveryCaller(
  api: ReturnType<typeof useExtensionServices>,
  session: string,
  project: string,
  revision: string,
) {
  return invoke
  async function invoke(operation: string, signal?: AbortSignal, data?: unknown) {
    // Keep large themes below the host request limit without changing the shared transport.
    const size = 256 * 1024
    const input = data && JSON.stringify(data)
    if (operation !== 'part' && typeof input === 'string' && input.length > size) {
      if (input.length > 40 * 1024 * 1024) throw Error('assetLimit')
      const transfer = crypto.randomUUID()
      for (let offset = 0; offset < input.length; offset += size) {
        signal?.throwIfAborted()
        await invoke('part', signal, {
          transfer,
          offset,
          chunk: input.slice(offset, offset + size),
        })
      }
      data = { transfer, length: input.length }
    }
    const value = await api.call(
      'sitenera.delivery',
      {
        operation,
        session,
        project,
        revision,
        ...(data ? { data: JSON.stringify(data) } : {}),
      },
      signal ? { timeout: 0, signal } : { timeout: 10000 },
    )
    const result = JSON.parse(value as string) as Response
    if (result.error) throw Error(result.error)
    return result
  }
}
