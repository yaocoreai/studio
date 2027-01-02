import { useLayoutEffect, useRef, useState } from 'react'
import { useStudio, type Point } from '@studio/sdk/react'
import { useLabels, Button, IconButton, Shadcn } from '@studio/ui'
import { Glyph } from './icons'

type Line = 'curve' | 'rounded' | 'straight'
type Layout = 'right' | 'left' | 'both'
export function useAppearance(path: string, defaults: { line?: string; layout?: string }) {
  const key = 'mindmap.appearance:' + path
  const studio = useStudio()
  const value =
    studio.state[key] ??
    (defaults.layout || defaults.line ? defaults : studio.state['mindmap.appearance'])
  const line: Line = value?.line === 'rounded' || value?.line === 'straight' ? value.line : 'curve'
  const layout: Layout =
    value?.layout === 'left' || value?.layout === 'both' ? value.layout : 'right'
  const t = useLabels()
  const labels = {
    curve: t('Bézier'),
    rounded: t('Rounded'),
    straight: t('Straight'),
    right: t('Right'),
    left: t('Left'),
    both: t('Both sides'),
  }
  const title = t('Map style')
  function options(heading: string, choices: (Layout | Line)[]) {
    return (
      <div role="group" aria-label={heading}>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 7 }}>{heading}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 5 }}>
          {choices.map((choice) => {
            const selected = choice === layout || choice === line
            const next =
              choice === 'left' || choice === 'right' || choice === 'both'
                ? { line, layout: choice }
                : { line: choice, layout }
            return (
              <Button
                key={choice}
                aria-pressed={selected}
                variant="outline"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  height: 'auto',
                  minHeight: 68,
                  borderColor: selected ? 'var(--ink)' : undefined,
                  background: selected ? 'var(--hover)' : undefined,
                  padding: '8px 2px',
                  fontSize: 12,
                  gap: 5,
                  whiteSpace: 'normal',
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
                onClick={() => studio.set(key, next)}
              >
                <Sample choice={choice} />
                {labels[choice]}
              </Button>
            )
          })}
        </div>
      </div>
    )
  }
  const menu = (
    <Shadcn.Popover>
      <Shadcn.PopoverTrigger asChild>
        <IconButton label={title}>
          <Glyph name="style" />
        </IconButton>
      </Shadcn.PopoverTrigger>
      <Shadcn.PopoverContent
        aria-label={title}
        align="end"
        collisionPadding={8}
        sideOffset={6}
        style={{
          width: 'min(300px, calc(100vw - 16px))',
          maxHeight: 'var(--radix-popover-content-available-height)',
          overflowY: 'auto',
          display: 'grid',
          gap: 14,
          padding: 14,
        }}
      >
        {options(t('Connections'), ['curve', 'rounded', 'straight'])}
        {options(t('Layout'), ['right', 'left', 'both'])}
      </Shadcn.PopoverContent>
    </Shadcn.Popover>
  )
  return { line, layout, menu, key }
}

function Sample({ choice }: { choice: Line | Layout }) {
  const side = choice === 'left' || choice === 'right' || choice === 'both'
  return (
    <svg
      viewBox="0 0 56 28"
      style={{ width: 48, height: 24, maxWidth: '100%' }}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {side ? (
        <g transform={choice === 'left' ? 'translate(56 0) scale(-1 1)' : undefined}>
          <rect
            x={choice === 'both' ? 22 : 6}
            y="10"
            width="12"
            height="8"
            rx="2"
            fill="currentColor"
          />
          <path
            d={
              choice === 'both'
                ? 'M34 14 C39 14 38 6 43 6 M34 14 C39 14 38 22 43 22 M22 14 C17 14 18 6 13 6 M22 14 C17 14 18 22 13 22'
                : 'M18 14 C32 14 29 6 43 6 M18 14 C32 14 29 22 43 22'
            }
          />
          {[6, 22].map((y) => (
            <g key={y}>
              <rect x="43" y={y - 3} width="9" height="6" rx="2" />
              {choice === 'both' && <rect x="4" y={y - 3} width="9" height="6" rx="2" />}
            </g>
          ))}
        </g>
      ) : (
        <>
          <circle cx="6" cy="23" r="2" />
          <path d={connector(choice, { x: 8, y: 23 }, { x: 48, y: 5 })} />
          <circle cx="50" cy="5" r="2" />
        </>
      )}
    </svg>
  )
}

function connector(line: Line, a: Point, b: Point) {
  const start = 'M' + a.x + ' ' + a.y
  if (line === 'straight' || Math.abs(a.y - b.y) < 0.1) return start + 'L' + b.x + ' ' + b.y
  const mid = (a.x + b.x) / 2
  if (line === 'curve')
    return start + 'C' + mid + ' ' + a.y + ' ' + mid + ' ' + b.y + ' ' + b.x + ' ' + b.y
  const radius = Math.min(12, Math.abs(b.y - a.y) / 2, Math.abs(mid - a.x))
  const dx = Math.sign(b.x - a.x) * radius,
    dy = Math.sign(b.y - a.y) * radius
  return (
    start +
    'H' +
    (mid - dx) +
    'Q' +
    mid +
    ' ' +
    a.y +
    ' ' +
    mid +
    ' ' +
    (a.y + dy) +
    'V' +
    (b.y - dy) +
    'Q' +
    mid +
    ' ' +
    b.y +
    ' ' +
    (mid + dx) +
    ' ' +
    b.y +
    'H' +
    b.x
  )
}

type Edge = { id: string; d: string; color: string }
export function Connections({
  line,
  layout,
  root,
  foldVersion,
  zoom,
  input,
}: {
  line: Line
  layout: Layout
  root: object
  foldVersion: number
  zoom: number
  input: boolean
}) {
  const ref = useRef<SVGSVGElement>(null)
  const [edges, setEdges] = useState<Edge[]>([])
  // Measure this view's nodes in the SVG coordinate system, including fractional CSS zoom.
  useLayoutEffect(() => {
    const svg = ref.current!
    const nodes = Array.from(svg.parentElement!.querySelectorAll<HTMLElement>('[data-topic]'))
    function measure() {
      const matrix = svg.getScreenCTM()?.inverse()
      if (!matrix || !svg.clientWidth) return
      const boxes = new Map(nodes.map((el) => [el.dataset.topic!, el.getBoundingClientRect()]))
      const paths: Edge[] = []
      for (const el of nodes) {
        const id = el.dataset.topic!
        if (!id) continue
        const parent = boxes.get(id.split('.').slice(0, -1).join('.'))!
        const child = boxes.get(id)!
        const left = child.left < parent.left
        const from = new DOMPoint(
          left ? parent.left : parent.right,
          parent.top + parent.height / 2,
        ).matrixTransform(matrix)
        const to = new DOMPoint(
          left ? child.right : child.left,
          child.top + child.height / 2,
        ).matrixTransform(matrix)
        paths.push({ id, d: connector(line, from, to), color: el.dataset.color! })
      }
      setEdges(paths)
    }
    measure()
    const observer = new ResizeObserver(measure)
    nodes.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [line, layout, root, foldVersion, zoom, input])
  return (
    <svg
      ref={ref}
      data-connections={line}
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
      fill="none"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      {edges.map((edge) => (
        <path key={edge.id} data-edge={edge.id} d={edge.d} stroke={edge.color} />
      ))}
    </svg>
  )
}
