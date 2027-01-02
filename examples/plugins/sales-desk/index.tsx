import { useEffect, useState, useRef } from 'react'
import { useStudio, projectFiles } from '@studio/sdk/react'
import { Button } from '@studio/ui'

type Day = { date: string; count: number; sales: number; cost: number }
type Report = { days: Day[]; issues: string[] }
const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const amount = (v: unknown) =>
  Number.isSafeInteger(v) && Number(v) >= 0 && Number(v) <= 1e10

async function report(
  files: ReturnType<typeof projectFiles>,
  signal: AbortSignal,
): Promise<Report> {
  const days = new Map<string, Day>(),
    ids = new Set<string>(),
    issues: string[] = []
  const names = (await files.list('', signal))
    .filter((f) => !f.dir && f.name.toLowerCase().endsWith('.json'))
    .map((f) => f.name)
    .sort()
  for (const name of names) {
    const doc = await files.read(name, signal)
    let rows
    try {
      rows = JSON.parse(doc.text.replace(/^\uFEFF/, ''))
    } catch {
      issues.push(name + ' · Invalid JSON')
      continue
    }
    if (!Array.isArray(rows)) {
      issues.push(name + ' · Expected a JSON array')
      continue
    }
    rows.forEach((r, i) => {
      const date = r?.date
      if (
        typeof date !== 'string' ||
        !/^\d{4}-\d\d-\d\d$/.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date ||
        typeof r.id !== 'string' ||
        !r.id.trim() ||
        ids.has(r.id.trim()) ||
        !amount(r.sales) ||
        !amount(r.cost)
      ) {
        issues.push(
          name +
            ' #' +
            (i + 1) +
            (typeof r?.id === 'string' && ids.has(r.id.trim())
              ? ' · Duplicate ID'
              : ' · Invalid row'),
        )
        return
      }
      ids.add(r.id.trim())
      const day = days.get(date) ?? { date, count: 0, sales: 0, cost: 0 }
      day.count++
      day.sales += r.sales
      day.cost += r.cost
      if (!Number.isSafeInteger(day.sales) || !Number.isSafeInteger(day.cost))
        throw Error()
      days.set(date, day)
    })
  }
  return {
    days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    issues,
  }
}

function Sales() {
  const studio = useStudio()
  const [data, set] = useState<Report | null>(),
    [date, filter] = useState('')
  const retry = useRef<(() => void) | null>(null)
  useEffect(() => {
    const files = projectFiles(studio, 'orders')
    let current: AbortController | undefined
    function refresh() {
      current?.abort()
      const { signal } = (current = new AbortController())
      report(files, signal).then(
        (result) => {
          if (signal.aborted) return
          set(result)
          filter((d) => (result.days.some((row) => row.date === d) ? d : ''))
        },
        () => {
          if (!signal.aborted) set(null)
        },
      )
    }
    retry.current = refresh
    const stop = files.watch(refresh)
    refresh()
    return () => {
      retry.current = null
      current?.abort()
      stop()
    }
  }, [studio.api])
  if (!data)
    return (
      <section style={{ padding: 32 }}>
        <p role="status">
          {data === null
            ? 'Cannot read orders. Check that the orders folder exists and you have read access.'
            : 'Loading orders…'}
        </p>
        {data === null && (
          <Button
            onClick={() => {
              set(undefined)
              retry.current?.()
            }}
          >
            Retry
          </Button>
        )}
      </section>
    )
  const days = data.days.filter((d) => !date || d.date === date)
  const sales = days.reduce((s, d) => s + d.sales, 0),
    cost = days.reduce((s, d) => s + d.cost, 0)
  if (!Number.isSafeInteger(sales) || !Number.isSafeInteger(cost))
    return <p>Totals out of range</p>
  const peak = days.reduce((s, d) => Math.max(s, d.sales), 1)
  return (
    <section
      style={{
        height: '100%',
        overflow: 'auto',
        padding: 'clamp(16px,4vw,56px)',
      }}
    >
      <div style={{ maxWidth: 1060, margin: 'auto' }}>
        <small style={{ letterSpacing: 2 }}>OPERATIONS　 /　 USD</small>
        <h1 style={{ fontSize: 32, margin: '8px 0 24px' }}>Sales overview</h1>
        {!days.length ? (
          <p role="status">
            {data.issues.length
              ? 'No valid orders. Check the excluded records below.'
              : 'Add a JSON array of orders to the orders folder to see sales here.'}
          </p>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {['', ...data.days.map((d) => d.date)].map((d) => (
                <Button
                  key={d}
                  variant={date === d ? 'primary' : undefined}
                  aria-pressed={date === d}
                  onClick={() => filter(d)}
                >
                  {d || 'All dates'}
                </Button>
              ))}
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns:
                  'repeat(auto-fit,minmax(min(100%,210px),1fr))',
                gap: 16,
                margin: '24px 0',
              }}
            >
              {Object.entries({
                'Net sales': money(sales),
                'Gross profit': money(sales - cost),
                Orders: days.reduce((s, d) => s + d.count, 0),
              }).map(([title, value]) => (
                <div
                  key={title}
                  style={{
                    background:
                      'color-mix(in srgb, currentColor 5%, transparent)',
                    padding: 22,
                    borderRadius: 16,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {title}
                  <strong
                    style={{ display: 'block', fontSize: 28, marginTop: 10 }}
                  >
                    {value}
                  </strong>
                </div>
              ))}
            </div>
          </>
        )}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,340px),1fr))',
            gap: 32,
          }}
        >
          {!!days.length && (
            <div>
              <h2 style={{ fontSize: 20 }}>Daily sales</h2>
              {days.map((d) => (
                <div key={d.date} style={{ margin: '18px 0' }}>
                  {d.date} · {money(d.sales)}
                  <div
                    style={{
                      background: '#0d948822',
                      borderRadius: 6,
                      marginTop: 8,
                    }}
                  >
                    <div
                      style={{
                        height: 14,
                        borderRadius: 6,
                        background: '#0d9488',
                        width: (100 * d.sales) / peak + '%',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
          <div>
            <h2 style={{ fontSize: 20 }}>
              Excluded records · All dates ({data.issues.length})
            </h2>
            <p>
              Invalid files, invalid rows and repeated order IDs (first valid
              row wins).
            </p>
            {data.issues.map((issue) => (
              <div
                key={issue}
                style={{
                  overflowWrap: 'anywhere',
                  padding: '12px 0',
                  borderBottom: '1px solid #8883',
                  fontWeight: 500,
                }}
              >
                {issue}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
export default [{ slot: 'layout.content', id: 'sales-desk', view: Sales }]
