import { InlineMessage } from '@studio/ui'
import { useProcessLabels } from './process'
import { SourcePanel, Repository, initialRepo } from './source'
import { validateSource } from '@sitenera/studio-runtime/project'
import { useState } from 'react'
import { projectFiles, useStudio, writeStream } from '@studio/sdk/react'
import { Spinner, Button, Input, FilePicker, SelectField } from '@studio/ui'
import { projectModel, connectionDescriptor } from '@sitenera/studio-runtime/project'
import starter from './languages/site-starter.json'
import labels from './languages/setup.json'
import { unpack } from './portable'

const decoder = new TextDecoder('utf-8', { fatal: true })
const encode = (value: unknown) => JSON.stringify(value, null, 2) + '\n'
type Mode = 'create' | 'connect' | 'import' | 'open'
type Entry = string | Uint8Array
function check(value: unknown): asserts value {
  if (!value) throw Error('invalid')
}

async function importPlan(file: File, name: string) {
  check(file && file.size <= 128 * 1024 * 1024)
  const entries = new Map<string, Entry>()
  if (file.name.endsWith('.json')) {
    check(file.size <= 1024 * 1024)
    const raw = JSON.parse(await file.text())
    projectModel(raw)
    return { raw, entries }
  }
  const archive = unpack(new Uint8Array(await file.arrayBuffer()))
  const names = Object.keys(archive)
  const first = names[0]?.split('/')[0]
  const prefix = first && names.every((n) => n.startsWith(first + '/')) ? first + '/' : ''
  const descriptor = archive[prefix + 'project.json']
  const system = !descriptor && archive[prefix + 'package.json']
  check(descriptor || system)
  const raw = descriptor
    ? JSON.parse(decoder.decode(descriptor))
    : { version: 3, name, theme: 'linen' }
  const model = projectModel(raw)
  for (const key of names) {
    const path = (system ? 'source/' : '') + key.slice(prefix.length)
    if (path === 'project.json' || path === 'sync.json' || path === 'inventory.json') continue
    if (
      !/^(site\.json|manifest\.json|(themes|pages|data|resources|forms|seo|locales|source)\/.+)$/.test(
        path,
      )
    )
      continue
    if (/(^|\/)(\.|node_modules\/|dist\/|coverage\/|credentials[./])|\.(pem|key|p12)$/i.test(path))
      continue
    check(path.length < 512 && path.split('/').every((part) => part.length <= 200))
    const data = archive[key]
    entries.set(
      path,
      /\.(json|md|mdx|css|scss|html|astro|[cm]?[jt]sx?|svg|txt|ya?ml)$/i.test(path)
        ? decoder.decode(data)
        : data,
    )
  }
  if (entries.has('site.json') && model.mode === 'static') {
    check(entries.has('manifest.json') && entries.has('themes/' + model.theme + '/settings.json'))
  }
  return { raw, entries }
}

