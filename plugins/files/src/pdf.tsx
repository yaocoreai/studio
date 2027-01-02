import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy, PDFPageProxy, TextLayer } from 'pdfjs-dist'
import { GlyphChevronLeft as ChevronLeft, GlyphChevronRight as ChevronRight, GlyphZoomIn as ZoomIn, GlyphZoomOut as ZoomOut, GlyphMoveHorizontal as MoveHorizontal } from '@studio/ui'
import { IconButton, Input, LoadingState } from '@studio/ui'
import { UnsupportedFile } from './file-summary'
import { PreviewControls } from './preview-slots'

type Book = { doc: PDFDocumentProxy; first: PDFPageProxy; Layer: typeof TextLayer }

// PDF.js positions transparent glyphs over the canvas using these CSS variables.
const textStyles = `
.pdf-text { position:absolute; inset:0; overflow:hidden; line-height:1; text-align:initial;
  text-size-adjust:none; transform-origin:0 0; }
.pdf-text :is(span,br) { position:absolute; white-space:pre; color:transparent;
  cursor:text; transform-origin:0 0; user-select:text; }
.pdf-text .markedContent { display:contents }
.pdf-text span:not(.markedContent) {
  font-size:calc(var(--total-scale-factor) * var(--min-font-size,1) * var(--font-height,0px));
  transform:rotate(var(--rotate,0deg)) scaleX(var(--scale-x,1)) scale(calc(1 / var(--min-font-size,1)));
}
.pdf-text ::selection { background:rgba(60,130,240,.32); color:transparent }
`

function Sheet({
  book,
  number,
  width,
  zoom,
  root,
}: {
  book: Book
  number: number
  width: number
  zoom: number | null
  root: HTMLDivElement
}) {
  const box = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const [page, setPage] = useState<PDFPageProxy>()
  const [failed, fail] = useState(false)
  const size = (page ?? book.first).getViewport({ scale: 1 })
  const scale = zoom ?? width / size.width
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), {
      root,
      rootMargin: '400px 0px',
    })
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [root])
  useEffect(() => {
    if (!near || page) return
    let active = true
    book.doc.getPage(number).then(
      (p) => {
        if (active) setPage(p)
      },
      () => {
        if (active) fail(true)
      },
    )
    return () => {
      active = false
    }
  }, [book, number, near, page])
  useEffect(() => {
    if (!near || !page || failed) return
    const el = box.current!
    const viewport = page.getViewport({ scale })
    const { width: w, height: h } = viewport
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      Math.sqrt(16000000 / (w * h)),
      8192 / Math.max(w, h),
    )
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(w * ratio))
    canvas.height = Math.max(1, Math.floor(h * ratio))
    canvas.style.cssText = 'width:100%;height:100%;display:block'
    const task = page.render({
      canvas,
      viewport,
      transform: [canvas.width / w, 0, 0, canvas.height / h, 0, 0],
    })
    const text = document.createElement('div')
    text.className = 'pdf-text'
    text.style.setProperty('--total-scale-factor', String(scale * page.userUnit))
    el.append(canvas, text)
    let active = true
    let layer: TextLayer | undefined
    task.promise
      .then(
        () => {
          if (!active) return
          layer = new book.Layer({
            container: text,
            viewport,
            textContentSource: page.streamTextContent(),
          })
          return layer.render()
        },
        () => {
          if (active) fail(true)
        },
      )
      .catch(() => text.replaceChildren())
    return () => {
      active = false
      task.cancel()
      layer?.cancel()
      canvas.remove()
      text.remove()
      canvas.width = canvas.height = 0
      page.cleanup()
    }
  }, [near, page, scale, book, failed])
  return (
    <div
      ref={box}
      data-pdf-page={number}
      className="relative mx-auto bg-white shadow"
      style={{ width: size.width * scale, height: size.height * scale, overflow: 'hidden' }}
    >
      {failed && <UnsupportedFile />}
    </div>
  )
}

