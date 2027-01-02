import { lazy, Suspense, useContext } from 'react'
import { Controls, entry, suffix } from './shared'
import { GlyphBoxes as Boxes } from '@studio/ui'
import { definePlugin, type Item } from '@studio/sdk/react'
import { LoadingState } from '@studio/ui'

const Editor = lazy(() => import('./editor'))
const title = "Mind map"
const project = { dir: true, extensions: [suffix] }
const exchange = { dir: false, extensions: ['.xmind', '.mm', '.opml'] }
const external = { preview: true, edit: false, convert: true, export: true }

function Viewer({ item }: { item: Item }) {
  return (
    <Suspense fallback={<LoadingState>Reading…</LoadingState>}>
      <Editor key={item.path} item={item} />
    </Suspense>
  )
}
const icon = {
  surface: 'glyph',
  glyph: 'Boxes',
  view: ({ size }: { size: number }) => <Boxes size={size} color="var(--link)" />,
}

export default definePlugin([
  {
    slot: 'resource.converters',
    id: 'mindmap.import',
    title,
    match: { dir: false, extensions: [...exchange.extensions, '.md', '.markdown'] },
    converter: { targets: [suffix], operation: 'import', service: 'import-resource' },
  },
  {
    slot: 'resource.converters',
    id: 'mindmap.export',
    title,
    match: project,
    projectType: 'files:mindmap',
    converter: {
      targets: [...exchange.extensions, '.md'],
      operation: 'export',
      service: 'export-resource',
    },
  },
  {
    slot: 'resource.types',
    id: 'mindmap',
    title,
    match: project,
    create: {
      schema: {
        type: 'object',
        required: ['title'],
        properties: {
          title: { type: 'string', title: "Central topic", maxLength: 256 },
          layout: {
            type: 'string',
            title: "Layout",
            enum: ['right', 'left', 'both'],
            default: 'right',
          },
          line: {
            type: 'string',
            title: "Connections",
            enum: ['curve', 'rounded', 'straight'],
            default: 'curve',
          },
        },
      },
      uiSchema: {
        layout: { span: 1, labels: ["Right", "Left", "Both sides"] },
        line: { span: 1, labels: ["Bézier", "Rounded", "Straight"] },
        title: { defaultFrom: 'name' },
      },
      template: {
        [entry]: {
          id: { $generate: 'uuid' },
          title: { $field: 'title' },
          children: [],
          layout: { $field: 'layout' },
          line: { $field: 'line' },
        },
      },
    },
  },
  {
    slot: 'project.types',
    id: 'mindmap',
    match: project,
    identify: { allFiles: [entry] },
    template: { [entry]: { id: '$id', title: '$title', children: [] } },
  },
  { slot: 'project.templates', id: 'mindmap', title, suffix },
  { slot: 'project.icon', id: 'mindmap', match: project, ...icon },
  { slot: 'file.icon', id: 'mindmap.exchange', match: exchange, ...icon },
  {
    slot: 'resource.views',
    id: 'mindmap',
    title,
    match: project,
    projectType: 'files:mindmap',
    role: 'primary',
    order: -10,
    viewerCapabilities: { preview: true, edit: true, convert: false, export: true },
    view: Viewer,
  },
  {
    slot: 'resource.views',
    id: 'mindmap.exchange',
    title,
    match: exchange,
    role: 'primary',
    order: -20,
    inlineToolbar: true,
    viewerCapabilities: external,
    view: Viewer,
  },
  {
    slot: 'resource.views',
    id: 'mindmap.markdown',
    title,
    match: { dir: false, extensions: ['.md', '.markdown'] },
    role: 'alternative',
    order: 1100,
    inlineToolbar: true,
    viewerCapabilities: { ...external, convert: false },
    view: Viewer,
  },
  {
    slot: 'file.toolbar',
    id: 'mindmap.controls',
    condition: { kind: 'mindmap' },
    view: function MapTools() {
      return <>{useContext(Controls)}</>
    },
  },
])
