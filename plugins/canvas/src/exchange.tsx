import { DialogForm, downloadFile } from '@studio/ui'
import {
  projectFiles,
  currentText,
  fromFileUri,
  useResources,
  useExtensionActions,
  usePublicAction,
} from '@studio/sdk/react'
import { InlineMessage, Shadcn as UiKit } from '@studio/ui'
import { useEffect, useState } from 'react'
import { type Item, useStudio, useCommand, pathJoin, projectArchive } from '@studio/sdk/react'
import { DialogActions, Input, Modal } from '@studio/ui'
import { BoardEditor, type BoardRequest } from './board'
import { ProjectSettings } from './details'
export function ProjectOverlay() {
  const { readonly, notice } = useStudio()
  const actions = useExtensionActions()
  const [board, setBoard] = useState<BoardRequest>()
  usePublicAction('canvas.open-project-settings', ({ item }) =>
    item?.projectType === 'canvas:canvas' ? show({ item, mode: 'settings' }) : false,
  )
  usePublicAction('canvas.open-export', ({ item }) =>
    item?.projectType === 'canvas:canvas' ? show({ item, mode: 'export' }) : false,
  )
  usePublicAction('canvas.open-import', ({ item }) =>
    !readonly && item?.dir && !item.readOnly ? show({ item, mode: 'import' }) : false,
  )
  useCommand('project.editBoard', setBoard)
  const [dialog, show] = useState<{ item: Item; mode: 'settings' | 'import' | 'export' }>()
  useCommand('project.import', (item: Item) => show({ item, mode: 'import' }))
  const [page, setPage] = useState<Item>()
  useCommand('project.page', (item: Item) => {
    if (item.projectType === 'canvas:canvas' && !item.readOnly && !readonly) setPage(item)
  })
  useCommand('project.export', (item: Item) => show({ item, mode: 'export' }))
  useCommand('project.settings', (item: Item) => show({ item, mode: 'settings' }))
  if (page) return <NewPage item={page} close={() => setPage(undefined)} />
  if (board) return <BoardEditor request={board} close={() => setBoard(undefined)} />
  if (!dialog) return null
  const close = () => show(undefined)
  const { item, mode } = dialog
  if (mode === 'settings') return <ProjectSettings key={item.path} item={item} close={close} />
  return (
    <Exchange path={mode === 'export' ? item.path : undefined} folder={item.path} close={close} />
  )
}
function NewPage({ item, close }: { item: Item; close: () => void }) {
  const studio = useStudio()
  const [name, rename] = useState('')
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  async function create() {
    const base = name.trim().replace(/\.mdx$/i, '')
    if (!base || /[\\/\r\n]/.test(base)) return fail(currentText('Enter name'))
    wait(true)
    try {
      await projectFiles(studio, item.path).save(
        base + '.mdx',
        '# ' + base.replace(/[<>\{\}]/g, '') + '\n',
      )
      studio.notice(currentText('File created'), 'success')
      close()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <DialogForm
      title={currentText('New page')}
      confirm="Create"
      busy={busy}
      error={error}
      onCancel={close}
      onSubmit={create}
    >
      <Input
        data-autofocus=""
        required
        aria-label={currentText('Name')}
        placeholder="index.mdx"
        value={name}
        onChange={(e) => rename(e.target.value)}
      />
    </DialogForm>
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
        downloadFile(await response.blob(), path.split('/').pop() + '.zip')
      } else if (file) {
        const target = name.toLowerCase().endsWith('.cx') ? name : name + '.cx'
        if (!name.trim() || /[\\/]/.test(name)) throw Error('Enter a project name')
        const destination = pathJoin(folder, target)
        await projectArchive(destination, file)
        s.set('openRequest', {
          name: target,
          path: destination,
          dir: true,
          ext: '.cx',
          project: true,
        })
        s.navigate('explorer')
      }
      close()
    } catch (e: any) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  if (!path && s.readonly) return null
  const title = path ? 'Export project' : 'Import project'
  return (
    <Modal title={title} open onOpenChange={(v) => !v && !busy && close()}>
      <div className="p-4 grid gap-3">
        {path ? (
          <p>
            Check assets and external references before exporting. Hidden files (except the board),
            local credentials and dependency folders are skipped. The export is unencrypted.
          </p>
        ) : (
          <>
            <p>
              Only import trusted Studio document packages. Destination · {pathJoin(s.name, folder)}
            </p>
            <UiKit.Input
              type="file"
              onChange={(e) => {
                const f = e.target.files?.[0]
                choose(f)
                type(f?.name.replace(/\.zip$/i, '') || '')
              }}
            />
            <Input
              aria-label={'Project name'}
              value={name}
              onChange={(e) => type(e.target.value)}
            />
          </>
        )}
        {error && (
          <InlineMessage as="small" kind="alert">
            {error}
          </InlineMessage>
        )}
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
