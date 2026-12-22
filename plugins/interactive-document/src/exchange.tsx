import { usePublicAction } from '@studio/sdk'
import { Shadcn as UiKit } from '@studio/ui'
import { useState } from 'react'
import { type Item, useStudio, useCommand, pathJoin, projectArchive } from '@studio/sdk'
import { DialogActions, Input, Modal } from '@studio/ui'
import { BoardEditor, type BoardRequest } from './board'
import { ProjectSettings, useProjectStatus } from './details'
export function ProjectOverlay() {
  const { readonly } = useStudio()
  useProjectStatus()
  const [board, setBoard] = useState<BoardRequest>()
  usePublicAction('interactive-document.open-project-settings', ({ item }) =>
    item?.projectType === 'interactive-document:ai' ? show({ item, mode: 'settings' }) : false,
  )
  usePublicAction('interactive-document.open-export', ({ item }) =>
    item?.projectType === 'interactive-document:ai' ? show({ item, mode: 'export' }) : false,
  )
  usePublicAction('interactive-document.open-import', ({ item }) =>
    !readonly && item?.dir && !item.readOnly ? show({ item, mode: 'import' }) : false,
  )
  useCommand('project.editBoard', setBoard)
  const [dialog, show] = useState<{ item: Item; mode: 'settings' | 'import' | 'export' }>()
  useCommand('project.import', (item: Item) => show({ item, mode: 'import' }))
  useCommand('project.export', (item: Item) => show({ item, mode: 'export' }))
  useCommand('project.settings', (item: Item) => show({ item, mode: 'settings' }))
  if (board) return <BoardEditor request={board} close={() => setBoard(undefined)} />
  if (!dialog) return null
  const close = () => show(undefined)
  const { item, mode } = dialog
  if (mode === 'settings') return <ProjectSettings key={item.path} item={item} close={close} />
  return (
    <Exchange path={mode === 'export' ? item.path : undefined} folder={item.path} close={close} />
  )
}
function Exchange({ path, folder, close }: { path?: string; folder: string; close: () => void }) {
  const s = useStudio()
  const [file, choose] = useState<File>(),
    [name, type] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  async function run() {
    wait(true)
    fail('')
    try {
      if (path) {
        const response = await projectArchive(path)
        const a = document.createElement('a')
        a.href = URL.createObjectURL(await response.blob())
        a.download = path.split('/').pop() + '.zip'
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 30000)
      } else if (file) {
        const target = name.toLowerCase().endsWith('.ai') ? name : name + '.ai'
        if (!name.trim() || /[\\/]/.test(name)) throw Error("Enter a project name")
        const destination = pathJoin(folder, target)
        await projectArchive(destination, file)
        s.set('openRequest', {
          name: target,
          path: destination,
          dir: true,
          ext: '.ai',
          project: true,
        })
        s.navigate('workspace')
      }
      close()
    } catch (e: any) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  if (!path && s.readonly) return null
  const title = path ? "Export project" : "Import project"
  return (
    <Modal title={title} open onOpenChange={(v) => !v && !busy && close()}>
      <div className="p-4 grid gap-3">
        {path ? (
          <p>
            Check assets and external references before exporting. Hidden files (except the board), local credentials and dependency folders are skipped. The export is unencrypted.
          </p>
        ) : (
          <>
            <p>Only import trusted Studio document packages. Destination · {pathJoin(s.name, folder)}</p>
            <UiKit.Input
              type="file"
              onChange={(e) => {
                const f = e.target.files?.[0]
                choose(f)
                type(f?.name.replace(/\.zip$/i, '') || '')
              }}
            />
            <Input aria-label={"Project name"} value={name} onChange={(e) => type(e.target.value)} />
          </>
        )}
        {error && <small role="alert">{error}</small>}
        <DialogActions
          confirm={title}
          busy={busy}
          disabled={!path && !file}
          onCancel={close}
          onConfirm={run}
        />
      </div>
    </Modal>
  )
}
