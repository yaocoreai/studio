import { ProjectOverlay } from './exchange'
import Preferences from './preferences'
import project from './project'
import { Suspense, lazy } from 'react'
import { GlyphPanelsTopLeft as PanelsTopLeft } from '@studio/ui'
import { LoadingState } from '@studio/ui'
import board from './board'
import { Tasks } from './tasks'

const Canvas = lazy(() => import('./canvas'))
function CanvasView(props: React.ComponentProps<typeof Canvas>) {
  return <Suspense fallback={<LoadingState>Reading…</LoadingState>}><Canvas key={props.item.path} {...props} /></Suspense>
}

export default [
  { slot: 'settings.content', id: 'canvas', surface: 'settings', view: Preferences },
  {
    slot: 'settings.fields',
    category: 'canvas',
    id: 'canvasDots',
    title: "Canvas grid",
    default: true,
  },
  {
    slot: 'settings.fields',
    category: 'canvas',
    id: 'dotGap',
    title: "Grid spacing",
    default: 24,
    min: 16,
    max: 48,
    type: 'number',
  },
  {
    slot: 'folder.menu',
    requiresWrite: true,
    order: -20,
    id: 'project-import',
    title: "Import project",
    command: 'project.import',
  },
  {
    slot: 'layout.overlay',
    acceptsUri: true,
    surface: 'overlay',
    id: 'project-import',
    command: 'project.import',
    view: ProjectOverlay,
  },
  ...project,
  {
    slot: 'canvas.content',
    id: 'canvas',
    order: -1,
    title: 'Canvas',
    glyph: 'PanelsTopLeft',
    icon: <PanelsTopLeft />,
    view: CanvasView,
  },
  ...board,
  { slot: 'project.templates', id: 'canvas', title: "Canvas", suffix: '.cx' },
  { slot: 'dashboard.widgets', id: 'canvas.tasks', title: "Open tasks", span: 12, order: 20, view: Tasks },
]