export function Setup({
  root,
  revision,
  locked,
  done,
  descriptor,
}: {
  root: string
  revision: string
  locked: boolean
  done: () => void
  descriptor: string
}) {
  const studio = useStudio()
  const t = labels[studio.config.language?.split('-')[0] as keyof typeof labels] ?? labels.en
  const original = JSON.parse(descriptor)
  const model = projectModel(original)
  const suggested =
    root
      .split('/')
      .at(-1)
      ?.replace(/\.sitenera$/i, '') || 'Website'
  const [mode, select] = useState<Mode | undefined>(model.mode === 'static' ? 'open' : undefined)
  const [name, setName] = useState(original.name ?? suggested)
  const [url, setUrl] = useState(original.service?.url ?? original.site?.url ?? '')
  const [id, setId] = useState(original.site?.id ?? original.service?.siteId ?? '')
  const [selected, pick] = useState<File[]>([])
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const labelsRun = useProcessLabels()
  const [stack, choose] = useState('static')
  const [git, toggle] = useState(false)
  const [repo, setRepo] = useState(initialRepo)
  const disabled = locked || busy || !revision
  async function submit() {
    if (disabled || !mode) return
    wait(true)
    fail('')
    const files = projectFiles(studio, root)
    try {
      const verify = async () => check((await files.read('project.json')).revision === revision)
      await verify()
      let raw = original
      let entries = new Map<string, Entry>()
      if (mode === 'create') {
        raw = {
          ...original,
          version: 3,
          name: name.trim(),
          theme: 'linen',
          render: 'ssg',
          content: 'local',
          ...(stack !== 'static' && { service: { mode: 'local' } }),
          ...(stack === 'admin' && { admin: { mode: 'local' } }),
        }
        delete raw.mode
      } else if (mode === 'connect') {
        const address = new URL(url.trim())
        check(address.href === address.origin + '/')
        raw = connectionDescriptor(original, address.origin, id.trim())
      } else if (mode === 'import' && git) {
        raw = {
          version: 3,
          name: suggested,
          theme: 'linen',
          source: validateSource({
            repository: repo.repository,
            ref: repo.ref || undefined,
          }),
        }
      } else if (mode === 'import') {
        check(selected.length === 1)
        const plan = await importPlan(selected[0], suggested)
        raw = plan.raw
        entries = plan.entries
      } else {
        check(model.mode === 'static')
        for (const [path, source] of Object.entries(starter)) {
          if (path === 'project.json') continue
          const target = path.replace(/^themes\/linen\//, 'themes/' + model.theme + '/')
          entries.set(
            target,
            path === 'site.json'
              ? encode({
                  ...JSON.parse(source),
                  title: name,
                  origin: original.site?.url ?? 'https://example.com',
                })
              : source,
          )
        }
      }
      projectModel(raw)
      const folders = new Set<string>()
      const pending = new Map<string, Entry>()
      // Validate the complete destination tree before creating the first file.
      const lists = new Map<string, Awaited<ReturnType<typeof files.list>>>()
      const missing = new Set<string>()
      for (const [path, value] of entries) {
        let folder = ''
        const parts = path.split('/')
        for (const [i, part] of parts.entries()) {
          if (!lists.has(folder))
            lists.set(folder, missing.has(folder) ? [] : await files.list(folder))
          const item = lists.get(folder)!.find((x) => x.name.toLowerCase() === part.toLowerCase())
          if (item && (item.name !== part || item.guarded || item.blocked)) throw Error('conflict')
          folder = folder ? folder + '/' + part : part
          if (i < parts.length - 1) {
            if (item && !item.dir) throw Error('conflict')
            if (!item) {
              folders.add(folder)
              missing.add(folder)
            }
          } else if (item) {
            if (item.dir || typeof value !== 'string' || (await files.read(path)).text !== value)
              throw Error('conflict')
          } else pending.set(path, value)
        }
      }
      if ([...folders].some((f) => entries.has(f))) throw Error('conflict')
      await verify()
      for (const folder of folders) await projectFiles(studio, root + '/' + folder).create({})
      for (const [path, value] of pending) {
        if (typeof value === 'string') {
          const saved = await files.save(path, value)
          check(!saved.protectedFields && (saved.text === undefined || saved.text === value))
        } else await writeStream(root + '/' + path, new Blob([new Uint8Array(value)]), '')
      }
      await verify()
      if (mode !== 'open') await files.save('project.json', encode(raw), revision)
      done()
    } catch (e) {
      fail(e instanceof Error && e.message === 'conflict' ? t.conflict : t.error)
    } finally {
      wait(false)
    }
  }
  return (
    <main className="h-full overflow-auto p-6">
      <div className="mx-auto grid max-w-xl gap-5 py-8">
        <header className="grid gap-2">
          <small className="text-muted-foreground">SITENERA</small>
          <h1 className="text-2xl font-semibold break-words">
            {mode === 'open' ? name : mode ? t[mode] : t.title}
          </h1>
        </header>
        {!mode &&
          (['create', 'connect', 'import'] as const).map((k) => (
            <div key={k} className="grid gap-2 rounded-lg border p-4">
              <Button variant="outline" wrap disabled={disabled} onClick={() => select(k)}>
                {t[k]}
              </Button>
              <p className="text-sm text-muted-foreground">
                {
                  t[
                    (
                      {
                        create: 'createHint',
                        connect: 'connectHint',
                        import: 'importHint',
                      } as const
                    )[k]
                  ]
                }
              </p>
            </div>
          ))}
        {mode === 'create' && (
          <>
            <SelectField
              label={labelsRun.title}
              value={stack}
              items={[
                { value: 'static', label: labelsRun.static },
                { value: 'web', label: 'Web + Service' },
                { value: 'admin', label: 'Web + Service + Admin' },
              ]}
              onValueChange={choose}
            />
            <label className="grid gap-2">
              {t.name}
              <Input disabled={disabled} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          </>
        )}
        {mode === 'connect' && (
          <>
            <label className="grid gap-2">
              {t.url}
              <Input
                disabled={disabled}
                placeholder="https://cms.example.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </label>
            <label className="grid gap-2">
              {t.id}
              <Input disabled={disabled} value={id} onChange={(e) => setId(e.target.value)} />
            </label>
            <p className="text-sm text-muted-foreground">{t.auth}</p>
          </>
        )}
        {mode === 'import' && (
          <>
            <Button variant="outline" wrap disabled={disabled} onClick={() => toggle(!git)}>
              {git ? 'ZIP / JSON' : 'Git'}
            </Button>
            {git ? (
              <Repository value={repo} set={setRepo} disabled={disabled} />
            ) : (
              <>
                <p>{t.archive}</p>
                <FilePicker files={selected} onChange={pick} />
              </>
            )}
          </>
        )}
        {mode === 'open' && (
          <>
            <p>{t.ready}</p>
            <SourcePanel project={root} revision={revision} locked={disabled} />
          </>
        )}
        {locked && <p>{t.readonly}</p>}
        {error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>}
        {mode && (
          <div className="flex flex-wrap gap-2">
            {mode !== 'open' && (
              <Button
                variant="outline" wrap
                disabled={busy}
                onClick={() => {
                  select(undefined)
                  fail('')
                }}
              >
                {t.back}
              </Button>
            )}
            <Button
              variant="primary"
              disabled={
                disabled ||
                (mode === 'create' && !name.trim()) ||
                (mode === 'connect' && (!id.trim() || !url.trim())) ||
                (mode === 'import' && !git && selected.length !== 1)
              }
              onClick={submit}
            >
              {busy ? <Spinner label={t.busy} /> : mode === 'open' ? t.open : t.continue}
            </Button>
          </div>
        )}
      </div>
    </main>
  )
}
