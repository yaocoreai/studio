import Preferences from './preferences'
import layout from './layout'
import settings from './settings'
import { lazy, Suspense } from 'react'
import { Palette } from 'lucide-react'
import { Spinner } from '@studio/ui'

const Explorer = lazy(() => import('./ui-explorer'))
function Preview() {
  return (
    <Suspense fallback={<Spinner label="Loading" />}>
      <Explorer />
    </Suspense>
  )
}

export default [
  { slot: 'settings.content', id: 'layout', surface: 'settings', view: Preferences },
  ...layout,
  ...settings,
  {
    slot: 'layout.navigation',
    id: 'ui-explorer',
    order: 20,
    title: "Components",
    glyph: 'Palette',
    icon: <Palette />,
  },
  { slot: 'layout.content', id: 'ui-explorer', view: Preview },
]
