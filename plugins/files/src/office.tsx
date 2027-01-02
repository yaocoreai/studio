import { Word } from './word'
import { Spreadsheet } from './sheet'
import { useState } from 'react'
import { IconButton } from '@studio/ui'
import { useStudio, type Item } from '@studio/sdk/react'
import { GlyphZoomIn as ZoomIn, GlyphZoomOut as ZoomOut, GlyphRotateCcw as RotateCcw } from '@studio/ui'
import { OptionalOffice } from './onlyoffice'
import { PreviewControls } from './preview-slots'
import { UnsupportedFile } from './file-summary'
import { LoadingState } from '@studio/ui'
import { useData } from '@studio/sdk/react'
async function unpack(bytes: Uint8Array) {
  const { unzipSync } = await import('fflate')
  let total = 0,
    count = 0
  return unzipSync(bytes, {
    filter(entry) {
      if (++count > 5000) throw Error('Too many archive entries')
      if (entry.name.endsWith('/') || /(^|[\\/])\.\.([\\/]|$)|^\/|^__proto__$/.test(entry.name))
        return false
      if (
        !/^(?:ppt\/media\/[\w.-]+\.(?:png|jpe?g)|ppt\/slides\/_rels\/slide\d+\.xml\.rels)$/i.test(
          entry.name,
        ) &&
        !/^(ppt\/presentation|ppt\/slides\/slide\d+)\.xml$/.test(entry.name)
      )
        return false
      total += entry.originalSize
      if (total > 64 * 1024 * 1024) throw Error('Extracted data exceeds 64 MB')
      return true
    },
  })
}
function readSlides(parts: Record<string, Uint8Array>) {
  const xml = (key: string) => {
    const text = new TextDecoder().decode(parts[key])
    if (/<!DOCTYPE/i.test(text)) throw Error('Document type declarations are unsupported')
    const doc = new DOMParser().parseFromString(text, 'application/xml')
    if (doc.querySelector('parsererror')) throw Error('Invalid document format')
    return doc
  }
  const all = (node: Document | Element, tag: string) =>
    Array.from(node.getElementsByTagNameNS('*', tag))
  const attr = (node: Element | undefined, name = 'val') =>
    node?.getAttributeNS('*', name) ??
    Array.from(node?.attributes || []).find((a) => a.localName === name)?.value
  const val = (node: Element, tag: string) => attr(all(node, tag)[0])
  const color = (s?: string) => (s && /^[a-f\d]{6}$/i.test(s) ? '#' + s : undefined)
  const slideSize = parts['ppt/presentation.xml']
    ? all(xml('ppt/presentation.xml'), 'sldSz')[0]
    : undefined
  const width = Number(attr(slideSize, 'cx')) || 12192000,
    height = Number(attr(slideSize, 'cy')) || 6858000
  function paragraph(p: Element, index: number, slide = false) {
    const align = val(p, 'jc') || attr(all(p, 'pPr')[0], 'algn')
    const heading = /heading|title/i.test(val(p, 'pStyle') || '')
    const runs = all(p, 'r')
    return (
      <p
        key={index}
        style={{
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          minHeight: '1em',
          lineHeight: slide ? 1.2 : 1.65,
          marginBottom: slide ? 0 : '0.55em',
          fontWeight: heading ? 700 : undefined,
          fontSize: heading ? '1.45em' : undefined,
          textAlign:
            align === 'center' || align === 'ctr'
              ? 'center'
              : align === 'right' || align === 'r'
                ? 'right'
                : align === 'both'
                  ? 'justify'
                  : 'left',
        }}
      >
        {(runs.length ? runs : [p]).map((r, i) => {
          const pr = all(r, 'rPr')[0]
          const flag = (key: string) =>
            attr(pr, key) === '1' ||
            all(r, key).some((e) => !['0', 'false', 'none'].includes(attr(e) || ''))
          const size = Number(slide ? attr(pr, 'sz') : val(r, 'sz')) / (slide ? 100 : 2)
          return (
            <span
              key={i}
              style={{
                fontSize:
                  size > 0 && size <= 144
                    ? slide
                      ? (size * 1270000) / width + 'cqw'
                      : size + 'pt'
                    : undefined,
                fontWeight: flag('b') ? 'bold' : undefined,
                fontStyle: flag('i') ? 'italic' : undefined,
                textDecoration: flag('u')
                  ? 'underline'
                  : flag('strike')
                    ? 'line-through'
                    : undefined,
                color: color(val(r, 'color') || val(r, 'srgbClr')),
              }}
            >
              {embedded(r)}
              {Array.from(r.getElementsByTagName('*'))
                .map((n) =>
                  n.localName === 't'
                    ? n.textContent
                    : n.localName === 'tab'
                      ? '\t'
                      : n.localName === 'br'
                        ? '\n'
                        : '',
                )
                .join('')}
            </span>
          )
        })}
      </p>
    )
  }
  function table(tbl: Element, i: number) {
    return (
      <table key={i} className="border-collapse w-full">
        <tbody>
          {all(tbl, 'tr')
            .slice(0, 500)
            .map((row, j) => (
              <tr key={j}>
                {Array.from(row.children)
                  .filter((n) => n.localName === 'tc')
                  .slice(0, 100)
                  .map((cell, k) => (
                    <td
                      className="p-2 border"
                      key={k}
                      colSpan={Math.min(100, Number(val(cell, 'gridSpan')) || 1)}
                      style={{ background: color(attr(all(cell, 'shd')[0], 'fill')) }}
                    >
                      {all(cell, 'p').map((p, t) => paragraph(p, t))}
                    </td>
                  ))}
              </tr>
            ))}
        </tbody>
      </table>
    )
  }
  const media = new Map<string, string>()
  let images = new Map<string, string>()
  function embedded(parent: Element) {
    const id = attr(all(parent, 'blip')[0], 'embed')
    const path = id && images.get(id)
    if (!path || !parts[path]) return null
    if (!media.has(path)) {
      const data = parts[path]
      let binary = ''
      for (let i = 0; i < data.length; i += 8192)
        binary += String.fromCharCode(...data.subarray(i, i + 8192))
      media.set(
        path,
        'data:image/' + (/png$/i.test(path) ? 'png' : 'jpeg') + ';base64,' + btoa(binary),
      )
    }
    return (
      <img
        loading="lazy"
        alt={'Embedded image'}
        className={parent.localName === 'pic' ? 'w-full h-full object-contain' : 'max-w-full'}
        src={media.get(path)}
      />
    )
  }
  return Object.keys(parts)
    .filter((k) => /^(ppt\/slides\/slide\d+)\.xml$/.test(k))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((key) => {
      const doc = xml(key)
      images = new Map()
      const rels = key.replace(/([^/]+)$/, '_rels/$1.rels')
      if (parts[rels])
        for (const rel of all(xml(rels), 'Relationship')) {
          const target = attr(rel, 'Target'),
            id = attr(rel, 'Id')
          if (
            target &&
            id &&
            !attr(rel, 'TargetMode') &&
            /^(?:\.\.\/)?media\/[\w.-]+\.(png|jpe?g)$/i.test(target)
          )
            images.set(id, key.split('/')[0] + '/' + target.replace(/^\.\.\//, ''))
        }
      const shapes = Array.from(doc.getElementsByTagName('*')).filter((n) =>
        ['sp', 'pic', 'graphicFrame'].includes(n.localName),
      )
      const background = all(doc, 'bg')[0]
      if (key.startsWith('ppt/') && shapes.some((s) => all(s, 'xfrm').length))
        return (
          <article
            key={key}
            className="relative bg-white text-black overflow-hidden my-4 shadow"
            style={{
              containerType: 'inline-size',
              aspectRatio: width / height,
              backgroundColor: background && color(val(background, 'srgbClr')),
            }}
          >
            {shapes.map((shape, i) => {
              const off = all(shape, 'off')[0],
                ext = all(shape, 'ext')[0]
              const pct = (n: Element, k: string, d: number, fallback = 0) =>
                ((Number(attr(n, k)) || fallback) * 100) / d + '%'
              const fill = all(shape, 'spPr')[0]
              return (
                <section
                  key={i}
                  style={{
                    position: 'absolute',
                    left: pct(off, 'x', width),
                    top: pct(off, 'y', height),
                    width: pct(ext, 'cx', width, width),
                    height: pct(ext, 'cy', height, height),
                    fontSize: '2.4cqw',
                    background: fill ? color(val(fill, 'srgbClr')) : undefined,
                  }}
                >
                  {shape.localName === 'pic'
                    ? embedded(shape)
                    : shape.localName === 'graphicFrame'
                      ? all(shape, 'tbl').map(table)
                      : all(shape, 'p').map((p, j) => paragraph(p, j, true))}
                </section>
              )
            })}
          </article>
        )
      const body = all(doc, 'body')[0]
      return (
        <article
          className="mx-auto bg-white text-black shadow"
          style={{
            maxWidth: 816,
            padding: 'clamp(16px,8%,80px)',
            fontSize: 16,
            fontFamily: 'Cambria, Georgia, serif',
          }}
          key={key}
        >
          {body
            ? Array.from(body.children).map((el, i) =>
                el.localName === 'tbl'
                  ? table(el, i)
                  : el.localName === 'p'
                    ? paragraph(el, i)
                    : null,
              )
            : all(doc, 'p').map((p, i) => paragraph(p, i))}
        </article>
      )
    })
}
export function Office({ bytes, item }: { bytes: Uint8Array; item: Item }) {
  const { readonly } = useStudio()
  const local = <LocalOffice bytes={bytes} ext={item.ext.toLowerCase()} />
  if (
    readonly ||
    item.readOnly ||
    item.sourceBlob ||
    item.guarded ||
    item.blocked ||
    bytes.length > 64 * 1024 * 1024
  )
    return local
  return (
    <OptionalOffice item={item} bytes={bytes}>
      {local}
    </OptionalOffice>
  )
}
function Slides({ bytes, zoom }: { bytes: Uint8Array; zoom: number }) {
  const { data, error } = useData(async () => readSlides(await unpack(bytes)), [bytes])
  if (!data || error) return error ? <UnsupportedFile /> : <LoadingState>Reading…</LoadingState>
  return (
    <div
      className="scroll p-3"
      style={{ background: 'rgba(127,127,127,.12)', containerType: 'inline-size' }}
    >
      <div style={{ zoom: zoom / 100, width: '100cqw', maxWidth: zoom < 100 ? '100%' : undefined }}>
        {data}
      </div>
    </div>
  )
}
function LocalOffice({ bytes, ext }: { bytes: Uint8Array; ext: string }) {
  const [zoom, set] = useState(100)
  const tools = (
    <>
      <IconButton label="Zoom out" disabled={zoom <= 50} onClick={() => set(zoom - 25)}>
        <ZoomOut />
      </IconButton>
      <IconButton label="Reset zoom to 100%" onClick={() => set(100)}>
        <RotateCcw />
      </IconButton>
      <IconButton label="Zoom in" disabled={zoom >= 300} onClick={() => set(zoom + 25)}>
        <ZoomIn />
      </IconButton>
    </>
  )
  if (ext === '.xlsx') return <Spreadsheet bytes={bytes} zoom={zoom} tools={tools} />
  return (
    <>
      <PreviewControls status={zoom + '%'} tools={tools} />
      {ext === '.docx' ? <Word bytes={bytes} zoom={zoom} /> : <Slides bytes={bytes} zoom={zoom} />}
    </>
  )
}
