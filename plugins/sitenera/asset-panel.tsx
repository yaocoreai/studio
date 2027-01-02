import { projectSync } from './sync'
import { mergeTheme } from '@sitenera/studio-runtime/sync'
import { useEffect, useState } from 'react'
import { copyText, useResources, useStudio, writeStream, type projectFiles } from '@studio/sdk/react'
import { Button, Checkbox, EmptyState, FilePicker, InlineMessage, LoadingState, ViewState } from '@studio/ui'
import type { ServiceClient } from '@sitenera/sdk/service'
import { bytes } from './media'
import { serviceBase, type RequestJSON, type Connection } from './remote'
import {
  assetPath,
  encode,
  maxAsset,
  readSources,
  segment,
  themeReader,
  type Sources,
} from './theme-source'
import type translations from './languages/studio-delivery.json'

type Labels = typeof translations.en
type Row = {
  name: string
  uri: string
  size: number
  hash: string
  replace: boolean
  state: 'not-downloaded' | 'not-uploaded' | 'online'
}
type Inventory = { rows: Row[]; version?: string; writable: boolean }
type Props = {
  project: string
  theme: string
  files: ReturnType<typeof projectFiles>
  client: ServiceClient
  config: Connection
  request: RequestJSON
  revision: string
  t: Labels
  enabled: boolean
  locked: boolean
  run: (name: string, fn: (signal: AbortSignal) => Promise<void>) => Promise<void>
  cancel: () => void
  reset: () => void
}
function decode(text: string) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
}
export async function digest(data: Uint8Array<ArrayBuffer>) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')
}
function unchanged(ok: unknown): asserts ok {
  if (!ok) throw Error('stale')
}
const format = (size: number) =>
  size < 1024
    ? size + ' B'
    : size < 1048576
      ? Math.ceil(size / 1024) + ' KiB'
      : (size / 1048576).toFixed(2) + ' MiB'
const previewTypes: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogg: 'audio/ogg',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
}
function Preview({ name, data, t }: { name: string; data: Uint8Array<ArrayBuffer>; t: Labels }) {
  const ext = name.split('.').pop()!.toLowerCase()
  const mime = previewTypes[ext]
  const [url, link] = useState('')
  const [font, family] = useState('')
  const [failed, fail] = useState(false)
  useEffect(() => {
    if (mime) {
      const src = URL.createObjectURL(new Blob([data], { type: mime }))
      link(src)
      return () => URL.revokeObjectURL(src)
    }
    if (!/^(woff2?|ttf|otf)$/.test(ext)) {
      fail(true)
      return
    }
    let disposed = false
    const face = new FontFace('Theme' + crypto.randomUUID(), data.buffer)
    void face.load().then(
      () => {
        if (disposed) return
        document.fonts.add(face)
        family(face.family)
      },
      () => {
        if (!disposed) fail(true)
      },
    )
    return () => {
      disposed = true
      document.fonts.delete(face)
    }
  }, [data, ext, mime])
  if (failed) return <ViewState kind="info" size="compact">{t.noPreview}</ViewState>
  if (font)
    return (
      <p className="text-3xl break-words" style={{ fontFamily: font }}>
        Aa Bb Cc · 0123456789
        <br />
        The quick brown fox jumps over the lazy dog.
      </p>
    )
  if (!url) return <LoadingState compact>{t.running}</LoadingState>
  const props = { src: url, onError: () => fail(true), className: 'max-h-72 max-w-full mx-auto' }
  if (mime.startsWith('image/')) return <img {...props} alt={name} />
  if (mime.startsWith('video/')) return <video {...props} controls />
  return <audio {...props} controls />
}

export async function createAsset(
  studio: ReturnType<typeof useStudio>,
  project: string,
  files: ReturnType<typeof projectFiles>,
  folder: string,
  verify: (s: AbortSignal) => Promise<void>,
  name: string,
  blob: Blob,
  hash: string,
  signal: AbortSignal,
) {
  const parts = (folder + name).split('/')
  let dir = ''
  for (const part of parts.slice(0, -1)) {
    const existing = (await files.list(dir, signal)).find((r) => r.name === part)
    dir = dir ? dir + '/' + part : part
    if (existing) unchanged(existing.dir && !existing.guarded && !existing.blocked)
    else {
      await verify(signal)
      await studio.api('save', { path: project + '/' + dir, directory: true, text: '' }, signal)
    }
  }
  await verify(signal)
  const result = await writeStream(project + '/' + folder + name, blob, '', signal)
  unchanged(
    result.sha256 === hash &&
      (await digest(await bytes(project + '/' + folder + name, maxAsset, signal))) === hash,
  )
}

