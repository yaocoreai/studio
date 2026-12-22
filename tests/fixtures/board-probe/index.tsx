import { useState } from 'react'
import {
  definePlugin,
  useExtensionActions,
  useExtensionServices,
  useExtensionEvent,
  type Item,
} from '@studio/sdk'
import { Button } from '@studio/ui'
import manifest from './plugin.json'

function check(ok: unknown, message: string) {
  if (!ok) throw Error(message)
}
async function rejects(request: Promise<unknown>, code: string) {
  try {
    await request
  } catch (e) {
    if (e instanceof Error && e.message === code) return
    throw e
  }
  throw Error('Expected ' + code)
}

function Probe({ item }: { item: Item }) {
  const api = useExtensionServices(),
    actions = useExtensionActions()
  const project = item.path
  const [phase, next] = useState('Check')
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [task, setTask] = useState('')
  const [events, record] = useState<Record<string, string>>({})
  const step = phase === 'Delete' && events.task === 'empty' ? 'Verify' : phase
  const limited = !manifest.permissions.includes('project.info.read')
  const log = (key: string, value: string) => record((prev) => ({ ...prev, [key]: value }))
  const failed = (e: unknown) => fail(e instanceof Error ? e.message : String(e))
  const status = () => api.call('interactive-document.get-project-status', { project })
  const board = () => api.call('interactive-document.get-board', { project })
  const tasks = () => api.call('interactive-document.list-tasks', { project })
  const summary = () => api.call('interactive-document.get-board-summary', { project })
  useExtensionEvent(
    'interactive-document.status-changed',
    () =>
      status()
        .then((r) => log('status', r.status))
        .catch(failed),
    (e) =>
      limited && e instanceof Error && e.message === 'PERMISSION_DENIED'
        ? log('status', 'denied')
        : failed(e),
    { project },
  )
  useExtensionEvent(
    'interactive-document.project-changed',
    () =>
      api
        .call('interactive-document.get-project', { project })
        .then((r) => log('project', r.status))
        .catch(failed),
    (e) =>
      limited && e instanceof Error && e.message === 'PERMISSION_DENIED'
        ? log('project', 'denied')
        : failed(e),
    { project },
  )
  useExtensionEvent(
    'interactive-document.board-changed',
    () =>
      summary()
        .then((r) => log('board', r.total + '/' + r.completed))
        .catch(failed),
    failed,
    { project },
  )
  useExtensionEvent(
    'interactive-document.task-changed',
    () =>
      tasks()
        .then((r) =>
          log('task', r.tasks.map((t) => t.title + '@' + t.columnId).join(',') || 'empty'),
        )
        .catch(failed),
    failed,
    { project },
  )
  useExtensionEvent(
    'interactive-document.completion-changed',
    () =>
      summary()
        .then((r) => log('completed', String(r.completed)))
        .catch(failed),
    failed,
    { project },
  )
  async function run() {
    wait(true)
    try {
      const { revision, columns } = await api.call('interactive-document.list-columns', { project })
      check(columns.map((c) => c.id).join(',') === 'todo,in-progress,done', 'columns')
      const create = { project, columnId: 'todo', title: 'Draft', expectedRevision: revision }
      if (limited) {
        check(!(await api.canCall('interactive-document.get-board')), 'board permission')
        await rejects(board(), 'PERMISSION_DENIED')
        await rejects(status(), 'PERMISSION_DENIED')
        await rejects(
          api.call('interactive-document.set-project-status', {
            project,
            status: 'done',
            expectedRevision: 'new',
          }),
          'PERMISSION_DENIED',
        )
        await rejects(api.call('interactive-document.create-task', create), 'PERMISSION_DENIED')
        await rejects(
          actions.run('interactive-document.delete-task', {
            path: project,
            id: 'missing',
            expectedRevision: revision,
          }),
          'PERMISSION_DENIED',
        )
        check((await tasks()).tasks.length === 0, 'read')
        next('Restricted')
      } else if (step === 'Check') {
        const initial = await status()
        check(initial.status === 'todo' && (await board()).status === initial.status, 'initial')
        const set = (value: string) =>
          api.call('interactive-document.set-project-status', {
            project,
            expectedRevision: initial.revision,
            status: value,
          })
        await rejects(set('Unknown'), 'INVALID_INPUT')
        await set('in-progress')
        await rejects(set('done'), 'VERSION_CONFLICT')
        const current = await board()
        check(current.status === 'in-progress' && current.revision === revision, 'project/board')
        next('Create')
      } else if (step === 'Create') {
        await rejects(
          api.call('interactive-document.create-task', { ...create, title: '  ' }),
          'INVALID_INPUT',
        )
        await rejects(
          api.call('interactive-document.create-task', { ...create, columnId: 'unknown' }),
          'INVALID_INPUT',
        )
        const { id } = await api.call('interactive-document.create-task', create)
        setTask(id)
        check(
          (await api.call('interactive-document.get-task', { project, id })).task.title === 'Draft',
          'create',
        )
        await rejects(
          api.call('interactive-document.update-task', {
            project,
            id,
            title: 'Stale',
            expectedRevision: revision,
          }),
          'VERSION_CONFLICT',
        )
        next('Update')
      } else if (step === 'Update') {
        const args = { project, id: task, expectedRevision: revision }
        await rejects(
          api.call('interactive-document.update-task', { ...args, title: '  ' }),
          'INVALID_INPUT',
        )
        await rejects(
          api.call('interactive-document.move-task', { ...args, columnId: 'other' }),
          'INVALID_INPUT',
        )
        const saved = await api.call('interactive-document.update-task', {
          ...args,
          title: 'Review',
          notes: 'Sample',
        })
        await api.call('interactive-document.move-task', {
          ...args,
          expectedRevision: saved.revision,
          columnId: 'in-progress',
        })
        const found = await api.call('interactive-document.list-tasks', {
          project,
          query: 'Review',
          columnId: 'in-progress',
          completed: false,
        })
        check(found.tasks.length === 1 && found.tasks[0].notes === 'Sample', 'filter')
        next('Complete')
      } else if (step === 'Complete') {
        await api.call('interactive-document.complete-task', {
          project,
          id: task,
          expectedRevision: revision,
        })
        check((await summary()).completed === 1 && (await status()).status === 'in-progress', 'complete')
        next('Delete')
      } else if (step === 'Verify') {
        await rejects(api.call('interactive-document.get-task', { project, id: task }), 'NOT_FOUND')
        const final = await board()
        check(final.tasks.length === 0 && final.status === 'done', 'final state')
        next('Verified')
      } else if (step === 'Delete') {
        const request = (expectedRevision: string) =>
          actions.run('interactive-document.delete-task', {
            path: project,
            id: task,
            expectedRevision,
          })
        check(!(await request('stale')), 'stale delete')
        check(await request(revision), 'delete unavailable')
      }
    } catch (e) {
      failed(e)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <Button disabled={busy || step === 'Restricted' || step === 'Verified'} onClick={run}>
        {step}
      </Button>
      <output hidden data-busy={String(busy)} data-error={error}>
        {JSON.stringify(events)}
      </output>
    </>
  )
}
export default definePlugin([{ ...manifest.contributes.slots[0], view: Probe }])
