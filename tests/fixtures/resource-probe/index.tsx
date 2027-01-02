import { useState } from 'react'
import { useExtensionActions, useAuthorization, useEncryption, pluginStorage, useStudio, definePlugin, useExtensionServices, useSlotMappings, useData } from '@studio/sdk/react'
import { Button, SchemaForm } from '@studio/ui'
import {studio as manifest} from './package.json'
function check(value: unknown, step: string) {
  if (!value) throw Error(step)
}
function Probe() {
  const actions = useExtensionActions()
  async function settings(pluginId: string) {
    try {
      const opened = await actions.run('layout.open-settings', { pluginId })
      report(pluginId + (opened ? ' opened' : ' rejected'))
    } catch (error) {
      report(String(error))
    }
  }
  const studio = useStudio()
  const auth = useAuthorization()
  const encryption = useEncryption()
  const api = useExtensionServices()
  const { rows } = useSlotMappings()
  const [value, set] = useState<Record<string, unknown>>({})
  const [status, report] = useState('Ready')
  const { data, error } = useData(
    async () =>
      JSON.parse(await api.call('explorer.get-create-schema', { type: 'resource-probe:note' })),
    [],
  )
  async function run() {
    try {
      report('Running')
      const prefs = pluginStorage(studio, 'config')
      const revision = await prefs.write('view', { compact: true }, null)
      check((await prefs.read('view'))?.revision === revision, 'storage version')
      const cache = pluginStorage(studio, 'cache')
      check(await cache.read('view') === null, 'storage isolation')
      const data = pluginStorage(studio, 'data')
      const imageRevision = await data.write('image', new Uint8Array([0, 255, 42]), null)
      const saved = await data.read('image')
      check(saved?.value instanceof Uint8Array && saved.value[1] === 255, 'binary storage')
      await data.remove('image', imageRevision)
      check(!(await data.list()).length, 'storage removal')
      const probe = 'Probe.cx'
      const resolved = await api.call('canvas.get-project', {
        project: probe,
      })
      check(
        resolved.title === 'Probe',
        'canvas title',
      )
      const type = 'resource-probe:note'
      check(
        (await api.call('explorer.list-creators', {})).some((r) => r.type === type),
        'creator',
      )
      check(
        rows.some((r) => r.slot === 'resource.types' && r.type === '.cx' && !r.ctx.item.dir),
        'file mapping',
      )
      check(
        rows.some((r) => r.slot === 'resource.types' && r.type === '.cx' && r.ctx.item.dir),
        'folder mapping',
      )
      const input = { type, path: 'Note.cx', values: JSON.stringify(value) }
      check((await api.call('explorer.preview-create', input)).files[0] === input.path, 'preview')
      let invalid = false
      try {
        await api.call('explorer.create-resource', {
          ...input,
          values: JSON.stringify({ ...value, detail: false }),
        })
      } catch (e) {
        invalid = String(e).includes('INVALID_INPUT')
      }
      check(invalid, 'hidden field injection')
      await api.call('explorer.create-resource', input)
      const md = rows.find((r) => r.type === '.md' && r.slot === 'resource.types')
      check(md?.preferred?.owner === manifest.id, 'creator preference')
      await api.call('explorer.create-resource', {
        path: 'ByDefault.md',
        dir: false,
        values: input.values,
      })
      const folder = await api.call('explorer.create-resource', { path: 'Folder.cx', dir: true })
      check(folder.files.includes('Folder.cx/index.json'), 'directory creation')
      check(
        (await api.call('explorer.resolve-resource', { path: 'Note.cx' })).some(
          (r) => r.type === type && !r.dir,
        ),
        'file resolution',
      )
      check(
        (await api.call('explorer.resolve-resource', { path: 'Folder.cx' })).some(
          (r) => r.type === 'canvas:canvas' && r.dir,
        ),
        'project resolution',
      )
      const project = 'Map.mindmap'
      await api.call('explorer.create-resource', { path: project, dir: true })
      const map = await api.call('files.get-mindmap', { project })
      const root = map.topics[0].id
      const a = await api.call('files.create-topic', {
        project,
        expectedRevision: map.revision,
        parentId: root,
        title: 'Alpha',
      })
      const b = await api.call('files.duplicate-topic', {
        project,
        expectedRevision: a.revision,
        id: a.ids[0],
      })
      const id = b.ids[0],
        parentId = a.ids[0]
      const c = await api.call('files.reorder-topics', {
        project,
        expectedRevision: b.revision,
        id: root,
        order: [id, parentId],
      })
      const d = await api.call('files.move-topic', {
        project,
        expectedRevision: c.revision,
        id,
        parentId,
      })
      const e = await api.call('files.update-topic', {
        project,
        expectedRevision: d.revision,
        id,
        title: 'Beta',
      })
      check(
        (await api.call('files.search-topics', { project, query: 'Beta' }))[0].parentId ===
          parentId,
        'move',
      )
      let denied = false
      try {
        await api.call('files.delete-topic', { project, id, expectedRevision: d.revision })
      } catch (err) {
        denied = String(err).includes('VERSION_CONFLICT')
      }
      check(denied, 'stale write')
      const f = await api.call('files.delete-topic', { project, id, expectedRevision: e.revision })
      await api.call('files.batch-topics', {
        project,
        expectedRevision: f.revision,
        operations: [{ op: 'update-topic', id: parentId, title: 'Final' }],
      })
      check(!(await api.canCall('files.get-topic')), 'undeclared service')
      let blocked = false
      try {
        await api.call('files.get-topic', { project, id: root })
      } catch (e) {
        blocked = String(e).includes('PERMISSION_DENIED')
      }
      check(blocked, 'undeclared call')
      await api.call('explorer.convert-resource', {
        path: 'ByDefault.md',
        target: 'ViaRouter.mindmap',
      })
      check(
        (await api.call('files.get-mindmap', { project: 'ViaRouter.mindmap' })).topics[0].title ===
          'Test',
        'automatic conversion',
      )
      for (const ext of ['mm', 'opml', 'xmind', 'md']) {
        const target = 'Output.' + ext
        await api.call('explorer.export-resource', { path: project, target })
        const copy = target + '.mindmap'
        await api.call('explorer.import-resource', { path: target, target: copy })
        check(
          (await api.call('files.get-mindmap', { project: copy })).topics[1].title === 'Final',
          ext,
        )
      }
      report('Verified')
    } catch (e) {
      report(String(e))
    }
  }
  return (
    <section>
      {data && <SchemaForm {...data} value={value} onChange={set} />}
      <Button onClick={run}>Run probe</Button>
      <Button onClick={async () => {
        try {
          if (!(await auth.request('encrypt'))) return report('Cancelled')
          const sealed = await encryption.encrypt(new Uint8Array([9,78]))
          check(!(await auth.status('encrypt')), 'grant reuse')
          check(await auth.request('decrypt'), 'decrypt approval')
          const plain = await encryption.decrypt(sealed)
          check(plain instanceof Uint8Array && plain[1] === 78, 'private data')
          report('Authorized')
        } catch(e) { report(String(e)) }
      }}>Grant probe</Button>
      <Button
        onClick={async () => {
          report('Inspecting')
          try {
            const project = 'Probe.cx'
            const entry = await api.call('canvas.get-project', { project })
            report(entry.title)
          } catch (e) {
            report(String(e))
          }
        }}
      >
        Inspect canvas
      </Button>
      {['resource-contract', 'language-de', 'theme-zinc', 'missing-plugin', 'sitenera', 'resource-probe'].map(id => (
        <Button key={id} variant="outline" onClick={() => settings(id)}>{'Settings for ' + id}</Button>
      ))}
      <output>{error || status}</output>
    </section>
  )
}
export default definePlugin(
  manifest.contributes.slots.map((row) => (row.render ? { ...row, view: Probe } : row)),
)
