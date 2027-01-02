import Preferences from './preferences'
import layout from './layout'
import settings from './settings'
import { lazy, Suspense } from 'react'
import { GlyphPalette as Palette } from '@studio/ui'
import { useLabels, Spinner } from '@studio/ui'

const Explorer = lazy(() => import('./ui-explorer'))
function Preview() {
  const t = useLabels()
  return (
    <Suspense fallback={<Spinner label={t('Loading')} />}>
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
