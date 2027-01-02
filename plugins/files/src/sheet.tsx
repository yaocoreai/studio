import { useEffect, useState, useMemo, useRef, type CSSProperties } from 'react'
import { ActionTooltip, IconButton, LoadingState, Shadcn, useLabels } from '@studio/ui'
import { copyText, useStudio } from '@studio/sdk/react'
import { PreviewControls } from './preview-slots'
import { GlyphCopy as Copy } from '@studio/ui'
import type { SheetPage as Page } from './sheet.worker'
import type { WorkSheet, CellAddress } from 'xlsx'
import { UnsupportedFile } from './file-summary'

function readStyles(bytes?: Uint8Array) {
  if (!bytes) return []
  const all = (node: Document | Element, tag: string) =>
    Array.from(node.getElementsByTagNameNS('*', tag))
  const attr = (node: Element | undefined, name = 'val') =>
    node?.getAttributeNS('*', name) ??
    Array.from(node?.attributes || []).find((a) => a.localName === name)?.value
  const color = (s?: string) => (s && /^[a-f\d]{6}$/i.test(s) ? '#' + s : undefined)
  const styles = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml')
  const fonts = all(styles, 'font'),
    fills = all(styles, 'fill')
  const xfs = Array.from(all(styles, 'cellXfs')[0]?.children || [])
  return xfs.map((xf): React.CSSProperties => {
    const font = fonts[Number(attr(xf, 'fontId'))],
      fill = fills[Number(attr(xf, 'fillId'))]
    const rgb = (e?: Element) => color(attr(e, 'rgb')?.slice(-6))
    const align = attr(all(xf, 'alignment')[0], 'horizontal')
    return {
      fontWeight: font && all(font, 'b').length ? 'bold' : undefined,
      fontStyle: font && all(font, 'i').length ? 'italic' : undefined,
      color: font && rgb(all(font, 'color')[0]),
      background: fill && rgb(all(fill, 'fgColor')[0]),
      textAlign: align === 'right' || align === 'center' || align === 'left' ? align : undefined,
    }
  })
}

export function Spreadsheet({
  bytes,
  zoom,
  tools,
}: {
  bytes: Uint8Array
  zoom: number
  tools: React.ReactNode
}) {
  const t = useLabels()
  const worker = useRef<Worker | null>(null)
  const [tabs, setTabs] = useState<string[]>([])
  const [styles, setStyles] = useState<CSSProperties[]>([])
  const [page, setPage] = useState<Page>()
  const [error, fail] = useState(false)
  useEffect(() => {
    setPage(undefined)
    fail(false)
    setTabs([])
    const task = new Worker('/sheet.js', { type: 'module' })
    worker.current = task
    task.onerror = () => fail(true)
    task.onmessage = ({ data }) => {
      if (data.error) fail(true)
      else if (data.names) {
        setTabs(data.names)
        setStyles(readStyles(data.styles))
      } else setPage(data)
    }
    const copy = bytes.slice()
    task.postMessage(copy, [copy.buffer])
    return () => {
      task.terminate()
      worker.current = null
    }
  }, [bytes])
  if (error) return <UnsupportedFile />
  if (!page) return <LoadingState>Reading…</LoadingState>
  return (
    <Grid
      key={page.name}
      page={page}
      styles={styles}
      zoom={zoom}
      tools={tools}
      selector={
        tabs.length > 1 && (
          <Shadcn.Select
            value={page.name}
            onValueChange={(name) => {
              if (name && name !== page.name) worker.current?.postMessage(name)
            }}
          >
            <Shadcn.SelectTrigger aria-label={t('Worksheet')} className="max-w-[min(14rem,35vw)] shrink-0">
              <Shadcn.SelectValue />
            </Shadcn.SelectTrigger>
            <Shadcn.SelectContent position="popper" align="start" collisionPadding={8}>
              {tabs.map((name) => (
                <Shadcn.SelectItem key={name} value={name}>{name}</Shadcn.SelectItem>
              ))}
            </Shadcn.SelectContent>
          </Shadcn.Select>
        )
      }
    />
  )
}

