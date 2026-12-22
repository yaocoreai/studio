import { MdxPreview } from './program'
import { ProjectOverlay } from './exchange'
import Preferences from './preferences'
import project from './ai-project'
import { Suspense, lazy } from 'react'
import { PanelsTopLeft } from 'lucide-react'
import { LoadingState } from '@studio/ui'
import board from './board'
import { Tasks } from './tasks'

const Canvas = lazy(() => import('./canvas'))
function CanvasView(props: React.ComponentProps<typeof Canvas>) {
  return <Suspense fallback={<LoadingState>Reading…</LoadingState>}><Canvas {...props} /></Suspense>
}

export default [
  { slot: 'settings.content', id: 'interactive-document', surface: 'settings', view: Preferences },
  {
    slot: 'settings.fields',
    category: 'interactive-document',
    id: 'documentEntry',
    title: "Project entry",
    default: '',
    type: 'string',
  },
  {
    slot: 'settings.fields',
    category: 'interactive-document',
    id: 'followDocumentLanguage',
    title: "Follow interface language",
    default: true,
  },
  {
    slot: 'settings.fields',
    category: 'interactive-document',
    id: 'boardFirst',
    title: "Open by default",
    default: false,
  },

  {
    slot: 'settings.fields',
    category: 'interactive-document',
    id: 'canvasDots',
    title: "Canvas grid",
    default: true,
  },
  {
    slot: 'settings.fields',
    category: 'interactive-document',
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
    surface: 'overlay',
    id: 'project-import',
    command: 'project.import',
    view: ProjectOverlay,
  },
  {
    slot: 'file.preview',
    id: 'mdx',
    match: { dir: false, extensions: ['.mdx'] },
    view: MdxPreview,
  },
  ...project,
  {
    slot: 'ai.content',
    id: 'canvas',
    order: -1,
    title: 'Canvas',
    glyph: 'PanelsTopLeft',
    icon: <PanelsTopLeft />,
    view: CanvasView,
  },
  ...board,
  { slot: 'project.templates', id: 'ai', title: "Interactive documents", suffix: '.ai' },
  { slot: 'dashboard.widgets', id: 'ai.tasks', title: "Open tasks", span: 4, order: 40, view: Tasks },
]