function Reader({ book }: { book: Book }) {
  const [root, mount] = useState<HTMLDivElement | null>(null)
  const [width, resize] = useState(0)
  const [zoom, setZoom] = useState<number | null>(null)
  const [page, go] = useState(1)
  const count = book.doc.numPages
  const sheet = (n: number) => root?.children[n - 1] as HTMLElement | undefined
  const current = zoom ?? width / book.first.getViewport({ scale: 1 }).width
  const jump = (n: number) => {
    const target = sheet(Math.max(1, Math.min(count, n)))
    if (root && target) root.scrollTop = target.offsetTop - 12
  }
  useLayoutEffect(() => {
    if (!root) return
    const observer = new ResizeObserver(() => resize(Math.max(1, root.clientWidth - 24)))
    observer.observe(root)
    return () => observer.disconnect()
  }, [root])
  const anchor = useRef({ index: 1, fraction: 0 })
  useLayoutEffect(() => {
    const { index, fraction } = anchor.current
    const row = sheet(index)
    if (root && row) root.scrollTop = row.offsetTop + fraction * row.offsetHeight - 12
  }, [width, zoom])
  function track() {
    if (!root || !width) return
    let lo = 1,
      hi = count
    const y = root.scrollTop + Math.min(120, root.clientHeight / 2)
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2)
      if (sheet(mid)!.offsetTop <= y) lo = mid
      else hi = mid - 1
    }
    const row = sheet(lo)!
    anchor.current = {
      index: lo,
      fraction: (root.scrollTop + 12 - row.offsetTop) / row.offsetHeight,
    }
    go(lo)
  }
  return (
    <>
      <style>{textStyles}</style>
      <PreviewControls
        status={page + ' / ' + count + ' · ' + Math.round(current * 100) + '%'}
        tools={
          <>
            <IconButton label="Previous page" disabled={page === 1} onClick={() => jump(page - 1)}>
              <ChevronLeft />
            </IconButton>
            <Input
              key={page}
              aria-label="Page navigation"
              className="w-14 shrink-0 text-center"
              defaultValue={page}
              inputMode="numeric"
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
              onBlur={(e) => {
                const n = Number(e.currentTarget.value)
                if (Number.isInteger(n) && n > 0) jump(n)
                e.currentTarget.value = String(page)
              }}
            />
            <span>/{count}</span>
            <IconButton label="Next page" disabled={page === count} onClick={() => jump(page + 1)}>
              <ChevronRight />
            </IconButton>
            <IconButton
              label="Zoom out"
              disabled={current <= 0.1}
              onClick={() => setZoom(Math.max(0.1, current / 1.25))}
            >
              <ZoomOut />
            </IconButton>
            <IconButton label="Fit to width" onClick={() => setZoom(null)}>
              <MoveHorizontal />
            </IconButton>
            <IconButton
              label="Zoom in"
              disabled={current >= 5}
              onClick={() => setZoom(Math.min(5, current * 1.25))}
            >
              <ZoomIn />
            </IconButton>
          </>
        }
      />
      <div
        className="scroll relative p-3 space-y-3"
        style={{ height: '100%', background: 'rgba(127,127,127,.13)', scrollbarGutter: 'stable' }}
        ref={mount}
        onScroll={track}
      >
        {root &&
          width > 0 &&
          Array.from({ length: count }, (_, i) => (
            <Sheet key={i} book={book} root={root} width={width} zoom={zoom} number={i + 1} />
          ))}
      </div>
    </>
  )
}

export function PDF({ bytes }: { bytes: Uint8Array }) {
  const [book, load] = useState<Book>()
  const [failed, fail] = useState(false)
  useEffect(() => {
    let active = true
    let task: ReturnType<typeof import('pdfjs-dist').getDocument> | undefined
    load(undefined)
    fail(false)
    import('pdfjs-dist')
      .then(async (pdf) => {
        if (!active) return
        pdf.GlobalWorkerOptions.workerSrc = '/pdf.worker.mjs'
        task = pdf.getDocument({ data: bytes.slice() })
        const doc = await task.promise
        const first = await doc.getPage(1)
        if (active) load({ doc, first, Layer: pdf.TextLayer })
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
      void task?.destroy()
    }
  }, [bytes])
  if (failed) return <UnsupportedFile />
  return book ? <Reader book={book} /> : <LoadingState>Reading…</LoadingState>
}
