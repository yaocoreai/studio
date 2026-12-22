import { createContext, useContext, useState } from 'react'
import { resolveViewer, ResourceView, useData, useStudio, type Item } from '@studio/sdk'
import { Button, EmptyState, LoadingState, ErrorState } from '@studio/ui'

export const ProjectPreview = createContext(false)

// Resolve permissions and privacy metadata exactly as the project tree does.
export function EmbeddedFile({
  item,
  entry,
  windowed,
  destination,
}: {
  item: Item
  entry: string
  windowed?: boolean
  destination?: Item
}) {
  const s = useStudio()
  const preview = useContext(ProjectPreview)
  const [choice, choose] = useState<Item>()
  const [attempt, retry] = useState(0)
  const path = item.path + '/' + entry
  const { data, error } = useData(
    async (signal) => {
      if (entry.split('/').some((part) => !part || part === '.' || part === '..'))
        throw Error('Invalid path')
      const files: Item[] = await s.api(
        'list',
        {
          path: path.slice(0, path.lastIndexOf('/')),
        },
        signal,
      )
      const file = files.find((row) => row.path === path && !row.dir && !row.blocked)
      if (!file) throw Error('Cannot open project file')
      return file
    },
    [path, attempt, s.state['resourceRevision:' + path]],
  )
  if (error || data?.path !== path)
    return error ? (
      <ErrorState action={<Button onClick={() => retry((v) => v + 1)}>Retry</Button>}>
        {error}
      </ErrorState>
    ) : (
      <LoadingState>Reading…</LoadingState>
    )
  // Project layout permissions are independent of text editing permissions.
  const file: Item = {
    ...data,
    ...(destination?.path === path
      ? { fragment: destination.fragment, navigationId: destination.navigationId }
      : {}),
    ...(preview ? { readOnly: true } : {}),
    ...(choice?.path === path ? { viewer: choice.viewer, viewerOwner: choice.viewerOwner } : {}),
  }
  if (
    windowed &&
    !file.guarded &&
    !s.registry.get('file.afterRead', { item: file }).some((row) => row.view) &&
    resolveViewer(s, file).current?.inlineToolbar
  ) {
    file.toolbarInsets = { left: 26, right: 76 }
  }
  return (
    <div className="contents" data-inline-toolbar={file.toolbarInsets ? true : undefined}>
      <ResourceView onViewerChange={choose} key={JSON.stringify([path, preview])} item={file}>
        <EmptyState title={data.name}>No available extension</EmptyState>
      </ResourceView>
    </div>
  )
}