function column(index: number): string {
  return (
    (index < 26 ? '' : column(Math.floor(index / 26) - 1)) + String.fromCharCode(65 + (index % 26))
  )
}
function address({ r, c }: CellAddress) {
  return column(c) + (r + 1)
}
const value = (sheet: WorkSheet, key: string) => String(sheet[key]?.w ?? sheet[key]?.v ?? '')
const origin = { r: 0, c: 0 }
const cellStyle: CSSProperties = {
  position: 'absolute',
  overflow: 'hidden',
  whiteSpace: 'nowrap',
  padding: '0 7px',
  borderRight: '1px solid #e4e4e7',
  borderBottom: '1px solid #e4e4e7',
}
const header: CSSProperties = {
  ...cellStyle,
  zIndex: 2,
  background: '#f4f4f5',
  textAlign: 'center',
  color: '#52525b',
  fontWeight: 500,
}
function Grid({
  page: { rows, cols, sheet },
  styles,
  zoom,
  selector,
  tools,
}: {
  selector: React.ReactNode
  tools: React.ReactNode
  page: Page
  styles: CSSProperties[]
  zoom: number
}) {
  const { notice } = useStudio()
  const t = useLabels()
  const root = useRef<HTMLDivElement>(null)
  const [view, measure] = useState({ x: 0, y: 0, w: 0, h: 0 })
  const [widths, resize] = useState<Record<number, number>>({})
  const [start, select] = useState(origin)
  const [end, extend] = useState(origin)
  const scale = zoom / 100
  const height = Math.round(28 * scale),
    gutter = Math.round(72 * scale)
  const offsets = useMemo(() => {
    const x = [gutter]
    for (let i = 0; i < cols; i++)
      x.push(
        x[i] +
          Math.round(
            scale * (widths[i] ?? Math.max(60, Math.min(600, sheet['!cols']?.[i]?.wpx || 116))),
          ),
      )
    return x
  }, [widths, scale, cols, sheet, gutter])
  useEffect(() => {
    const el = root.current!
    const update = () =>
      measure({ x: el.scrollLeft, y: el.scrollTop, w: el.clientWidth, h: el.clientHeight })
    const observer = new ResizeObserver(update)
    observer.observe(el)
    el.addEventListener('scroll', update)
    update()
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', update)
    }
  }, [])
  // Browsers cap the scrollable height. Compress the scroll range, never the text.
  const total = (rows + 1) * height
  const scrollHeight = Math.min(total, 16000000)
  const shift = Math.round((view.y * (total - scrollHeight)) / Math.max(1, scrollHeight - view.h))
  const first = Math.max(0, Math.floor((view.y + shift) / height) - 3)
  const last = Math.min(rows, Math.ceil((view.y + shift + view.h) / height) + 3)
  const left = Math.max(0, offsets.findIndex((x) => x >= view.x) - 2)
  const right = offsets.findIndex((x) => x > view.x + view.w)
  const stop = right < 0 ? cols : Math.min(cols, right + 1)
  const topRow = Math.min(start.r, end.r),
    bottomRow = Math.max(start.r, end.r)
  const leftCol = Math.min(start.c, end.c),
    rightCol = Math.max(start.c, end.c)
  function selection() {
    if ((bottomRow - topRow + 1) * (rightCol - leftCol + 1) > 50000) return
    const lines: string[] = []
    let size = 0
    for (let r = topRow; r <= bottomRow; r++) {
      const fields = []
      for (let c = leftCol; c <= rightCol; c++) {
        const text = value(sheet, address({ r, c }))
        size += text.length
        if (size > 4000000) return
        fields.push(/[\t\r\n"]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text)
      }
      lines.push(fields.join('\t'))
    }
    return lines.join('\n')
  }
  async function copy() {
    const text = selection()
    if (text === undefined) return notice(t('Content too large'), 'warning')
    try {
      await copyText(text)
      notice(t('Copied'), 'success')
    } catch {
      notice(t('Copy failed. Check clipboard permissions.'), 'error')
    }
  }
  const cells: React.ReactNode[] = []
  function draw(s: CellAddress, e = s) {
    const { r, c } = s
    const key = address(s)
    const cell = sheet[key]
    const text = value(sheet, key)
    const active = r <= bottomRow && e.r >= topRow && c <= rightCol && e.c >= leftCol
    cells.push(
      <ActionTooltip key={key} label={text} dense>
        <div
          role="cell"
          data-cell={key}
          onMouseDown={(event) => {
            if (event.button === 0) {
              root.current?.focus({ preventScroll: true })
              if (!event.shiftKey) select(s)
              extend(s)
            }
          }}
          onMouseEnter={(event) => {
            if (event.buttons === 1) extend(s)
          }}
          style={{
            ...cellStyle,
            textAlign: cell?.t === 'n' ? 'right' : 'left',
            ...styles[cell?.styleId ?? 0],
            top: (r + 1) * height - shift,
            left: offsets[c],
            width: offsets[e.c + 1] - offsets[c],
            height: height * (e.r - r + 1),
            boxShadow: active ? 'inset 0 0 0 2px #059669, inset 0 0 0 100vmax #05966918' : undefined,
          }}
       >
          {text}
        </div>
      </ActionTooltip>,
    )
  }
  // Clip merge coverage to the visible window, keeping offscreen anchors visible.
  const covered = new Set<number>()
  for (const { s, e } of sheet['!merges'] ?? []) {
    if (s.r >= last || e.r < first || s.c >= stop || e.c < left) continue
    draw(s, e)
    for (let r = Math.max(s.r, first); r <= Math.min(e.r, last - 1); r++)
      for (let c = Math.max(s.c, left); c <= Math.min(e.c, stop - 1); c++) {
        if (covered.has(r * cols + c)) return <UnsupportedFile />
        covered.add(r * cols + c)
      }
  }
  for (let r = first; r < last; r++) {
    for (let c = left; c < stop; c++) if (!covered.has(r * cols + c)) draw({ r, c })
    cells.push(
      <div
        role="rowheader"
        key={'row' + r}
        style={{ ...header, left: view.x, width: gutter, top: (r + 1) * height - shift, height }}
      >
        {r + 1}
      </div>,
    )
  }
  for (let c = left; c < stop; c++) {
    const width = offsets[c + 1] - offsets[c]
    cells.push(
      <div
        role="columnheader"
        aria-label={column(c)}
        key={'col' + c}
        style={{ ...header, top: view.y, left: offsets[c], width, height }}
      >
        {column(c)}
        <ActionTooltip label={t('Resize column')}>
          <span
            role="separator"
            aria-orientation="vertical"
            style={{
              position: 'absolute',
              right: 0,
              top: 0,
              height: '100%',
              width: 8,
              cursor: 'col-resize',
              touchAction: 'none',
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              e.currentTarget.dataset.origin = String(e.clientX - width)
            }}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
              const next = (e.clientX - Number(e.currentTarget.dataset.origin)) / scale
              resize((old) => ({ ...old, [c]: Math.max(44, Math.min(900, next)) }))
            }}
          />
        </ActionTooltip>
      </div>,
    )
  }
  return (
    <>
      <PreviewControls
        tools={
          <>
            {selector}
            <IconButton label="Copy" onClick={copy}>
              <Copy />
            </IconButton>
            {tools}
          </>
        }
        status={
          <span className="flex items-center gap-3">
            <span className="font-medium">
              {address(start)}
              {address(start) !== address(end) && '–' + address(end)}
            </span>
            <span className="max-w-[min(18rem,25vw)] truncate select-text">
              {value(sheet, address(start))}
            </span>
            <span>{zoom}%</span>
          </span>
        }
      />
      <div
        ref={root}
        role="table"
        tabIndex={0}
        className="scroll flex-1 min-h-0 bg-white text-black select-none"
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
            e.preventDefault()
            void copy()
          }
        }}
      >
        <div
          style={{
            position: 'relative',
            width: offsets[cols],
            height: scrollHeight,
            overflow: 'clip',
            fontSize: 14 * scale,
            lineHeight: height + 'px',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {cells}
          <div style={{ ...header, top: view.y, left: view.x, width: gutter, height, zIndex: 3 }} />
        </div>
      </div>
    </>
  )
}
