import { HotspotHost } from './hotspot-dialog'
import {blankPage} from './page'
import { ResourceProperties, DialogForm, downloadFile } from '@studio/ui'
import {
  projectFiles,
  currentText,
  fromFileUri,
  useResources,
  useExtensionActions,
  usePublicAction,
} from '@studio/sdk'
import { InlineMessage, Shadcn as UiKit } from '@studio/ui'
import { useEffect, useState } from 'react'
import { type Item, useStudio, useCommand, pathJoin, projectArchive } from '@studio/sdk'
import { DialogActions, Input, Modal } from '@studio/ui'
import { BoardEditor, type BoardRequest } from './board'
import { ProjectSettings, useProjectStatus } from './details'
export function ProjectOverlay() {
  const [properties, inspect] = useState<Item>()
  useCommand('ux.properties', inspect)
  return <>
    <HotspotHost />
    {properties && <ResourceProperties item={properties} close={() => inspect(undefined)} />}
    <ProjectDialogs />
  </>
}
function ProjectDialogs() {
  const { readonly, notice } = useStudio()
  const actions = useExtensionActions()
  const resources = useResources()
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    resources
      .initialUri(signal)
      .then((uri) => {
        if (!uri || signal.aborted || !uri.startsWith('studio://ux/')) return
        const path = fromFileUri(uri.replace('studio://ux/', 'studio://file/'))
        if (!/\.ux(?:\/.*\.mdx)?$/i.test(path)) throw Error('INVALID_URI')
        return actions.run('explorer.open-resource', { path }, { signal })
      })
      .catch((e) => {
        if (!signal.aborted) notice(e.message, 'error')
      })
    return () => controller.abort()
  }, [])
  useProjectStatus()
  const [board, setBoard] = useState<BoardRequest>()
  usePublicAction('ux.open-project-settings', ({ item }) =>
    item?.projectType === 'ux:ai' ? show({ item, mode: 'settings' }) : false,
  )
  usePublicAction('ux.open-export', ({ item }) =>
    item?.projectType === 'ux:ai' ? show({ item, mode: 'export' }) : false,
  )
  usePublicAction('ux.open-import', ({ item }) =>
    !readonly && item?.dir && !item.readOnly ? show({ item, mode: 'import' }) : false,
  )
  useCommand('ux.editBoard', setBoard)
  const [dialog, show] = useState<{ item: Item; mode: 'settings' | 'import' | 'export' }>()
  useCommand('ux.import', (item: Item) => show({ item, mode: 'import' }))
  const [page, setPage] = useState<Item>()
  useCommand('ux.page', (item: Item) => {
    if (item.projectType === 'ux:ai' && !item.readOnly && !readonly) setPage(item)
  })
  useCommand('ux.export', (item: Item) => show({ item, mode: 'export' }))
  useCommand('ux.settings', (item: Item) => show({ item, mode: 'settings' }))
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
    if (!base || /^(theme|index)$/i.test(base) || base.startsWith('.') || /[\\/\r\n]/.test(base)) return fail(currentText('Enter name'))
    wait(true)
    try {
      await projectFiles(studio, item.path).save(
        base + '.mdx',
        blankPage(base),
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
        placeholder="home.mdx"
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
        const target = name.toLowerCase().endsWith('.ux') ? name : name + '.ux'
        if (!name.trim() || /[\\/]/.test(name)) throw Error('Enter a project name')
        const destination = pathJoin(folder, target)
        await projectArchive(destination, file)
        s.set('openRequest', {
          name: target,
          path: destination,
          dir: true,
          ext: '.ux',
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
