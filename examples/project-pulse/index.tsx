import { useState } from 'react'
import {
  definePlugin,
  useExtensionServices,
  useExtensionEvent,
  useExtensionContext,
  useExtensionActions,
  useData,
} from '@studio/sdk'
import { Button } from '@studio/ui'
import manifest from './plugin.json'

function Project({ project }: { project: string }) {
  const api = useExtensionServices()
  const actions = useExtensionActions()
  const [version, bump] = useState(0)
  const [notice, setNotice] = useState('')
  useExtensionEvent(
    'interactive-document.board-changed',
    () => bump((n) => n + 1),
    () => setNotice('Refresh unavailable'),
    { project },
  )
  const { data, error } = useData(
    async (signal) => {
      const summary = await api.call(
        'interactive-document.get-board-summary',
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
    [project, version],
  )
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
    const result = await api.call('workspace.list-projects', {}, { signal })
    return result.projects.filter((p) => p.projectType === 'interactive-document:ai').slice(0, 5)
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
