import { read, utils, type WorkSheet, type WorkBook } from 'xlsx'
import { strFromU8 } from 'fflate'
import { officePackage } from './office-package'

export type SheetPage = { name: string; sheet: WorkSheet; rows: number; cols: number }
let book: WorkBook
let parts: Record<string, Uint8Array>
function load(bytes: Uint8Array) {
  const pkg = officePackage(bytes, 'xl')
  parts = pkg.parts
  book = read(pkg.archive, {
    type: 'array',
    cellStyles: true,
    cellHTML: false,
    cellFormula: false,
    bookVBA: false,
  })
  const names = book.SheetNames.filter(
    (name, i) => !book.Workbook?.Sheets?.[i]?.Hidden && Object.hasOwn(book.Sheets, name),
  )
  if (!names.length) throw Error('Invalid document format')
  self.postMessage({ names, styles: parts['xl/styles.xml'] })
  show(names[0])
}

// SheetJS CE supplies formatted values and fills, but not the original font/alignment IDs.
function styleIds(name: string, sheet: WorkSheet) {
  const rels = parts['xl/_rels/workbook.xml.rels']
  if (!rels || !parts['xl/styles.xml']) return
  const id = (book.Workbook?.Sheets?.[book.SheetNames.indexOf(name)] as { id?: string } | undefined)
    ?.id
  for (const [rel] of strFromU8(rels).matchAll(/<Relationship\s[^>]*>/g)) {
    if (rel.match(/\bId=["']([^"']+)/)?.[1] !== id) continue
    const file = rel.match(/\bTarget=["'](?:\/?xl\/)?(worksheets\/[\w.-]+\.xml)["']/)?.[1]
    if (!file || !parts['xl/' + file]) return
    for (const [tag] of strFromU8(parts['xl/' + file]).matchAll(/<c\s[^>]*>/g)) {
      const style = tag.match(/\bs=["'](\d+)/)?.[1]
      const address = tag.match(/\br=["']([A-Z]+\d+)/)?.[1]
      if (style && address && sheet[address]) sheet[address].styleId = Number(style)
    }
    return
  }
}
const styled = new Set<string>()
function show(name: string) {
  if (!Object.hasOwn(book.Sheets, name)) throw Error('Invalid document format')
  const sheet = book.Sheets[name]
  if (!styled.has(name)) {
    styleIds(name, sheet)
    styled.add(name)
  }
  const range = utils.decode_range(sheet['!ref'] || 'A1')
  const merges = sheet['!merges'] || []
  if (merges.length > 50000) throw Error('Too many merged cells')
  for (const { s, e } of merges) {
    if (s.r < 0 || s.c < 0 || e.r < s.r || e.c < s.c) throw Error('Invalid document format')
    range.e.c = Math.max(range.e.c, e.c)
    range.e.r = Math.max(range.e.r, e.r)
  }
  if (
    !Number.isInteger(range.e.r) ||
    !Number.isInteger(range.e.c) ||
    range.e.r < 0 ||
    range.e.c < 0 ||
    range.e.r >= 1048576 ||
    range.e.c >= 16384
  )
    throw Error('Invalid document format')
  self.postMessage({ name, sheet, rows: range.e.r + 1, cols: range.e.c + 1 } satisfies SheetPage)
}
self.onmessage = ({ data }) => {
  try {
    if (typeof data === 'string') show(data)
    else load(data)
  } catch {
    self.postMessage({ error: true })
  }
}
