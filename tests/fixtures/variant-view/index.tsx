import { Button } from '@studio/ui'
import { useState } from 'react'
import {
  returnViewResult,
  useResourceLink,
  definePlugin,
  ResourceView,
  useStudio,
  useData,
  type Item,
} from '@studio/sdk/react'

function Variants({ item }: { item: Item }) {
  const studio = useStudio()
  const [selected, select] = useState('first.md')
  const { data } = useData<Item[]>(
    (signal) => studio.api('list', { path: item.path }, signal),
    [item.path],
  )
  const files = data?.filter((f) => !f.dir && !f.guarded && !f.blocked && f.ext === '.md') ?? []
  const file = files.find((f) => f.name === selected)
  if (!file) return null
  const options = files.map((f) => ({ value: f.name, label: f.name }))
  return (
    <ResourceView
      key={file.path}
      container={item}
      item={{ ...file, readOnly: item.readOnly || file.readOnly }}
      presentation={{
        resource: item.path,
        title: item.name,
        instanceId: item.path,
        mode: 'page',
        selector: { label: 'Variant', value: selected, options },
      }}
      onSelectOption={select}
    />
  )
}
function Preview({ item }: { item: Item }) {
  const navigate = useResourceLink()
  return (
    <a
      href="../Outside.txt"
      onClick={(event) => {
        event.preventDefault()
        navigate(item.path, '../Outside.txt')
      }}
    >
      Open sibling from {item.name}
    </a>
  )
}
const match = { dir: true, extensions: ['.variants'] }
export default definePlugin([
  {
    slot: 'resource.views',
    id: 'variant-editor',
    role: 'editor',
    order: -50,
    match: { dir: false, extensions: ['.md'] },
    viewerCapabilities: { edit: true, embed: true, text: true },
    view: () => (
      <Button onClick={() => returnViewResult('return-to-preview')}>
        Return from variant editor
      </Button>
    ),
  },
  {
    slot: 'file.preview',
    id: 'custom-markdown',
    match: { dir: false, extensions: ['.md'] },
    view: Preview,
  },
  {
    slot: 'project.types',
    id: 'versions',
    match,
    presentation: 'package',
    search: { files: ['.md'] },
  },
  {
    slot: 'resource.views',
    id: 'reader',
    match,
    projectType: 'variant-view:versions',
    role: 'primary',
    viewerCapabilities: { preview: true, embed: true },
    title: 'Variants',
    view: Variants,
  },
])
