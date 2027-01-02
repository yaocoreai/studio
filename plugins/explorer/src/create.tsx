import { Browser } from './picker'
import { useState } from 'react'
import {
  useStudio,
  useExtensionServices,
  currentText,
  pathJoin,
  type Contribution,
} from '@studio/sdk/react'
import { InlineMessage, Button, Field, DialogForm, Input, SchemaForm, Switch, SelectField } from '@studio/ui'
type Creator = Contribution & { ext: string; showDefault: boolean }
export const creatorKey = (r: Creator) => JSON.stringify([r.owner, r.id, r.ext])
export function CreateResource({
  dir,
  rows,
  initial,
  close,
  done,
}: {
  dir: string
  rows: Creator[]
  initial: string
  close: () => void
  done: (path: string, open: boolean) => void
}) {
  const services = useExtensionServices()
  const studio = useStudio()
  const firstProject = rows.find((r) => r.match.dir)
  const start =
    initial === 'project' ? (firstProject ? creatorKey(firstProject) : 'plain') : initial
  const [picker, pick] = useState<{ folder: boolean; set: (v: string) => void }>()
  function pathWidget(folder: boolean) {
    return (value: string, set: (v: string) => void) => (
      <Button variant="outline" onClick={() => pick({ folder, set })}>
        {value || currentText(folder ? 'Choose a folder' : 'Choose a file')}
      </Button>
    )
  }
  const widgets = { file: pathWidget(false), image: pathWidget(false), folder: pathWidget(true) }
  const [type, choose] = useState(start),
    [name, rename] = useState(''),
    [data, set] = useState<Record<string, any>>({}),
    [open, toggle] = useState(true),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const row = rows.find((r) => creatorKey(r) === type)
  const ext = row?.ext || ''
  const typed = name.trim()
  const plain = type === 'plain'
  const dot = typed.lastIndexOf('.')
  const explicit = dot >= 0 && dot < typed.length - 1
  const suffix = explicit ? typed.slice(dot) : ''
  const mismatch =
    !!row?.match.dir && explicit && (dot === 0 || suffix.toLowerCase() !== ext.toLowerCase())
  const fileName = plain || explicit ? typed : typed.replace(/\.$/, '') + ext
  const base =
    !plain && !explicit ? typed.replace(/\.$/, '') : !plain && dot > 0 ? typed.slice(0, dot) : typed
  const path = pathJoin(dir, fileName)
  // Validate the final name (including the inferred extension) before submit.
  // The public name command uses the same rules. File operations still go
  // through the host's path, permission and write checks.
  const invalidName = /[\\/:*?"<>|\x00-\x1f]/.test(fileName) || typed === '.' || typed === '..'
  const disabled = (!plain && !row) || !base || mismatch || invalidName
  function changeType(next: string) {
    choose(next)
    set({})
    fail('')
  }
  async function submit() {
    if (disabled || busy) return
    wait(true)
    fail('')
    try {
      if (!row) await studio.api('save', { path, text: '' })
      else if (row.create) {
        const payload = {
          type: row.owner + ':' + row.id,
          dir: row.match.dir,
          path,
          values: JSON.stringify(data),
          ...(!row.match.dir && explicit ? { useFileName: true } : {}),
        }
        await services.call('explorer.preview-create', payload)
        await services.call('explorer.create-resource', payload)
      } else {
        const item = { name: fileName, path, dir: true, ext }
        const project = studio.registry
          .get('project.types', { item })
          .find((p) => p.owner === row.owner && p.id === row.id)
        const locale = studio.config.language || 'en'
        const variants = project?.templatesByLanguage
        const template =
          variants?.[locale] ??
          variants?.[locale.split(/[-_]/)[0]] ??
          project?.template ??
          variants?.en
        if (!template) throw Error('Project template unavailable')
        await studio.api('save', { path, directory: true, text: '', template })
      }
      studio.notice(row?.match.dir ? 'Project created' : 'File created', 'success')
      done(path, open)
    } catch (e) {
      const code = (e as Error).message
      fail(
        currentText(
          code === 'INVALID_INPUT'
            ? 'Check the form fields'
            : code === 'UNAVAILABLE'
              ? 'Creation failed. Check the name and permissions.'
              : code,
        ),
      )
    } finally {
      wait(false)
    }
  }
  const items = [
    { value: 'plain', label: currentText('Any file') },
    ...rows.map((r) => {
      const same = rows.filter((other) => other.ext === r.ext && other.match.dir === r.match.dir)
      const conflict = same.length > 1
      const kind = rows.some((other) => other.ext === r.ext && other.match.dir !== r.match.dir)
      const owner = studio.catalog?.find((p) => p.id === r.owner)
      return {
        value: creatorKey(r),
        label: [
          currentText(r.title || r.id),
          r.ext,
          kind && currentText(r.match.dir ? 'Project folder' : 'File'),
          conflict && currentText(owner?.title || r.owner),
          r.showDefault && currentText('Default creator'),
        ]
          .filter(Boolean)
          .join(' · '),
      }
    }),
  ]
  return (
    <>
      <DialogForm
        title={'New file'}
        confirm={'Create'}
        disabled={disabled}
        busy={busy}
        error={error}
        onSubmit={submit}
        onCancel={close}
        extra={
          <label className="flex items-center gap-2 text-sm">
            <Switch label={'Open after creation'} value={open} onChange={toggle} />
            {currentText('Open after creation')}
          </label>
        }
      >
        <Field group label={currentText('File type')}>
          <SelectField
            label={'File type'}
            className="w-full"
            value={type}
            items={items}
            onValueChange={changeType}
          />
        </Field>
        <Field label={currentText('Name')} help={invalidName ? currentText('Invalid file name') : base && (dir || ext) ? path : undefined}>
          <Input
            required
            data-autofocus=""
            aria-label={currentText('Name')}
            placeholder={currentText(
              plain ? 'Enter a file name, extension optional' : 'Enter name',
            )}
            value={name}
            onChange={(e) => {
              rename(e.target.value)
              fail('')
            }}
          />
        </Field>
        {mismatch && (
          <InlineMessage
            as="div" kind="status"
            className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground"
          >
            <span>
              {currentText('Project folders require the {ext} extension').replace('{ext}', ext)}
            </span>
            <Button variant="outline" onClick={() => changeType('plain')}>
              Use any file
            </Button>
          </InlineMessage>
        )}
        {row?.create && (
          <SchemaForm
            widgets={widgets}
            key={type}
            name={base}
            schema={row.create.schema}
            uiSchema={row.create.uiSchema}
            value={data}
            onChange={set}
          />
        )}
      </DialogForm>
      {picker && (
        <Browser
          choice={{
            caller: currentText(row?.title || type),
            folder: picker.folder,
            finish: (v) => {
              if (v !== undefined) picker.set(v)
              pick(undefined)
            },
          }}
        />
      )}
    </>
  )
}
