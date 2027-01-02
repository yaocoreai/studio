import { EmptyState, InlineMessage } from '@studio/ui'
import { ContentAccess } from './access'
import { ThemeWorkspace, type ThemeSnapshot } from './theme-workspace'
import labels from './languages/studio-delivery.json'
import { useState, useRef, useEffect } from 'react'
import { projectFiles, useExtensionServices, useStudio } from '@studio/sdk/react'
import { Button } from '@studio/ui'
import { createPagePayload } from '@sitenera/sdk'
import { deliveryCaller } from './studio-delivery'
import { useProcessLabels } from './process'
import { bytes } from './media'
import { encode, maxAsset, readSources } from './theme-source'
import { load } from './project'
import { hash } from './delivery'

export function LocalWeb({
  onDirty,
  project,
  revision,
  locked,
}: {
  onDirty: (dirty: boolean) => void
  project: string
  revision: string
  locked: boolean
}) {
  const studio = useStudio(),
    api = useExtensionServices(),
    t = useProcessLabels()
  const tView = labels[studio.config.language?.split('-')[0] as keyof typeof labels] ?? labels.en
  const [workspace, display] = useState<ThemeSnapshot>()
  const [editing, markEditing] = useState(false)
  const [frame, reload] = useState(0)
  const [saved, savedSource] = useState(0)
  const live = useRef({ approval: '', hash: '' })
  const [session] = useState(() => crypto.randomUUID())
  const invoke = deliveryCaller(api, session, project, revision)
  const [url, serve] = useState('')
  const [approval, review] = useState('')
  const [logs, show] = useState<string[]>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const active = useRef(false)
  const background = useRef<AbortController | null>(null)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => {
    const close = () => {
      pending.current?.abort()
      if (active.current) void invoke('close').catch(() => {})
    }
    const timer = setInterval(() => {
      if (active.current)
        void invoke('pulse')
          .then((r) => {
            if (!r.live && !pending.current) serve('')
          })
          .catch(() => {
            serve('')
            review('')
          })
    }, 12000)
    window.addEventListener('pagehide', close)
    return () => {
      clearInterval(timer)
      window.removeEventListener('pagehide', close)
      close()
    }
  }, [project, revision])
  useEffect(() => {
    if (!url || busy || locked) return
    let timer: number
    const schedule = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => void action('refresh'), 350)
    }
    const unwatch = projectFiles(studio, project).watch((rows) => {
      if (
        rows.some(
          (row) =>
            row.type === 'reset' || /\/(themes|pages|resources\/local)\//.test('/' + row.path),
        )
      )
        schedule()
    })
    const interval = window.setInterval(schedule, 5000)
    if (saved) schedule()
    return () => {
      clearTimeout(timer)
      clearInterval(interval)
      background.current?.abort()
      unwatch?.()
    }
  }, [url, busy, locked, saved, project, revision])
  async function action(op: string) {
    if (pending.current) {
      if (op === 'refresh' || pending.current !== background.current) return
      pending.current.abort()
    }
    const task = new AbortController(),
      signal = task.signal
    pending.current = task
    if (op !== 'refresh') wait(true)
    else background.current = task
    fail('')
    try {
      if (op === 'logs') {
        show((await invoke(op, signal)).logs ?? [])
        return
      }
      if (op === 'stop') {
        await invoke(op, signal)
        serve('')
        review('')
        return
      }
      const files = projectFiles(studio, project)
      const w = await load(files, signal)
      const siteId = 'local',
        themeId = w.theme,
        origin = w.origin
      const images = new Set<string>()
      const pages = w.routes.map(({ path }) => {
        const payload = { ...createPagePayload(w.resolved, path), siteId, themeId }
        for (const value of Object.values(payload.entry.fields)) {
          const asset = value as { reference?: string; id?: string } | null
          if (
            asset?.reference === 'asset.image' &&
            asset.id &&
            /^[a-z0-9-]+\.(png|jpe?g|webp|avif|gif)$/.test(asset.id) &&
            w.assetList.includes(asset.id)
          )
            images.add(asset.id)
        }
        const localFields: Record<string, string> = {}
        for (const t of w.targets) {
          if (
            t.module !== payload.module.key ||
            t.id !== payload.entry.id ||
            (t.scope && t.scope !== payload.locale.code)
          )
            continue
          const data = JSON.parse(w.docs.get(t.path)!.text)
          for (const f of t.fields) {
            const ref = payload.entry.fields[f.key] as { reference?: string; id?: string } | null
            if (
              !['status', 'seo'].includes(f.key) &&
              Object.hasOwn(data, f.key) &&
              data[f.key] === (ref?.reference === 'asset.image' ? ref.id : ref)
            )
              localFields[f.key] = t.scope ? 'locale' : 'entry'
          }
        }
        return { path, payload, localFields }
      })
      if (images.size) {
        const resolved = { ...w.resolved, media: new Map([...images].map((name) => [name, name])) }
        for (const row of pages)
          row.payload.refs.asset = createPagePayload(resolved, row.path).refs.asset
      }
      const manifest = await Promise.all(
        pages.map(async ({ path, payload }) => ({
          path,
          hash: await hash(JSON.stringify(payload)),
        })),
      )
      const version = await hash(
        JSON.stringify({
          siteId,
          revision: 1,
          themeId,
          hosts: [{ origin, manifest }],
          aliases: [],
        }),
      )
      const snapshot = {
        siteId,
        revision: 1,
        themeId,
        origin,
        pages,
        domains: [],
        aliases: [],
        version,
      }
      const revisions = new Map<string, string>()
      const sources = await readSources(
        project,
        files,
        undefined,
        'themes',
        themeId,
        signal,
        false,
        undefined,
        revisions,
      )
      let total = 0
      for (const name of images) {
        const key = 'public/media/' + name
        if (Object.hasOwn(sources, key)) throw Error('duplicate')
        const data = await bytes(project + '/resources/local/' + name, maxAsset, signal)
        total += data.length
        if (total > 24 * 1024 * 1024) throw Error('assetLimit')
        sources[key] = { base64: encode(data) }
      }
      // Staging an image must not invalidate the selection before its reference is saved.
      const references =
        JSON.stringify(pages) +
        Object.values(sources)
          .filter((s) => typeof s === 'string')
          .join('\n')
      const visible = Object.entries(sources).filter(
        ([name]) =>
          !/^assets\/selected-[a-f0-9]{64}\./.test(name) || references.includes('/' + name),
      )
      const signature = await hash(JSON.stringify([visible, version]))
      signal.throwIfAborted()
      if (op === 'refresh' && signature === live.current.hash) return
      display({ theme: themeId, sources, revisions })
      if (op === 'source') return
      const webunit = 'source/'
      active.current = true
      const result = await invoke(op, signal, {
        snapshot,
        sources,
        theme: themeId,
        source: 'themes',
        webunit,
        approval: op === 'refresh' ? live.current.approval : approval,
      })
      signal.throwIfAborted()
      if (op === 'review') review(result.previewId)
      else {
        if (
          !/^http:\/\/127\.0\.0\.1:\d+\/$/.test(result.url) ||
          new URL(result.url).origin === location.origin
        )
          throw Error()
        if (op !== 'refresh') live.current.approval = approval
        live.current.hash = signature
        reload((v) => v + 1)
        serve(result.url)
        review('')
        show(undefined)
      }
    } catch (e) {
      if (signal.aborted && op === 'refresh') return
      review('')
      fail(e instanceof Error && e.message === 'stale' ? t.stale : t.failed + ' ' + t.prepare)
    } finally {
      if (task === background.current) background.current = null
      if (pending.current === task) {
        pending.current = null
        wait(false)
      }
    }
  }
  return (
    <section className="grid gap-2 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <strong>Web</strong>
        <span>{url ? t.running : t.stopped}</span>
        <code>{url}</code>
        {url && /^http:\/\/127\.0\.0\.1:\d+\/$/.test(url) && (
          <Button variant="outline" asChild>
            <a href={url} target="_blank" rel="noopener noreferrer">
              {t.visit}
            </a>
          </Button>
        )}
        {!workspace && (
          <Button variant="outline" disabled={busy || locked} onClick={() => action('source')}>
            {tView.editSource}
          </Button>
        )}
        <Button variant="outline" disabled={busy || locked || editing} onClick={() => action('review')}>
          {url ? t.restart : t.start}
        </Button>
        {url && (
          <Button variant="outline" disabled={busy} onClick={() => action('stop')}>
            {t.stop}
          </Button>
        )}
        {active.current && (
          <Button variant="outline" disabled={busy} onClick={() => action('logs')}>
            {t.logs}
          </Button>
        )}
        {busy && <Button variant="outline" onClick={() => pending.current?.abort()}>{t.cancel}</Button>}
      </div>
      {approval && (
        <div className="grid gap-2 break-all">
          <p>
            {t.review} {tView.autoRun}
          </p>
          <code>Web · SHA-256 {approval}</code>
          <Button
            variant="primary"
            disabled={busy || locked || editing}
            onClick={() => action(url ? 'restart' : 'preview')}
          >
            {t.confirm}
          </Button>
          <Button variant="outline" onClick={() => review('')}>{t.cancel}</Button>
        </div>
      )}
      {url && (
        <ContentAccess delivery={session} project={project} revision={revision} disabled={locked} />
      )}
      {workspace && (
        <ThemeWorkspace
          onSelection={(pick) =>
            void invoke('select', undefined, pick).catch(() => {
              if (pick) fail(t.failed)
            })
          }
          files={projectFiles(studio, project)}
          snapshot={workspace}
          url={url}
          frame={frame}
          locked={locked || busy}
          onDirty={(value) => {
            markEditing(value)
            onDirty(value)
          }}
          changed={(next) => {
            display(next)
            review('')
            savedSource((v) => v + 1)
          }}
        />
      )}
      {error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>}
      {logs && (logs.length ? (
        <pre className="max-h-40 overflow-auto">{logs.join('\n')}</pre>
      ) : <EmptyState compact>{t.empty}</EmptyState>)}
    </section>
  )
}
