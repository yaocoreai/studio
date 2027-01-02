import { useEffect, useRef, useState } from 'react'
import { columns, indexFile, readIndex, parseBoard, saveIndex, packIndex } from './model'
import { useStudio, useData, watchFiles, type Item } from '@studio/sdk/react'
import { Button, EmptyState, LoadingState, ErrorState, SelectField, GlyphListTodo as ListTodo } from '@studio/ui'

type Row = {
  project: Item
  title: string
  id: string
  column: string
  revision: string
  locked: boolean
}

export function Tasks() {
  const s = useStudio()
  const [version, refresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = watchFiles(events => {
      if (timer || !events.some(e => e.type === 'reset' || /[.]cx(\/index[.]json)?$/i.test(e.path))) return
      timer = setTimeout(() => {
        timer = undefined
        refresh(n => n + 1)
      }, 150)
    })
    return () => { off(); clearTimeout(timer) }
  }, [])
  const { data, error } = useData(async () => {
    const { folders, partial: incomplete } = await s.api('overview', { foldersOnly: true })
    const projects = (folders as Item[]).filter(item => !item.blocked && !item.guarded &&
      s.registry.get('project.types', { item }).some(type => type.owner === 'canvas' && type.id === 'canvas'))
    const excluded = (s.config.fileRules?.indexFiles ?? '').split(/[,，]/)
      .some((name: string) => name.trim().toLowerCase() === indexFile)
    const rows: Row[] = []
    const names = new Set<string>()
    const duplicates = new Set<string>()
    let partial = incomplete
    async function load(project: Item): Promise<Row[]> {
      if (names.has(project.name)) duplicates.add(project.name)
      names.add(project.name)
      try {
        const files: Item[] = await s.api('list', { path: project.path })
        const file = files.find(f => !f.dir && !f.blocked && !f.guarded && f.name === indexFile)
        if (!file) return []
        const raw = await s.api('read', { path: file.path })
        const board = parseBoard(readIndex(raw.text).board)
        const locked = !!(project.readOnly || file.readOnly || !raw.editableText || !raw.revision || raw.protectedFields)
        return board.cards.filter(card => !board.columns.find(c => c.id === card.column)?.done)
          .map(({ id, title, column }) => ({ project, id, title, column, revision: raw.revision, locked }))
      } catch {
        partial = true
        return []
      }
    }
    if (!excluded) for (let i = 0; i < projects.length; i += 4)
      rows.push(...(await Promise.all(projects.slice(i, i + 4).map(load))).flat())
    return { rows, partial, duplicates }
  }, [version, s.registry, s.config.fileRules?.indexDirectories, s.config.fileRules?.indexFiles])

  function open(project: Item, fragment: string) {
    s.set('openRequest', { ...project, fragment })
    s.navigate('explorer')
  }
  async function move(row: Row, column: string) {
    if (saving.current || s.readonly || row.locked || column === row.column || !columns.some(c => c.id === column)) return
    saving.current = true
    setBusy(true)
    try {
      const path = row.project.path + '/' + indexFile
      const file = await s.api('read', { path })
      if (!file.editableText || file.protectedFields || file.revision !== row.revision) throw Error('Save failed')
      const index = readIndex(file.text)
      const board = parseBoard(index.board)
      const card = board.cards.find(c => c.id === row.id)
      if (!card) throw Error('Task not found')
      card.column = column
      await saveIndex(s, path, row.revision, packIndex(index, 'board', board))
    } catch (error) {
      s.notice(error instanceof Error ? error.message : 'Save failed', 'error')
    } finally {
      saving.current = false
      setBusy(false)
      refresh(n => n + 1)
    }
  }
  if (!data) return error ? <ErrorState>{error}</ErrorState> : <LoadingState>Loading…</LoadingState>
  return (
    <div className="scroll h-full overflow-auto">
      {data.partial && <small>Showing tasks from a subset of projects</small>}
      {!data.rows.length && <EmptyState className="h-full" icon={<ListTodo />}>No open tasks</EmptyState>}
      {data.rows.map(row => (
        <div key={JSON.stringify([row.project.path, row.id])} className="flex items-center gap-1 border-b py-1 last:border-b-0">
          <Button className="max-w-[36%] shrink px-1! text-muted-foreground" tooltip={row.project.path}
            onClick={() => open(row.project, 'canvas')}>
            <span className="truncate">{data.duplicates.has(row.project.name) ? row.project.path : row.project.name}</span>
          </Button>
          <span className="text-muted-foreground">/</span>
          <Button className="min-w-0 flex-1 justify-start! px-1!" tooltip={row.title}
            onClick={() => open(row.project, 'task/' + row.id)}>
            <span className="truncate">{row.title}</span>
          </Button>
          <SelectField label="Set status" value={row.column} disabled={busy || row.locked || s.readonly}
            items={columns.map(c => ({ value: c.id, label: c.name }))}
            onValueChange={value => move(row, value)} />
        </div>
      ))}
    </div>
  )
}
