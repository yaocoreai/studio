import { useState } from 'react'
import {
  definePlugin,
  useExtensionServices,
  useQuery,
  useExtensionContext,
  useExtensionActions,
  useData,
} from '@studio/sdk/react'
import { Button } from '@studio/ui'
import {studio as manifest} from './package.json'

function Project({ project }: { project: string }) {
  const api = useExtensionServices()
  const actions = useExtensionActions()
  const [notice, setNotice] = useState('')
  const { data, error } = useQuery({
    key: ['tasks', project],
    invalidateOn: [{ id: 'canvas.board-changed', input: { project } }],
    query: async signal => {
      const summary = await api.call(
        'canvas.get-board-summary',
        { project },
        { signal, version: 1 },
      )
      const safe = await api.call('privacy.redact-text', { text: project }, { signal })
      const headings = await api.call(
        'files.markdown-outline',
        { text: '# ' + safe.text },
        { signal },
      )
      return { ...summary, title: headings[0]?.title || safe.text }
    },
  })
  if (error) return <p>Board unavailable</p>
  if (!data) return null
  const text = data.title + ' · ' + data.completed + '/' + data.total
  return (
    <div>
      <Button
        onClick={() =>
          actions.run('layout.notify', { message: text }).then(
            (ok) => setNotice(ok ? 'Sent' : 'Unavailable'),
            () => setNotice('Unavailable'),
          )
        }
      >
        {text}
      </Button>{' '}
      {notice}
    </div>
  )
}
function Pulse() {
  const api = useExtensionServices()
  const theme = useExtensionContext('layout.theme')
  const { data, error } = useData(async (signal) => {
    const widgets = await api.call('dashboard.list-widgets', {}, { signal })
    if (!widgets.some((w) => w.owner === manifest.id)) return []
    const result = await api.call('explorer.list-projects', {}, { signal })
    return result.projects.filter((p) => p.projectType === 'canvas:canvas').slice(0, 5)
  }, [])
  return (
    <section data-theme={theme}>
      {error
        ? 'Projects unavailable'
        : data?.length === 0
          ? 'No projects'
          : data?.map((p) => <Project key={p.path} project={p.path} />)}
    </section>
  )
}
export default definePlugin([{ ...manifest.contributes.slots[0], view: Pulse }])
