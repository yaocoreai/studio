import { definePlugin, Slot } from '@studio/sdk/react'
import { Button } from '@studio/ui'
import { useState } from 'react'
function Bridge() {
  const [visible, set] = useState(true)
  return (
    <>
      <Button onClick={() => set(!visible)}>Toggle slots</Button>
      <div style={{ height: 240, display: 'flex' }}>
        {visible && <Slot name="bridge.actions" />}
      </div>
    </>
  )
}
export default definePlugin([{ slot: 'dashboard.widgets', id: 'bridge', view: Bridge }])
