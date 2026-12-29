import { indexFile, readIndex, parseBoard } from './model'
import { useStudio, useData, type Item } from '@studio/sdk'
import { Button, EmptyState, LoadingState, ErrorState } from '@studio/ui'
import { Circle, CircleDot, ListTodo } from 'lucide-react'

export function Tasks() {
  const s = useStudio()
  const { data, error } = useData(async () => {
    const { folders, partial: incomplete } = await s.api('overview', { foldersOnly: true })
    const projects = (folders as Item[]).filter((item) =>
      s.registry.get('project.types', { item }).some((type) => type.owner==='document' && type.id === 'ai'),
    )
    const excluded = (s.config.fileRules?.indexFiles ?? '.DS_Store, Thumbs.db')
      .split(/[,，]/).some((name: string) => name.trim().toLowerCase() === indexFile.toLowerCase())
    const rows: { project: Item; title: string; stage: number }[] = []
    if (excluded) return { rows, partial: false }
    let partial = incomplete || projects.length > 30
    for (const project of projects.slice(0, 30)) {
      try {
        const files: Item[] = await s.api('list', { path: project.path })
        for (const file of files.filter((f) => !f.dir && !f.blocked && f.name === indexFile)) {
          const board = parseBoard(readIndex((await s.api('read', { path: file.path })).text).board)
          for (const task of board.cards) {
            const stage = board.columns.findIndex((c) => c.id === task.column)
            if (!board.columns[stage].done)
              rows.push({
                project,
                title: task.title,
                stage,
              })
          }
        }
      } catch {
        partial = true
      }
    }
    return { rows, partial }
  }, [s.registry, s.config.fileRules?.indexDirectories, s.config.fileRules?.indexFiles])
  if (!data)
    return error ? <ErrorState>{error}</ErrorState> : <LoadingState>Loading…</LoadingState>
  return (
    <div className="scroll overflow-auto h-full">
      {data.partial && <small>Showing tasks from a subset of projects</small>}
      {!data.rows.length && (
        <EmptyState className="h-full" icon={<ListTodo />}>
          No open tasks
        </EmptyState>
      )}
      {data.rows.map(({ project, title, stage }, index) => (
        <Button
          className="w-full justify-start! pl-0! text-left"
          key={index}
          onClick={() => {
            s.set('openRequest', { ...project, view: 'board' })
            s.navigate('explorer')
          }}
        >
          {stage ? <CircleDot /> : <Circle />}
          <span className="truncate">{title}</span>
          <small className="ml-auto truncate">{project.name}</small>
        </Button>
      ))}
    </div>
  )
}
