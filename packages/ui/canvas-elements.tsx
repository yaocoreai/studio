import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { GlyphArrowLeft as ArrowLeft, GlyphArrowRight as ArrowRight, GlyphArrowLeftRight as ArrowLeftRight, GlyphCirclePlus as CirclePlus, GlyphMinus as Minus, GlyphStickyNote as StickyNote } from './glyphs'
import { canvasPoint, type Bounds, type Point, type Viewport } from '@studio/sdk/react'
import { IconButton, Shadcn as UI, useLabels } from './index'
import {
  routeLines,
  roundedPath,
  snapEnd,
  type CanvasLine,
  type LineKind,
  type LineEnd,
} from './canvas-lines'

const tools = [
  ['line', 'Straight line', Minus],
  ['right', 'Right arrow', ArrowRight],
  ['left', 'Left arrow', ArrowLeft],
  ['both', 'Double arrow', ArrowLeftRight],
] as const

type Options = {
  view: Viewport
  windows: ReadonlyMap<string, Bounds>
  lines: CanvasLine[]
  onChange: (lines: CanvasLine[]) => void
  onNote: () => void
  autoRoute?: boolean
  hidden?: boolean
  readOnly?: boolean
}
export function useCanvasElements(options: Options) {
  const t = useLabels()
  const [tool, choose] = useState<LineKind>()
  const disabled = !!(options.hidden || options.readOnly)
  useEffect(() => {
    if (disabled) choose(undefined)
  }, [disabled])
  const menu = (
    <UI.DropdownMenu>
      <UI.DropdownMenuTrigger asChild>
        <IconButton label={t('Add element')} disabled={disabled} aria-pressed={!!tool}>
          <CirclePlus />
        </IconButton>
      </UI.DropdownMenuTrigger>
      <UI.DropdownMenuContent align="end" collisionPadding={8}>
        <UI.DropdownMenuItem
          onSelect={() => {
            choose(undefined)
            options.onNote()
          }}
        >
          <StickyNote />
          {t('Note')}
        </UI.DropdownMenuItem>
        <UI.DropdownMenuSeparator />
        {tools.map(([kind, label, Icon]) => (
          <UI.DropdownMenuItem key={kind} onSelect={() => choose(kind)}>
            <Icon />
            {t(label)}
          </UI.DropdownMenuItem>
        ))}
      </UI.DropdownMenuContent>
    </UI.DropdownMenu>
  )
  const layer = !options.hidden && (
    <LineLayer {...options} tool={disabled ? undefined : tool} finish={() => choose(undefined)} />
  )
  return { menu, layer }
}

