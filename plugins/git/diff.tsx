import { VirtualRows } from './virtual'
import { useMemo, useState } from 'react'
import { EmptyState, LoadingState, InlineMessage, Button } from '@studio/ui'
import type { Label } from './languages/messages'

type Line = [number, number, string, boolean?]
export type Preview = Line[] | null

function pairs(lines: Line[]) {
  const rows: [Line?, Line?][] = []
  for (let i = 0; i < lines.length;) {
    const line = lines[i]
    if (line[0] && line[1]) {
      rows.push([line, line])
      i++
      continue
    }
    const left: Line[] = [],
      right: Line[] = []
    while (i < lines.length && (!lines[i][0] || !lines[i][1])) {
      const item = lines[i++]
      ;(item[0] ? left : right).push(item)
    }
    for (let j = 0; j < Math.max(left.length, right.length); j++) rows.push([left[j], right[j]])
  }
  return rows
}
// Highlight only the changed middle of a paired line. Keep Unicode code points intact.
function highlight(text: string, other?: Line) {
  if (!other || other[3]) return text
  const a = Array.from(text),
    b = Array.from(other[2].replace(/\r?\n$/, ''))
  let start = 0,
    end = 0
  const length = Math.min(a.length, b.length)
  while (start < length && a[start] === b[start]) start++
  while (end < length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  if ((!start && !end) || start + end === a.length) return text
  return (
    <>
      {a.slice(0, start).join('')}
      <mark>{a.slice(start, a.length - end).join('')}</mark>
      {a.slice(a.length - end).join('')}
    </>
  )
}
export function Diff({
  lines,
  t,
  pager,
}: {
  pager: React.ReactNode
  lines?: Preview
  t: (key: Label) => string
}) {
  const [split, set] = useState(() => window.innerWidth >= 1000)
  const { rows, partners } = useMemo(() => {
    const source = lines ?? []
    const aligned = pairs(source)
    const partners = new Map<Line, Line>()
    for (const [left, right] of aligned)
      if (left && right && left !== right) {
        partners.set(left, right)
        partners.set(right, left)
      }
    const items: [Line?, Line?][] = split ? aligned : source.map((line) => [line])
    let last = 0
    const rows = items.map(([left, right]) => {
      const number = left?.[0]
      const gap = number && last && number > last + 1
      if (number) last = number
      return { left, right, gap }
    })
    return { rows, partners }
  }, [lines, split])
  if (lines === undefined) return <LoadingState compact>{t('loadingDiff')}</LoadingState>
  if (lines === null)
    return (
      <InlineMessage kind="alert" tone="error" className="git-progress">
        {t('denied')}
      </InlineMessage>
    )
  if (!lines.length) return <EmptyState compact>{t('empty')}</EmptyState>
  function cell(line?: Line, side?: 0 | 1) {
    if (!line) return <div />
    const [a, b, text] = line
    const value = text.replace(/\r?\n$/, '')
    return (
      <div
        data-marker={/^(?:<{7}|>{7}|={7}|\|{7})(?: |$)/.test(value)}
        className={!a ? 'insert' : !b ? 'delete' : ''}
      >
        {side !== 1 && <span>{a || ''}</span>}
        {side !== 0 && <span>{b || ''}</span>}
        <i>{!a ? '+' : !b ? '−' : ' '}</i>
        {line[3] ? value : highlight(value, partners.get(line))}
        {!line[3] && !text.endsWith('\n') && ' ↵̸'}
      </div>
    )
  }
  return (
    <div className="git-diff">
      <div className="git-bar">
        {(['inline', 'split'] as const).map((key, i) => (
          <Button key={key} size="xs" aria-pressed={split === !!i} onClick={() => set(!!i)}>
            {t(key)}
          </Button>
        ))}
      </div>
      <div className="diff-lines" tabIndex={0}>
        <VirtualRows rows={rows} estimate={21} key={String(split)}>
          {({ left, right, gap }, i) => {
            return (
              <div key={i}>
                {!!gap && <div className="diff-gap">···</div>}
                <div className={split ? 'paired' : 'single'}>
                  {cell(left, split ? 0 : undefined)}
                  {split && cell(right, 1)}
                </div>
              </div>
            )
          }}
        </VirtualRows>
        {pager}
      </div>
    </div>
  )
}