export function AssetPanel({
  project,
  theme,
  files,
  client,
  config,
  request,
  revision,
  t,
  enabled,
  locked,
  run,
  cancel,
  reset,
}: Props) {
  const studio = useStudio()
  const resources = useResources()
  const [inventory, setInventory] = useState<Inventory>()
  const [selected, select] = useState<string[]>([])
  const [preview, show] = useState<{ name: string; data: Uint8Array<ArrayBuffer> }>()
  const [message, report] = useState('')
  const [queue, plan] = useState<Row[]>([])
  const [progress, track] = useState('')
  const [incoming, pick] = useState<File[]>([])
  const uploads = queue.filter((row) => row.state === 'not-uploaded')
  const eligible = (row: Row) =>
    row.state === 'not-downloaded' || (row.state === 'not-uploaded' && inventory?.writable)
  const available = inventory?.rows.filter(eligible) ?? []
  const folder = 'themes/' + theme + '/'
  useEffect(() => {
    if (locked) {
      show(undefined)
      plan([])
      select([])
      setInventory(undefined)
      pick([])
      cancel()
    }
  }, [locked])
  async function verify(signal: AbortSignal) {
    signal.throwIfAborted()
    unchanged(
      segment.test(theme) && (await files.read('project.json', signal)).revision === revision,
    )
  }
  async function inspect(signal: AbortSignal) {
    await verify(signal)
    const remote = themeReader(config, request, theme, signal)
    const first = (await resources.list({ project }, undefined, signal)).items[0]?.uri
    unchanged(first)
    const base = first.slice(0, first.lastIndexOf('/')) + '/' + folder
    const local =
      (await files.list('', signal)).some((r) => r.name === 'themes' && r.dir) &&
      (await files.list('themes', signal)).some((r) => r.name === theme && r.dir)
    const listed = await client.request<{ items: { id: string }[] }>('theme.list', {}, { signal })
    const index = listed.items.some((r) => r.id === theme) ? await remote.index() : undefined
    const disk: Sources = local
      ? await readSources(project, files, remote, 'themes', theme, signal, true)
      : {}
    const site: Sources = index
      ? await readSources(project, files, remote, 'remote-themes', theme, signal, true, index)
      : {}
    if (index) {
      const ledger = await projectSync(files, config, theme, disk, signal, true)
      await ledger.save(mergeTheme(disk, site, ledger.baseline).baseline, verify)
    }
    const rows: Row[] = []
    for (const name of [...new Set([...Object.keys(disk), ...Object.keys(site)])].sort()) {
      const left = disk[name],
        right = site[name]
      if (typeof left === 'string' || typeof right === 'string') throw Error('invalid')
      const data = decode((left ?? right).base64)
      rows.push({
        name,
        uri: base + name,
        hash: await digest(data),
        size: data.length,
        replace: !!right,
        state: !left ? 'not-downloaded' : left.base64 === right?.base64 ? 'online' : 'not-uploaded',
      })
    }
    signal.throwIfAborted()
    setInventory({ rows, version: index?.revision, writable: index?.readOnly === false })
    select([])
    plan([])
  }
  async function contents(row: Row, version: string | undefined, signal: AbortSignal) {
    await verify(signal)
    const data =
      row.state === 'not-downloaded'
        ? decode(await themeReader(config, request, theme, signal).asset(row.name, version!))
        : await bytes(project + '/' + folder + row.name, maxAsset, signal)
    unchanged((await digest(data)) === row.hash)
    return data
  }
  const create = (name: string, blob: Blob, hash: string, signal: AbortSignal) =>
    createAsset(studio, project, files, folder, verify, name, blob, hash, signal)
  async function upload(
    row: Row,
    data: Uint8Array<ArrayBuffer>,
    version: string,
    signal: AbortSignal,
  ) {
    const base = serviceBase(config)
    const fields = {
      siteId: config.siteId,
      themeId: theme,
      path: row.name,
      revision: version,
      ...(row.replace ? { replace: 'true' } : {}),
    }
    const filename = row.name.split('/').at(-1)!
    const address = base + 'cms-theme/native-source-file-upload'
    const upload = crypto.randomUUID()
    const size = data.length > 3 * 1024 * 1024 ? 128 * 1024 : data.length
    for (let offset = 0; offset < data.length; offset += size) {
      signal.throwIfAborted()
      const last = offset + size >= data.length
      if (last) await verify(signal)
      const chunk = encode(data.subarray(offset, offset + size))
      const part = size < data.length
      const body = JSON.stringify({
        fields,
        filename,
        ...(part ? { upload, offset, last, chunk, headers: {} } : { base64: chunk }),
      })
      const reply = await request(
        { base, address, method: part ? 'POST_FILE_PART' : 'POST_FILE', body },
        signal,
      )
      if (!last) {
        unchanged(reply.status === 202)
        continue
      }
      unchanged(reply.status === 200)
      const { data: saved, error } = JSON.parse(reply.text)
      unchanged(
        !error &&
          saved?.previousRevision === version &&
          saved.staged === true &&
          /^[a-f0-9]{64}$/.test(saved.revision),
      )
      const readback = await themeReader(config, request, theme, signal).asset(
        row.name,
        saved.revision,
      )
      unchanged(readback === encode(data))
      await contents(row, version, signal)
      return String(saved.revision)
    }
    throw Error('invalid')
  }
  function action(task: (signal: AbortSignal) => Promise<void>) {
    void run('assets', async (signal) => {
      report('')
      plan([])
      show(undefined)
      try {
        await task(signal)
      } catch (e) {
        if (!signal.aborted)
          report(e instanceof Error && e.message === 'assetLimit' ? t.assetLimit : t.recheck)
        else report(t.recheck)
        setInventory(undefined)
        select([])
      } finally {
        track('')
      }
    })
  }
  function sync(rows: Row[]) {
    if (!inventory?.version || !rows.length || !rows.every(eligible)) return
    const version = inventory.version
    action(async (signal) => {
      reset()
      let current = version
      let done = 0
      try {
        const index = await themeReader(config, request, theme, signal).index()
        unchanged(
          index.revision === version &&
            (!rows.some((r) => r.state === 'not-uploaded') || index.readOnly === false),
        )
        for (const row of rows) {
          track(done + 1 + ' / ' + rows.length + ' · ' + row.name)
          const data = await contents(row, current, signal)
          if (row.state === 'not-downloaded')
            await create(row.name, new Blob([data]), row.hash, signal)
          else current = await upload(row, data, current, signal)
          done++
        }
        await inspect(signal)
        report(t.completed + ' ' + done + ' / ' + rows.length)
      } catch {
        setInventory(undefined)
        select([])
        report(
          t.completed +
            ' ' +
            done +
            ' / ' +
            rows.length +
            ' · ' +
            (rows[done]?.name ?? '') +
            ' · ' +
            t.recheck,
        )
      }
    })
  }
  function addFiles() {
    action(async (signal) => {
      reset()
      const names = new Set(inventory?.rows.map((r) => r.name))
      for (const f of incoming) {
        const name = 'assets/' + f.name
        if (!segment.test(f.name) || !assetPath.test(name) || names.has(name))
          throw Error('invalid')
        if (!f.size || f.size > maxAsset) throw Error('assetLimit')
        names.add(name)
      }
      for (const f of incoming)
        await create(
          'assets/' + f.name,
          f,
          await digest(new Uint8Array(await f.arrayBuffer())),
          signal,
        )
      pick([])
      await inspect(signal)
    })
  }
  return (
    <div className="grid gap-2 min-w-0 rounded border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled={!enabled || !theme} onClick={() => action(inspect)}>
          {t.assets}
        </Button>
        {inventory && (
          <span className="text-xs">
            {inventory.rows.length} {t.files}
          </span>
        )}
      </div>
      {inventory && (
        <>
          <div className="flex gap-2 flex-wrap items-center">
            <FilePicker files={incoming} onChange={pick} />
            <Button variant="outline" disabled={!enabled || !incoming.length} onClick={addFiles}>
              {t.addFiles}
            </Button>
          </div>
          {!inventory.writable && <p className="text-xs">{t.readOnlyAssets}</p>}
          {!inventory.rows.length && <EmptyState compact>{t.emptyAssets}</EmptyState>}
          {!!available.length && (
            <div className="flex gap-2 flex-wrap items-center">
              <Checkbox
                label={t.selectAll}
                disabled={!enabled}
                checked={
                  selected.length === available.length
                    ? true
                    : selected.length
                      ? 'indeterminate'
                      : false
                }
                onCheckedChange={(value) => {
                  plan([])
                  select(value === true ? available.map((r) => r.name) : [])
                }}
              />
              <Button
                variant="outline"
                disabled={!enabled || !selected.length}
                onClick={() => plan(available.filter((r) => selected.includes(r.name)))}
              >
                {t.sync} ({selected.length})
              </Button>
            </div>
          )}
          <div className="grid gap-2 max-h-72 overflow-auto">
            {inventory.rows.map((row) => (
              <div
                key={row.uri}
                className="flex items-center flex-wrap gap-2 text-xs border-b py-1"
              >
                {eligible(row) && (
                  <Checkbox
                    label=""
                    aria-label={row.name}
                    disabled={!enabled}
                    checked={selected.includes(row.name)}
                    onCheckedChange={(v) => {
                      plan([])
                      select(
                        v === true
                          ? [...selected, row.name]
                          : selected.filter((n) => n !== row.name),
                      )
                    }}
                  />
                )}
                <code className="break-all flex-1 min-w-24">{row.name}</code>
                <span>{format(row.size)}</span>
                <span>{t[row.state]}</span>
                <Button
                  disabled={!enabled}
                  onClick={() =>
                    action(async (signal) =>
                      show({
                        name: row.name,
                        data: await contents(row, inventory.version, signal),
                      }),
                    )
                  }
                >
                  {t.assetPreview}
                </Button>
                {row.state === 'not-downloaded' && (
                  <Button disabled={!enabled} onClick={() => sync([row])}>
                    {t.download}
                  </Button>
                )}
                {row.state === 'not-uploaded' && (
                  <Button
                    disabled={!enabled || !inventory.writable}
                    onClick={() => (row.replace ? plan([row]) : sync([row]))}
                  >
                    {t.upload}
                  </Button>
                )}
                <Button
                  onClick={() =>
                    void copyText(row.uri).then(
                      () => studio.notice(t.copied, 'success'),
                      () => studio.notice(t.failed, 'error'),
                    )
                  }
                >
                  {t.copy}
                </Button>
              </div>
            ))}
          </div>
          {preview && (
            <div className="grid gap-2 min-w-0">
              <div className="flex justify-between items-center gap-2">
                <code className="break-all">{preview.name}</code>
                <Button variant="outline" onClick={() => show(undefined)}>{t.closePreview}</Button>
              </div>
              <Preview {...preview} t={t} />
            </div>
          )}
          {!!queue.length && (
            <div className="grid gap-2 rounded border p-2 text-sm">
              <p>
                {theme} · {t.download} {queue.length - uploads.length} · {t.upload} {uploads.length}{' '}
                · {t.replace} {uploads.filter((r) => r.replace).length}
              </p>
              <div className="max-h-36 overflow-auto">
                {queue.map((r) => (
                  <p key={r.uri} className="break-all">
                    {r.state === 'not-downloaded' ? t.download : r.replace ? t.replace : t.upload} ·{' '}
                    {r.name}
                  </p>
                ))}
              </div>
              <div className="flex gap-2">
                <Button variant="primary" disabled={!enabled} onClick={() => sync(queue)}>
                  {t.confirmSync}
                </Button>
                <Button variant="outline" disabled={!enabled} onClick={() => plan([])}>
                  {t.cancel}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
      {progress && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="break-all">{progress}</span>
          <Button variant="outline" onClick={cancel}>{t.cancel}</Button>
        </div>
      )}
      {message && <InlineMessage kind="status">{message}</InlineMessage>}
    </div>
  )
}
