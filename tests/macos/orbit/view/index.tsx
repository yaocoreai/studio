import { useEffect, useState } from 'react'
import { definePlugin, useStudio } from '@studio/sdk/react'
function Control() {
  const studio = useStudio()
  const [label, set] = useState('Connecting')
  useEffect(() => {
    void studio.api('clientRequest', { action: 'identify' }).then(({ name }) => {
      set(name)
      const theme = document.documentElement.dataset.themeId
      return studio.api('clientRequest', { action: 'mounted', name, theme })
    })
  }, [])
  return <strong>{label}</strong>
}
export default definePlugin([
  { slot: 'layout.client', surface: 'button', id: 'orbit-view', width: 150, view: Control },
])
