import { useState } from 'react'
import { useExtensionServices } from '@studio/sdk/react'
import { Button, Input } from '@studio/ui'
function Themes() {
  const api = useExtensionServices()
  const [project, setProject] = useState('store.shopify')
  const [theme, setTheme] = useState('dawn')
  const [message, notice] = useState('')
  async function preview(start: boolean) {
    try {
      const ok = await api.call('shopify.preview', { project, theme, start })
      notice(ok ? (start ? 'Process started' : 'Stop requested') : 'No active task')
    } catch {
      notice('Check the project, development script and permissions.')
    }
  }
  return (
    <section>
      <h2>Shopify · Local preview</h2>
      <Input aria-label="Project" value={project} onChange={(e) => setProject(e.target.value)} />
      <Input aria-label="Theme" value={theme} onChange={(e) => setTheme(e.target.value)} />
      <p>
        Only run scripts you trust. This runs npm run dev in {project}/themes/{theme}.
      </p>
      <Button onClick={() => preview(true)}>Run npm run dev</Button>
      <Button onClick={() => preview(false)}>Stop</Button>
      <p role="status">{message}</p>
    </section>
  )
}
export default [{ slot: 'layout.content', id: 'shopify', view: Themes }]
