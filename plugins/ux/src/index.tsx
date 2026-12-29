import { Player } from './player'
import { MdxPreview } from './program'
import { ProjectOverlay } from './exchange'
import Preferences from './preferences'
import project from './ai-project'
import { Suspense, lazy } from 'react'
import { PanelsTopLeft, Play } from 'lucide-react'
import { LoadingState } from '@studio/ui'
import board from './board'
import { Tasks } from './tasks'

const Canvas = lazy(() => import('./canvas'))
function CanvasView(props: React.ComponentProps<typeof Canvas>) {
  return (
    <Suspense fallback={<LoadingState>Reading…</LoadingState>}>
      <Canvas {...props} />
    </Suspense>
  )
}

export default [
  { slot: 'settings.content', id: 'ux', surface: 'settings', view: Preferences },
  {
    slot: 'settings.fields',
    category: 'ux',
    id: 'uxBoardFirst',
    title: 'Open by default',
    default: false,
  },

  {
    slot: 'settings.fields',
    category: 'ux',
    id: 'uxCanvasDots',
    title: 'Canvas grid',
    default: true,
  },
  {
    slot: 'settings.fields',
    category: 'ux',
    id: 'uxDotGap',
    title: 'Grid spacing',
    default: 24,
    min: 16,
    max: 48,
    type: 'number',
  },
  {
    slot: 'folder.menu',
    requiresWrite: true,
    order: -20,
    id: 'ux-import',
    title: 'Import UX',
    command: 'ux.import',
  },
  {
    slot: 'layout.overlay',
    acceptsUri: true,
    surface: 'overlay',
    id: 'ux-import',
    command: 'ux.import',
    view: ProjectOverlay,
  },
  {
    slot: 'file.preview',
    id: 'ux-mdx',
    order: 100,
    match: { dir: false, extensions: ['.mdx'] },
    view: MdxPreview,
  },
  ...project,
  {
    slot: 'ux.ai.content',
    id: 'canvas',
    order: -1,
    title: 'Canvas',
    glyph: 'PanelsTopLeft',
    icon: <PanelsTopLeft />,
    view: CanvasView,
  },
  ...board,
  {
    slot: 'ux.ai.content',
    id: 'play',
    title: 'Play',
    order: 1,
    glyph: 'Play',
    icon: <Play />,
    view: Player,
  },
  { slot: 'project.templates', id: 'ai', title: 'UX', suffix: '.ux' },
  { slot: 'dashboard.widgets', id: 'ux.tasks', title: 'UX', span: 6, order: 20, view: Tasks },
]
