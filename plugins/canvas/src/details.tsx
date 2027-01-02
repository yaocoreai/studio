import { CoverField } from './cover'
import { InlineMessage, DialogForm, SchemaForm } from '@studio/ui'
import { useState } from 'react'
import { useStudio, useData, type API, type Item } from '@studio/sdk/react'
import { Modal, IconButton, ErrorState, LoadingState } from '@studio/ui'
import { GlyphSettings2 as Settings2 } from '@studio/ui'
import {
  projectForm,
  template,
  readIndex,
  newIndex,
  packIndex,
  saveIndex,
  indexFile,
} from './model'

async function loadProject(s: API, item: Item) {
  const path = item.path + '/' + indexFile
  const files: Item[] = await s.api('list', { path: item.path })
  const raw = files.some((f) => f.path === path) ? await s.api('read', { path }) : undefined
  const index = raw ? readIndex(raw.text) : newIndex(item.name)
  const stored = index.project
  const info = { ...template[indexFile].project, ...stored }
  const editable =
    !s.readonly &&
    !item.readOnly &&
    !item.blocked &&
    !item.guarded &&
    (raw
      ? raw.editableText && !!raw.revision && !raw.protectedFields
      : item.path.split('/')[0] !== '.studio')
  return {
    path,
    info,
    index,
    revision: raw?.revision ?? '',
    editable,
  }
}

export function Details({ item, dirty }: { item: Item; dirty: boolean }) {
  const s = useStudio()
  return (
    <IconButton
      label={'Project settings'}
      disabled={dirty}
      onClick={() => s.run('project.settings', item)}
    >
      <Settings2 />
    </IconButton>
  )
}

export function ProjectSettings({ item, close }: { item: Item; close: () => void }) {
  const s = useStudio()
  const [failure, fail] = useState('')
  const [busy, wait] = useState(false)
  const [cover, setCover] = useState<string>()
  const [draft, setDraft] = useState<Record<string, any>>()
  // Keep the revision from dialog open. A later refresh must not authorize a stale form.
  const { data, error } = useData(() => loadProject(s, item), [item.path])
  if (error || !data)
    return (
      <Modal title={'Project settings'} open onOpenChange={(v) => !v && close()}>
        {error ? <ErrorState>{error}</ErrorState> : <LoadingState>Reading…</LoadingState>}
      </Modal>
    )
  const info = data.info
  const values = draft ?? {
    title: info.title,
    description: info.description ?? '',
  }
  const title = values.title.trim()
  const disabled = !data.editable || !title
  return (
    <DialogForm
      title={'Project settings'}
      confirm={'Save project settings'}
      busy={busy}
      disabled={disabled}
      error={failure}
      onCancel={close}
      onSubmit={async () => {
        if (busy || disabled) return
        wait(true)
        fail('')
        try {
          const next = {
            ...info,
            ...values,
            title,
            cover: cover ?? info.cover ?? '',
            views: Array.from(new Set([...(info.views || []), 'canvas', 'board'])),
          }
          await saveIndex(s, data.path, data.revision, packIndex(data.index, 'project', next))
          s.notice('Project settings saved', 'success')
          close()
        } catch (e: any) {
          fail(e.message)
          s.notice('Could not save project settings', 'error')
        } finally {
          wait(false)
        }
      }}
    >
      <fieldset className="grid min-w-0 gap-4" disabled={!data.editable}>
        <CoverField
          value={cover ?? info.cover ?? ''}
          update={setCover}
          busy={busy}
          wait={wait}
          fail={fail}
        />
        <SchemaForm {...projectForm} value={values} onChange={setDraft} />
      </fieldset>
      {!data.editable && (
        <InlineMessage as="p" kind="status">
          Project settings are read-only.
        </InlineMessage>
      )}
    </DialogForm>
  )
}
