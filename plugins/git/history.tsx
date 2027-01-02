import { VirtualRows } from './virtual'
import { Diff, type Preview } from './diff'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { GlyphArrowUp as ArrowUp, GlyphArrowDown as ArrowDown, GlyphGitMerge as GitMerge, GlyphFileText as FileText, GlyphGitCommitHorizontal as GitCommitHorizontal, GlyphSearch as Search } from '@studio/ui'
import { ActionTooltip, Button, Input, EmptyState, LoadingState } from '@studio/ui'
import type { Label } from './languages/messages'

export function Stats({ counts }: { counts: string[] }) {
  return counts[0] === '-' ? (
    <code className="secondary-text">—</code>
  ) : (
    <code className="git-stats">
      <span className="plus">+{counts[0]}</span>
      <span className="minus">−{counts[1]}</span>
    </code>
  )
}

export function Path({ file }: { file: string }) {
  const prefix = file.lastIndexOf('/') + 1
  return (
    <div className="git-path">
      <bdi>{file.slice(prefix)}</bdi>
      {prefix > 0 && <bdi className="secondary-text">{file.slice(0, prefix)}</bdi>}
    </div>
  )
}

// Follow parent IDs across rows, converging lanes at shared ancestors.
function graph(rows: string[][]) {
  let lanes: string[] = []
  return rows.map(([id, , parentList]) => {
    const parents = parentList.split(' ').filter(Boolean)
    const before = lanes.slice()
    const column = before.includes(id) ? before.indexOf(id) : before.length
    lanes = before.filter((v) => v !== id)
    lanes.splice(column, 0, ...parents.filter((p) => !lanes.includes(p)))
    const x = (i: number) => 7 + i * 12
    const color = (i: number) =>
      [
        'var(--status-info)',
        'var(--status-accent)',
        'var(--status-success)',
        'var(--status-warning)',
      ][i % 4]
    const edges = before
      .filter((v) => v !== id)
      .map((v) => [before.indexOf(v), lanes.indexOf(v), 0])
    if (before.includes(id)) edges.push([column, column, -1])
    for (const p of parents) edges.push([column, lanes.indexOf(p), 1])
    const width = x(Math.max(column + 1, before.length, lanes.length))
    return () => (
      <svg
        aria-hidden
        className="git-graph"
        style={{ width, height: 60 }}
        preserveAspectRatio="none"
        viewBox={`0 0 ${width} 60`}
      >
        {edges.map(([a, b, k], i) => (
          <path
            key={i}
            fill="none"
            stroke={color(k === 1 ? b : a)}
            strokeWidth="2"
            d={`M${x(a)} ${k === 1 ? 30 : 0} C${x(a)} ${k === 1 ? 46 : 24} ${x(b)} ${k === -1 ? 15 : 40} ${x(b)} ${k === -1 ? 30 : 60}`}
          />
        ))}
        <circle
          cx={x(column)}
          cy={30}
          r={4.5}
          fill={color(column)}
          stroke="var(--surface)"
          strokeWidth={1.5}
        />
      </svg>
    )
  })
}
export type Decorations = Record<string, { refs?: string[]; direction?: 'outgoing' | 'incoming' }>
type Props = {
  decorations?: Decorations
  paused: boolean
  pager: React.ReactNode
  filesPager: React.ReactNode
  totals: number[]
  filesCount?: number
  messagePager: React.ReactNode
  diffPager: React.ReactNode
  query: string
  search: (value: string) => void
  tools: (id: string) => React.ReactNode
  message?: string
  file: string
  preview?: Preview
  open: (path: string) => void
  rows: string[][]
  head: string
  selected: string
  summary?: string[][]
  choose: (id: string) => void
  t: (id: Label) => string
  locale: string
}
export function History({
  decorations,
  paused,
  pager,
  filesPager,
  totals,
  filesCount,
  messagePager,
  diffPager,
  query,
  search,
  tools,
  rows,
  head,
  selected,
  summary,
  choose,
  t,
  locale,
  message,
  file,
  preview,
  open,
}: Props) {
  const [filter, narrow] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const nodes = useMemo(() => graph(rows), [rows])
  const list = useMemo(
    () =>
      rows.map(([id, date, , author, subject, refs], index) => {
        const time = new Date(Number(date) * 1000)
        return {
          id,
          author,
          subject,
          refs,
          index,
          time,
          day: time.toLocaleDateString(locale, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          }),
        }
      }),
    [rows, locale],
  )
  const current = list.find((row) => row.id === selected) ?? list[0]
  useEffect(() => {
    if (current && selected !== current.id) choose(current.id)
    narrow('')
  }, [current?.id])
  // A later resize (e.g. the progress bar) must not undo manual scrolling.
  useLayoutEffect(() => {
    if (current)
      log.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [current?.id, query])

  function badges(id: string) {
    const { refs, direction } = decorations?.[id] ?? {}
    return (
      <>
        {direction === 'incoming' && (
          <ArrowDown size={14} data-git-tone="info" aria-label={t(direction)} />
        )}
        {direction === 'outgoing' && (
          <ArrowUp size={14} data-git-tone="success" aria-label={t(direction)} />
        )}
        {id === head && <span className="git-head">HEAD</span>}
        {refs?.map((ref) => {
          const kind = ref.startsWith('refs/tags/')
            ? 'tags'
            : ref.startsWith('refs/remotes/')
              ? 'remotes'
              : 'heads'
          const label = ref.slice(kind.length + 6)
          return (
            <ActionTooltip key={ref} label={t(kind) + ' · ' + label}>
              <span className="git-head" data-ref={kind}>
                {label}
              </span>
            </ActionTooltip>
          )
        })}
      </>
    )
  }
  const files = summary?.filter(([path]) =>
    path.toLowerCase().includes(filter.trim().toLowerCase()),
  )
  return (
    <div className="history-grid">
      <section className="git-pane git-log">
        <div className="git-bar git-filter">
          <Search size={15} aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder={t('findCommit')}
            aria-label={t('findCommit')}
          />
          <span className="git-count">{list.length}</span>
        </div>
        <div className="git-scroll" ref={log}>
          <VirtualRows rows={list} estimate={60}>
            {({ id, day, author, subject, index }, i) => (
              <div key={id}>
                <Button
                  className="git-entry"
                  data-index={i}
                  aria-pressed={current?.id === id}
                  onClick={() => choose(id)}
                  onKeyDown={(event) => {
                    if (
                      event.altKey ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.nativeEvent.isComposing
                    )
                      return
                    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
                    if (!step || !list[i + step]) return
                    event.preventDefault()
                    log.current
                      ?.querySelector<HTMLButtonElement>('[data-index="' + (i + step) + '"]')
                      ?.focus()
                    choose(list[i + step].id)
                  }}
                >
                  {!query.trim() && nodes[index]()}
                  <span className="git-caption">
                    <strong>{subject || id.slice(0, 9)}</strong>
                    <small>
                      {author} · {day} · {id.slice(0, 9)}
                    </small>
                  </span>
                  {rows[index][2].includes(' ') && (
                    <GitMerge size={14} aria-label={t('mergeCommit')} />
                  )}
                  {(id === head || decorations?.[id]) && (
                    <span className="git-badges">{badges(id)}</span>
                  )}
                </Button>
              </div>
            )}
          </VirtualRows>
          {pager}
          {!list.length && <EmptyState compact>{t(query ? 'noMatch' : 'empty')}</EmptyState>}
        </div>
      </section>
      {current && (
        <section className="git-pane" key={current.id}>
          <div className="git-summary">
            <div className="git-bar">
              <GitCommitHorizontal size={18} />
              <strong>{t('details')}</strong>
              <time className="git-push">{current.time.toLocaleString(locale)}</time>
            </div>
            <div className="git-bar">
              <strong>{current.author}</strong>
              {badges(current.id)}
            </div>
            <div className="git-message">
              {(current.id === selected && message) || current.subject}
              {messagePager}
            </div>
            <code className="secondary-text">{current.id}</code>
            {tools(current.id)}
            {summary && current.id === selected && (
              <>
                <div className="git-bar">
                  <strong>{t('changedFiles')}</strong>
                  <span className="git-count">{filesCount ?? summary.length}</span>
                  <span className="git-push" />
                  <Stats counts={totals.map(String)} />
                </div>
                {!!(totals[0] + totals[1]) && (
                  <div className="git-meter" aria-hidden>
                    {!!totals[0] && <i style={{ flex: totals[0] }} />}
                    {!!totals[1] && <i className="removed" style={{ flex: totals[1] }} />}
                  </div>
                )}
              </>
            )}
          </div>
          {!summary || selected !== current.id ? (
            !paused && <LoadingState compact>{t('loadingCommit')}</LoadingState>
          ) : (
            <>
              {summary.length > 5 && (
                <div className="git-bar git-filter">
                  <Search size={15} />
                  <Input
                    type="search"
                    aria-label={t('findFile')}
                    placeholder={t('findFile')}
                    value={filter}
                    onChange={(e) => narrow(e.target.value)}
                  />
                </div>
              )}
              <div className="git-scroll">
                <VirtualRows rows={files ?? []} pin={files?.findIndex(([path]) => path === file)}>
                  {([path, a, d]) => (
                    <div key={path}>
                      <Button
                        className="git-row git-open"
                        aria-expanded={path === file}
                        onClick={() => open(path === file ? '' : path)}
                      >
                        <FileText size={15} className="secondary-text" />
                        <Path file={path} />
                        <Stats counts={[a, d]} />
                      </Button>
                      {path === file && (!paused || preview !== undefined) && (
                        <Diff lines={preview} t={t} pager={diffPager} />
                      )}
                    </div>
                  )}
                </VirtualRows>
                {filesPager}
                {!files?.length && <EmptyState compact>{t(filter ? 'noMatch' : 'empty')}</EmptyState>}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  )
}
