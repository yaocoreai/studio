import { usePublicAction } from '@studio/sdk/react'
import {
  InlineMessage,
  GlobalPrompt,
  DialogActions,
  Shadcn as UiKit,
  EmptyState,
  LoadingState,
  ErrorState,
  Button,
  Input,
  MoreMenu,
  Modal,
} from '@studio/ui'
import { useEffect, useRef, useState } from 'react'
import {
  currentText,
  watchFiles,
  useStudio,
  definePlugin,
  useData,
  Slot,
  type Item,
} from '@studio/sdk/react'
import { GlyphColumns3 as Columns3, GlyphPlus as Plus } from '@studio/ui'
import { indexFile, newIndex, readIndex, parseBoard, packIndex, saveIndex, type BoardData, type Card } from './model'
function Board({ item }: { item: Item }) {
  const s = useStudio()
  const [title, type] = useState('')
  const [generation, bump] = useState(0)
  const [busy, wait] = useState(false)
  const [removing, remove] = useState<Card>()
  const [failure, fail] = useState('')
  const saving = useRef(false)
  const { data, error } = useData(async () => {
    const files: Item[] = await s.api('list', { path: item.path })
    const path = item.path + '/' + indexFile
    const file = files.some((f) => f.name === indexFile) ? await s.api('read', { path }) : undefined
    const index = file ? readIndex(file.text) : newIndex(item.name)
    const board = parseBoard(index.board)
    return {
      path,
      index, board,
      revision: file?.revision ?? '',
      editable: file ? file.editableText && !!file.revision && !file.protectedFields : item.path.split('/')[0] !== '.studio',
    }
  }, [item.path, generation])
  useEffect(
    () =>
      watchFiles((events) => {
        if (!events.some((e) => e.type === 'reset' || e.path === item.path + '/' + indexFile))
          return
        if (saving.current) return
        bump((n) => n + 1)
      }, { paths: [item.path + '/' + indexFile] }),
    [item.path],
  )
  useEffect(() => {
    s.set('dirty:' + item.path, !!title || busy)
  }, [!!title, busy, item.path])
  const target = useRef<HTMLDivElement>(null)
  const taskId = item.fragment?.startsWith('task/') ? item.fragment.slice(5) : undefined
  const located = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!taskId || !data || !item.navigationId || located.current === item.navigationId) return
    const card = target.current
    if (!card) {
      s.notice('Task not found', 'warning')
      return
    }
    // Retained tabs can receive destinations before their host iframe is visible.
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting) || card !== target.current) return
      observer.disconnect()
      located.current = item.navigationId
      card.focus({ preventScroll: true })
    })
    const frame = requestAnimationFrame(() => {
      card.scrollIntoView({ block: 'center', inline: 'nearest' })
      observer.observe(card)
    })
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [data, taskId, item.navigationId])
  const locked = s.readonly || item.readOnly || item.blocked || !data?.editable
  async function save(next: BoardData, creating = false) {
    if (!data || saving.current || locked) return false
    saving.current = true
    wait(true)
    fail('')
    try {
      const text = packIndex(data.index, 'board', parseBoard(next))
      data.revision = await saveIndex(s, data.path, data.revision, text)
      data.board = next
      s.notice(creating ? "Task added" : "Board saved", 'success')
      if (creating) type('')
      bump((n) => n + 1)
      return true
    } catch (e: any) {
      fail(e.message)
      s.notice(e.message || "Save failed", 'error')
      return false
    } finally {
      saving.current = false
      wait(false)
    }
  }
  usePublicAction('canvas.open-task', ({ path, id, expectedRevision }) => {
    if (
      path !== item.path ||
      locked ||
      !data ||
      data.revision !== expectedRevision ||
      !data.board.cards.some((t) => t.id === id)
    )
      return false
    s.run('project.editBoard', { item, revision: data.revision, taskId: id })
  })
  usePublicAction('canvas.delete-task', ({ path, id, expectedRevision }) => {
    if (path !== item.path || locked || busy || !data || data.revision !== expectedRevision)
      return false
    const card = data.board.cards.find((t) => t.id === id)
    if (!card) return false
    remove(card)
  })
  if (error || !data)
    return error ? <ErrorState>{error}</ErrorState> : <LoadingState>Loading…</LoadingState>
  const { board } = data
  const openEditor = (taskId: string) =>
    s.run('project.editBoard', { item, revision: data.revision, taskId })
  const update = (cards: Card[], creating = false) => save({ ...board, cards }, creating)
  const replace = (t: Card) => update(board.cards.map((c) => (c.id === t.id ? t : c)))
  return (
    <div className="scroll p-5">
      {locked && <InlineMessage as="p" kind="status">This board is read-only. Tasks cannot be added or edited.</InlineMessage>}
      {removing && board.cards.includes(removing) ? (
        <GlobalPrompt
          title={"Delete task?"}
          confirm={"Delete task"}
          destructive
          busy={busy}
          disabled={!!locked}
          error={failure}
          onCancel={() => {
            remove(undefined)
            fail('')
          }}
          onConfirm={async () => {
            if (await update(board.cards.filter((c) => c.id !== removing.id))) remove(undefined)
          }}
          message={currentText("Delete “") + removing.title + currentText("” and its description? This cannot be undone.")}
        />
      ) : (
        failure && <InlineMessage as="p" kind="alert">{failure}</InlineMessage>
      )}
      <form
        className="flex flex-wrap gap-2 mb-6"
        onSubmit={(e) => {
          e.preventDefault()
          if (title.trim())
            update(
              [
                ...board.cards,
                {
                  id: crypto.randomUUID(),
                  title: title.trim(),
                  notes: '',
                  files: [],
                  column: board.columns[0].id,
                },
              ],
              true,
            )
        }}
      >
        <Input
          className="flex-1"
          disabled={busy || locked}
          placeholder={"Task title"}
          value={title}
          onChange={(e) => type(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={busy || locked || !title.trim()}>
          <Plus />
          Add task
        </Button>
      </form>
      <div
        className="grid gap-4"
        style={{
          gridTemplateColumns: 'repeat(auto-fit,minmax(min(190px,100%),1fr))',
        }}
      >
        {board.columns.map((col) => (
          <section
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const card = board.cards.find(
                (t) => t.id === e.dataTransfer.getData('application/x-studio-task'),
              )
              if (card && !locked && !busy) replace({ ...card, column: col.id })
            }}
            className="lane"
            key={col.id}
            style={{ borderTop: '3px solid ' + col.color }}
          >
            <h3>{currentText(col.name)}</h3>
            {!board.cards.some((t) => t.column === col.id) && (
              <EmptyState compact className="min-h-24">
                No tasks
              </EmptyState>
            )}
            {board.cards
              .filter((t) => t.column === col.id)
              .map((t) => (
                <div
                  key={t.id}
                  ref={t.id === taskId ? target : undefined}
                  aria-current={t.id === taskId ? 'location' : undefined}
                  tabIndex={-1}
                  className="task aria-current:ring-2 aria-current:ring-ring focus:ring-2 focus:ring-ring"
                  draggable={!locked && !busy}
                  onDragStart={(e) => e.dataTransfer.setData('application/x-studio-task', t.id)}
                >
                  <div className="min-w-0 break-words">
                    <span>{t.title}</span>
                    {t.notes && <p className="whitespace-pre-wrap">{t.notes}</p>}
                  </div>
                  <Slot
                    name="board.taskActions"
                    task={{ id: t.id, title: t.title, column: t.column }}
                  />
                  {!locked && !busy && (
                    <MoreMenu
                      items={[
                        { title: "Edit", run: () => openEditor(t.id) },
                        {
                          title: "Set status",
                          run: () => {},
                          submenu: {
                            choices: board.columns.map((c) => c.name),
                            current: async () => col.name,
                            select: (name) => {
                              const target = board.columns.find((c) => c.name === name)
                              if (target && target.id !== t.column)
                                void replace({ ...t, column: target.id })
                            },
                          },
                        },
                        {
                          title: "Delete",
                          run: () => {
                            fail('')
                            remove(t)
                          },
                        },
                      ]}
                    />
                  )}
                </div>
              ))}
          </section>
        ))}
      </div>
    </div>
  )
}
export type BoardRequest = { item: Item; revision: string; taskId: string }
export function BoardEditor({ request, close }: { request: BoardRequest; close: () => void }) {
  const s = useStudio()
  const { item, revision, taskId } = request
  const path = item.path + '/' + indexFile
  const [busy, wait] = useState(false)
  const [failure, fail] = useState('')
  const { data, error } = useData(async () => {
    if (item.ext !== '.cx' || !item.dir || !revision) throw Error("Invalid board file")
    const file = await s.api('read', { path })
    if (s.readonly || item.readOnly || item.guarded || item.blocked || !file.editableText || file.protectedFields) throw Error("Read-only board")
    if (file.revision !== revision) throw Error("Board changed. Reopen it.")
    const index = readIndex(file.text)
    return { index, board: parseBoard(index.board) }
  }, [path, revision])
  async function save(next: BoardData) {
    if (busy || !data) return false
    wait(true)
    try {
      await saveIndex(s, path, revision, packIndex(data.index, 'board', parseBoard(next)))
      s.notice("Task saved", 'success')
      close()
      return true
    } catch (e: any) {
      fail(e.message)
      s.notice(e.message || "Save failed", 'error')
      return false
    } finally {
      wait(false)
    }
  }
  const card = data?.board.cards.find((c) => c.id === taskId)
  return (
    <Modal title={"Edit task"} open onOpenChange={(v) => !busy && !v && close()}>
      {(failure || error) && (
        <InlineMessage className="px-5 py-2" as="p" kind="alert">
          {failure || error}
        </InlineMessage>
      )}
      {data &&
        (card ? (
          <TaskForm
            close={close}
            card={card}
            busy={busy}
            replace={(next) =>
              save({
                ...data.board,
                cards: data.board.cards.map((c) => (c.id === next.id ? next : c)),
              })
            }
          />
        ) : (
          <ErrorState>Task not found</ErrorState>
        ))}
    </Modal>
  )
}

function TaskForm({
  close,
  card,
  busy,
  replace,
}: {
  close: () => void
  card: Card
  busy: boolean
  replace: (card: Card) => void
}) {
  const [edit, change] = useState(card)
  return (
    <div className="p-5 grid gap-3">
      <label>
        Task name
        <Input value={edit.title} onChange={(e) => change({ ...edit, title: e.target.value })} />
      </label>
      <label>
        Description
        <UiKit.Textarea
          className="w-full p-2 border"
          value={edit.notes}
          onChange={(e) => change({ ...edit, notes: e.target.value })}
        />
      </label>
      <DialogActions
        confirm={"Save task"}
        busy={busy}
        disabled={!edit.title.trim()}
        onCancel={close}
        onConfirm={() => replace({ ...edit, title: edit.title.trim() })}
      />
    </div>
  )
}

export default definePlugin([
  {
    slot: 'canvas.content',
    id: 'board',
    title: "Board",
    glyph: 'Columns3',
    icon: <Columns3 />,
    view: Board,
  },
])