type Part = 'start' | 'end' | 'body' | 'new'
type Drag = { pointer: number; initial: CanvasLine; part: Part; from: Point }
function LineLayer({
  view,
  windows,
  autoRoute,
  lines,
  onChange,
  readOnly,
  tool,
  finish,
}: Options & { tool?: LineKind; finish: () => void }) {
  const ref = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const [draft, preview] = useState<CanvasLine>()
  const [selected, select] = useState<string>()
  const [hover, hint] = useState<LineEnd>()
  function cancel() {
    const pointer = drag.current?.pointer
    drag.current = null
    if (pointer !== undefined && ref.current?.hasPointerCapture(pointer))
      ref.current.releasePointerCapture(pointer)
    preview(undefined)
    select(undefined)
    hint(undefined)
    finish()
  }
  useEffect(() => {
    if (readOnly) cancel()
  }, [readOnly])
  useEffect(() => {
    if (!tool && !selected && !draft) return
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        cancel()
      } else if (
        !readOnly &&
        selected &&
        !drag.current &&
        document.activeElement === ref.current &&
        (e.key === 'Delete' || e.key === 'Backspace')
      ) {
        e.preventDefault()
        e.stopPropagation()
        onChange(lines.filter((line) => line.id !== selected))
        cancel()
      }
    }
    function outside(e: globalThis.PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) cancel()
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('blur', cancel)
    }
  })
  function point(e: PointerEvent) {
    const rect = ref.current!.getBoundingClientRect()
    return canvasPoint(view, {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    })
  }
  function begin(e: PointerEvent, line?: CanvasLine, part: Part = 'new') {
    if (readOnly || e.button !== 0 || drag.current || (!line && !tool)) return
    e.preventDefault()
    e.stopPropagation()
    const from = point(e)
    const start = snapEnd(from, windows, view.z)
    const initial = line ?? {
      id: crypto.randomUUID(),
      kind: tool!,
      start,
      end: start,
    }
    ref.current!.focus({ preventScroll: true })
    // Keep the surface hit-testable while crossing embedded file frames.
    ref.current!.style.pointerEvents = 'auto'
    ref.current!.setPointerCapture(e.pointerId)
    drag.current = { pointer: e.pointerId, part, initial, from }
    select(initial.id)
    preview(line ?? initial)
    hint(undefined)
  }
  function update(e: PointerEvent, g: Drag) {
    const { initial, part, from } = g
    const p = point(e)
    if (part === 'body') {
      const shift = (a: Point) => ({
        x: a.x + p.x - from.x,
        y: a.y + p.y - from.y,
      })
      return {
        ...initial,
        start: shift(initial.start),
        end: shift(initial.end),
      }
    }
    const key = part === 'start' ? 'start' : 'end'
    const origin = key === 'start' ? initial.end : initial.start
    return {
      ...initial,
      [key]: snapEnd(p, windows, view.z, e.shiftKey ? origin : undefined),
    }
  }
  function end(e: PointerEvent) {
    const g = drag.current
    if (!g || g.pointer !== e.pointerId) return
    drag.current = null
    preview(undefined)
    hint(undefined)
    finish()
    if (readOnly) return
    const p = point(e)
    if (Math.hypot(p.x - g.from.x, p.y - g.from.y) * view.z < 2) {
      if (g.part === 'new') select(undefined)
      return
    }
    const line = update(e, g)
    if (Math.hypot(line.start.x - line.end.x, line.start.y - line.end.y) * view.z < 5) {
      if (g.part === 'new') select(undefined)
      return
    }
    onChange(g.part === 'new' ? [...lines, line] : lines.map((l) => (l.id === line.id ? line : l)))
  }
  const screen = ({ x, y }: Point) => ({
    x: view.x + x * view.z,
    y: view.y + y * view.z,
  })
  const shown = !draft
    ? lines
    : drag.current?.part === 'new'
      ? [...lines, draft]
      : lines.map((l) => (l.id === draft.id ? draft : l))
  const paths = autoRoute ? routeLines(shown, windows) : undefined
  const highlight = hover?.anchor ? screen(hover) : undefined
  return (
    <svg
      ref={ref}
      tabIndex={-1}
      data-canvas-lines=""
      data-drawing={tool}
      className="absolute inset-0 z-[2] h-full w-full touch-none outline-none text-foreground"
      style={{
        pointerEvents: tool || draft ? 'auto' : 'none',
        cursor: tool ? 'crosshair' : undefined,
      }}
      onPointerDown={(e) => begin(e)}
      onPointerMove={(e) => {
        const g = drag.current
        if (g && g.pointer === e.pointerId) preview(update(e, g))
        else if (tool && !g) hint(snapEnd(point(e), windows, view.z))
      }}
      onPointerLeave={() => hint(undefined)}
      onPointerUp={end}
      onLostPointerCapture={() => {
        if (drag.current) cancel()
      }}
      onPointerCancel={cancel}
    >
      {shown.map((line, index) => {
        const route = paths?.[index]
        const points = (route?.points ?? [line.start, line.end]).map(screen)
        const a = points[0],
          b = points[points.length - 1]
        const active = selected === line.id
        const angle = (a: Point, b: Point) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
        const len = Math.min(autoRoute ? 6 : 10, Math.hypot(a.x - b.x, a.y - b.y) * 0.35)
        const hit = !readOnly && !tool
        const coords = { x1: a.x, y1: a.y, x2: b.x, y2: b.y }
        const Shape = autoRoute ? 'path' : 'line'
        const geometry = route ? { d: roundedPath(points, route.radius * view.z) } : coords
        function arrow(p: Point, rotation: number) {
          return (
            <path
              transform={'translate(' + p.x + ' ' + p.y + ') rotate(' + rotation + ')'}
              d={'M' + -len + ' ' + -len * 0.5 + ' L0 0 L' + -len + ' ' + len * 0.5}
            />
          )
        }
        return (
          <g
            key={line.id}
            data-line={line.kind}
            fill="none"
            stroke={autoRoute && !active ? '#A1A1AA' : 'currentColor'}
            strokeWidth={autoRoute ? 1 : 2}
            strokeLinecap="round"
            strokeLinejoin="round"
            pointerEvents="none"
            className={active ? 'text-blue-500' : undefined}
          >
            <Shape {...geometry} data-line-stroke="" />
            {(line.kind === 'left' || line.kind === 'both') && arrow(a, angle(points[1], a))}
            {(line.kind === 'right' || line.kind === 'both') &&
              arrow(b, angle(points[points.length - 2], b))}
            {hit && (
              <Shape
                {...geometry}
                data-line-body=""
                stroke="transparent"
                strokeWidth={12}
                pointerEvents="stroke"
                cursor="move"
                onPointerDown={(e) =>
                  begin(
                    e,
                    route
                      ? {
                          ...line,
                          start: route.points[0],
                          end: route.points[route.points.length - 1],
                        }
                      : line,
                    'body',
                  )
                }
              />
            )}
            {active &&
              (['start', 'end'] as const).map((part) => {
                const p = part === 'start' ? a : b
                const attached = !!line[part].anchor
                return (
                  <circle
                    key={part}
                    data-end={part}
                    data-attached={attached}
                    cx={p.x}
                    cy={p.y}
                    r={5}
                    fill={attached ? 'currentColor' : 'var(--surface)'}
                    stroke={attached ? 'var(--surface)' : 'currentColor'}
                    pointerEvents={hit ? 'all' : 'none'}
                    cursor="crosshair"
                    onPointerDown={(e) => begin(e, line, part)}
                  />
                )
              })}
          </g>
        )
      })}
      {highlight && (
        <circle
          cx={highlight.x}
          cy={highlight.y}
          r="6"
          className="fill-blue-500 stroke-background"
          pointerEvents="none"
        />
      )}
    </svg>
  )
}
