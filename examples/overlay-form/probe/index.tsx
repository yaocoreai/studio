import {
  definePlugin,
  useStudio,
  workspaceFiles,
  usePluginSettings,
  useOverlayForm,
  useOverlayLauncher,
} from '@studio/sdk'
import { Button, DialogActions, Input, Modal, SelectField, Switch, Textarea } from '@studio/ui'
import { useState } from 'react'

type Profile = { name: string; category: string; notes: string; review: boolean }
const id = 'probe.details'
const initial: Profile = { name: 'Draft', category: 'general', notes: '', review: false }

type Destination = 'memory' | 'settings' | 'file'
type Draft = Profile & { destination: Destination; revision: string }
const path = 'probe-profile.json'
function decode(text: unknown): Profile {
  const data = typeof text === 'string' && JSON.parse(text)
  if (
    !data ||
    typeof data.name !== 'string' ||
    data.name.trim().length < 3 ||
    !['general', 'design'].includes(data.category) ||
    typeof data.notes !== 'string' ||
    typeof data.review !== 'boolean' ||
    (data.review && !data.notes.trim()) ||
    Object.keys(data).length !== 4
  )
    throw Error('Invalid profile')
  return data
}

function Launcher() {
  const settings = usePluginSettings('probe')
  const files = workspaceFiles(useStudio())
  const open = useOverlayLauncher<Draft, Profile>(id)
  const [profile, setProfile] = useState(initial)
  const [status, show] = useState('Ready')
  async function edit(destination: Destination = 'memory', timeout = 60000) {
    try {
      let value = profile
      let revision = ''
      if (destination === 'settings') {
        const saved = await settings.snapshot('profile')
        revision = saved.revision
        value = saved.value === '' ? initial : decode(saved.value)
      } else if (destination === 'file') {
        value = initial
        if ((await files.list()).some((item) => item.path === path)) {
          const saved = await files.read(path)
          revision = saved.revision
          value = decode(saved.text)
        }
      }
      const result = await open({ ...value, destination, revision }, { timeout })
      if (result) setProfile(result)
      show(result ? 'Applied' : 'Cancelled')
    } catch (error) {
      show((error as Error).message)
    }
  }
  return (
    <div className="p-3 grid gap-2">
      <Button onClick={() => edit()}>Edit</Button>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => edit('settings')}>Settings</Button>
        <Button onClick={() => edit('file')}>File</Button>
      </div>
      <Button onClick={() => edit('memory', 1800)}>Short timeout</Button>
      <output>{status}</output>
      <p>
        {profile.name} · {profile.category} · {profile.notes} ·{' '}
        {profile.review ? 'Review' : 'Draft'}
      </p>
    </div>
  )
}

function Details() {
  const request = useOverlayForm<Draft, Profile>(id)
  return (
    request && (
      <Editor
        signal={request.signal}
        initial={request.input}
        apply={request.submit}
        cancel={request.cancel}
      />
    )
  )
}

function Editor({
  signal,
  initial,
  apply,
  cancel,
}: {
  signal: AbortSignal
  initial: Draft
  apply: (value: Profile) => void
  cancel: () => void
}) {
  const settings = usePluginSettings('probe')
  const files = workspaceFiles(useStudio())
  const [busy, setBusy] = useState(false)
  const [failure, fail] = useState('')
  async function commit(value: Profile) {
    if (busy || signal.aborted) return
    setBusy(true)
    fail('')
    try {
      const { destination, revision } = initial
      if (destination === 'settings') {
        value = decode(await settings.set('profile', JSON.stringify(value), revision))
      } else if (destination === 'file') {
        const saved = await files.write(
          path,
          JSON.stringify(value, null, 2) + '\n',
          revision || undefined,
        )
        const current = await files.read(path, signal)
        if (saved.revision !== current.revision)
          throw Error('File changed after saving. Reopen to verify.')
        value = decode(current.text)
      }
      if (!signal.aborted) apply(value)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const [name, setName] = useState(initial.name)
  const [category, setCategory] = useState(initial.category)
  const [notes, setNotes] = useState(initial.notes)
  const [review, setReview] = useState(initial.review)
  const [submitted, markSubmitted] = useState(false)
  const error =
    name.trim().length < 3
      ? 'Enter at least three characters.'
      : review && !notes.trim()
        ? 'Add a note for the reviewer.'
        : ''
  return (
    <Modal
      title="Project details"
      open
      onOpenChange={(v) => {
        if (!v && !busy) cancel()
      }}
    >
      <form
        className="p-5 grid gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          markSubmitted(true)
          if (error) return
          void commit({ name: name.trim(), category, notes: review ? notes.trim() : '', review })
        }}
      >
        <fieldset disabled={busy} className="grid gap-4 min-w-0">
          <label className="grid gap-2">
            Project name
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="grid gap-2">
            Category
            <SelectField
              label="Category"
              value={category}
              onValueChange={setCategory}
              items={[
                { label: 'General', value: 'general' },
                { label: 'Design', value: 'design' },
              ]}
            />
          </div>
          <div className="flex items-center justify-between">
            Request review
            <Switch label="Request review" value={review} onChange={setReview} />
          </div>
          {review && (
            <label className="grid gap-2">
              Review notes
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
          )}
          {submitted && error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
        </fieldset>
        {failure && <p role="alert">{failure}</p>}
        <DialogActions busy={busy} submit confirm="Apply" onCancel={cancel} />
      </form>
    </Modal>
  )
}
export default definePlugin([
  { slot: 'bridge.actions', id: 'probe', view: Launcher },
  { slot: 'layout.overlay', id: 'details', view: Details },
])
