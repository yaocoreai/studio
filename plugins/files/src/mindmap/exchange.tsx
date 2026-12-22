import { useState } from 'react'
import {
  parent,
  pathJoin,
  useExtensionServices,
  useStudio,
  workspaceFiles,
  writeStream,
  type Item,
} from '@studio/sdk'
import { useLabels, GlobalPrompt, IconButton } from '@studio/ui'
import { encode, formats, type Format } from './formats'
import { suffix as projectSuffix } from './shared'
import { Glyph } from './icons'
import type { Topic } from './tree'

export function Exchange({
  item,
  root,
  disabled,
  convert = false,
}: {
  item: Item
  root: Topic
  disabled: boolean
  convert?: boolean
}) {
  const studio = useStudio()
  const services = useExtensionServices()
  const t = useLabels()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const label = convert
    ? t('Convert to editable copy')
    : t('Export mind map')
  async function save({ value, choice }: { value: string; choice: string }) {
    if (disabled || busy) return
    const format = choice as Format
    if (!convert && !Object.hasOwn(formats, format)) return
    const suffix = convert ? projectSuffix : '.' + format
    const path = pathJoin(parent(item.path), value.trim() + suffix)
    if (
      !value.trim() ||
      /[/\\\x00-\x1f]/.test(value) ||
      value.trim().startsWith('.') ||
      path === item.path
    )
      return fail(t('Invalid file name'))
    setBusy(true)
    fail('')
    try {
      if (convert) {
        await services.call('files.import-resource', { path: item.path, target: path })
        const siblings = await workspaceFiles(studio).list(parent(path))
        const created = siblings.find((row) => row.path === path)
        if (created) studio.run('workspace.open', { ...created, mindmapEdit: true })
      } else {
        if (item.dir)
          await services.call('files.export-resource', { path: item.path, target: path })
        else {
          const blob = encode(root, format)
          await writeStream(path, blob)
        }
      }
      setOpen(false)
      studio.notice(t('Created') + ' · ' + path, 'success')
    } catch (e) {
      fail(String(e))
    } finally {
      setBusy(false)
    }
  }
  if (convert && /^\.m(?:d|arkdown)$/i.test(item.ext)) return null
  return (
    <>
      <IconButton
        label={label}
        disabled={disabled}
        onClick={() => {
          setName(item.name.slice(0, -item.ext.length) + (convert ? '' : '-export'))
          fail('')
          setOpen(true)
        }}
      >
        <Glyph name={convert ? 'edit' : 'export'} />
      </IconButton>
      {open && (
        <GlobalPrompt
          title={label}
          message={t(
            'Only topic text, hierarchy and order are retained. Attachments, notes, styles and relationships are omitted. The original is unchanged.',
          )}
          input={{
            label: t('File name'),
            placeholder: t('File name'),
            value: name,
          }}
          select={
            convert
              ? undefined
              : {
                  label: t('Export format'),
                  items: Object.entries(formats)
                    .filter(([key]) => key !== 'md')
                    .map(([value, label]) => ({
                      value,
                      label,
                    })),
                }
          }
          error={error}
          confirm={convert ? t('Create copy') : t('Export')}
          onCancel={() => setOpen(false)}
          busy={busy}
          disabled={disabled}
          onConfirm={save}
        />
      )}
    </>
  )
}
