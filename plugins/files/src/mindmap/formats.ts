import { strToU8, unzipSync, zipSync } from 'fflate'
import { fromMarkdown } from 'mdast-util-from-markdown'
import type { List, Nodes } from 'mdast'
import { invalidMap, maxDepth, maxNodes, parse, type Topic } from './tree'

export const formats = { xmind: 'XMind', mm: 'FreeMind', opml: 'OPML', md: 'Markdown' }
export type Format = keyof typeof formats
const MB = 1024 * 1024
function invalid(): never {
  throw Error(invalidMap)
}
function outline(roots: Topic[], name: string): Topic {
  if (!roots.length) invalid()
  return roots.length === 1 ? roots[0] : { title: name, children: roots }
}
type XmlRuntime = {
  parse: (text: string) => Document
  create: (tag: string) => Document
  serialize: (doc: Document) => string
}
function xml(text: string, runtime?: XmlRuntime) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) invalid()
  const doc = runtime
    ? runtime.parse(text)
    : new DOMParser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) invalid()
  return doc.documentElement
}
const children = (el: Element, tag: string) =>
  Array.from(el.childNodes).filter(
    (c): c is Element => c.nodeType === 1 && (c as Element).localName === tag,
  )

function markdown(text: string, name: string, topic: (s: string) => Topic) {
  const roots: Topic[] = []
  const headings: { depth: number; topic: Topic }[] = []
  function plain(node: Nodes): string {
    if (node.type === 'html') return ''
    if (node.type === 'image' || node.type === 'imageReference') return node.alt ?? ''
    if (node.type === 'break') return '\n'
    if ('value' in node) return node.value
    return 'children' in node ? node.children.map(plain).join('') : ''
  }
  function list(block: List, target: Topic[], depth: number) {
    if (depth > maxDepth) invalid()
    for (const row of block.children) {
      const item = topic(
        row.children
          .filter((c) => c.type === 'paragraph' || c.type === 'heading')
          .map(plain)
          .join('\n'),
      )
      target.push(item)
      for (const c of row.children) if (c.type === 'list') list(c, item.children, depth + 1)
    }
  }
  for (const block of fromMarkdown(text).children) {
    if (block.type === 'heading') {
      while (headings.length && headings.at(-1)!.depth >= block.depth) headings.pop()
      const item = topic(plain(block))
      const target = headings.at(-1)?.topic.children ?? roots
      target.push(item)
      headings.push({ depth: block.depth, topic: item })
    } else if (block.type === 'list') list(block, headings.at(-1)?.topic.children ?? roots, 0)
  }
  return outline(roots, name)
}

export function decode(
  ext: string,
  data: string | Uint8Array,
  name: string,
  runtime?: XmlRuntime,
): Topic {
  let count = 0
  function topic(title: string, depth = 0): Topic {
    if (++count > maxNodes || depth > maxDepth || typeof title !== 'string') invalid()
    return { title, children: [] }
  }
  function branch(el: Element, depth = 0): Topic {
    if (el.localName === 'node') {
      const rich = children(el, 'richcontent').find((e) => e.getAttribute('TYPE') === 'NODE')
      const n = topic(el.getAttribute('TEXT') ?? rich?.textContent?.trim() ?? '', depth)
      n.children = children(el, 'node').map((c) => branch(c, depth + 1))
      return n
    }
    if (el.localName === 'outline') {
      const n = topic(el.getAttribute('text') ?? el.getAttribute('title') ?? '', depth)
      n.children = children(el, 'outline').map((c) => branch(c, depth + 1))
      return n
    }
    const n = topic(children(el, 'title')[0]?.textContent ?? '', depth)
    n.children = children(el, 'children')
      .flatMap((c) => children(c, 'topics'))
      .flatMap((group) => children(group, 'topic'))
      .map((c) => branch(c, depth + 1))
    return n
  }
  function jsonTopic(raw: unknown, depth = 0): Topic {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) invalid()
    const v = raw as { title?: string; children?: Record<string, unknown[]> }
    if (v.children != null && (typeof v.children !== 'object' || Array.isArray(v.children)))
      invalid()
    const n = topic(v.title ?? '', depth)
    for (const group of ['attached', 'detached', 'summary']) {
      const items = v.children?.[group] ?? []
      if (!Array.isArray(items)) invalid()
      for (const c of items) n.children.push(jsonTopic(c, depth + 1))
    }
    return n
  }
  function read(): Topic {
    if (typeof data === 'string') {
      if (ext === '.md' || ext === '.markdown') return markdown(data, name, topic)
      const el = xml(data, runtime)
      if (ext === '.mm' && el.localName === 'map')
        return outline(
          children(el, 'node').map((c) => branch(c)),
          name,
        )
      if (ext === '.opml' && el.localName === 'opml') {
        const title = children(el, 'head')[0]?.getElementsByTagName('title')[0]?.textContent
        return outline(
          children(el, 'body')
            .flatMap((b) => children(b, 'outline'))
            .map((c) => branch(c)),
          title || name,
        )
      }
      invalid()
    }
    if (ext !== '.xmind') invalid()
    // Never extract attachments or paths to disk. Limit selected entries before inflation.
    const seen = new Set<string>()
    let entries = 0
    const files = unzipSync(data, {
      filter(e) {
        if (++entries > 4096) invalid()
        if (e.name !== 'content.json' && e.name !== 'content.xml') return false
        if (seen.has(e.name) || e.originalSize > 4 * MB || e.size > 4 * MB) invalid()
        seen.add(e.name)
        return true
      },
    })
    const utf8 = new TextDecoder('utf-8', { fatal: true })
    if (files['content.json']) {
      const sheets = JSON.parse(utf8.decode(files['content.json']))
      if (!Array.isArray(sheets)) invalid()
      return outline(
        sheets.map((s) => jsonTopic(s.rootTopic)),
        name,
      )
    }
    if (!files['content.xml']) invalid()
    const el = xml(utf8.decode(files['content.xml']), runtime)
    if (el.localName !== 'xmap-content') invalid()
    return outline(
      children(el, 'sheet')
        .flatMap((s) => children(s, 'topic'))
        .map((c) => branch(c)),
      name,
    )
  }
  try {
    const text = JSON.stringify(read())
    if (strToU8(text).length > MB) invalid()
    return parse(text)
  } catch {
    invalid()
  }
}

export function encode(root: Topic, format: Format, runtime?: XmlRuntime): Blob {
  if (format === 'xmind') {
    const id = () => crypto.randomUUID().replaceAll('-', '')
    function x(n: Topic): object {
      return {
        id: id(),
        class: 'topic',
        title: n.title,
        ...(n.children.length ? { children: { attached: n.children.map(x) } } : {}),
      }
    }
    const sheet = {
      id: id(),
      class: 'sheet',
      title: root.title,
      rootTopic: { ...x(root), structureClass: 'org.xmind.ui.map.clockwise' },
    }
    const json = (value: unknown) => strToU8(JSON.stringify(value))
    const zip = zipSync({
      'content.json': json([sheet]),
      'metadata.json': json({ creator: { name: 'Studio' }, activeSheetId: sheet.id }),
      'manifest.json': json({ 'file-entries': { 'content.json': {}, 'metadata.json': {} } }),
    })
    return new Blob([new Uint8Array(zip)])
  }
  if (format === 'md') {
    const rows: string[] = []
    function visit(n: Topic, depth: number) {
      // Encode Markdown syntax and boundary whitespace as literal characters.
      const label = n.title
        .replace(/[!-/:-@[-`{-~]/g, '\\$&')
        .replace(/^[ ]+|[ ]+$|[\r\n\t]/g, (s) =>
          Array.from(s, (c) => '&#' + c.charCodeAt(0) + ';').join(''),
        )
      rows.push('  '.repeat(depth) + '- ' + (label || '<!-- -->'))
      n.children.forEach((c) => visit(c, depth + 1))
    }
    visit(root, 0)
    return new Blob([rows.join('\n') + '\n'])
  }
  const mm = format === 'mm'
  const doc = runtime
    ? runtime.create(mm ? 'map' : 'opml')
    : document.implementation.createDocument('', mm ? 'map' : 'opml')
  const top = doc.documentElement
  top.setAttribute('version', mm ? '1.0.1' : '2.0')
  function build(n: Topic): Element {
    const el = doc.createElement(mm ? 'node' : 'outline')
    el.setAttribute(mm ? 'TEXT' : 'text', n.title)
    n.children.forEach((c) => el.appendChild(build(c)))
    return el
  }
  if (mm) top.appendChild(build(root))
  else {
    const head = doc.createElement('head'),
      title = doc.createElement('title'),
      body = doc.createElement('body')
    title.textContent = root.title
    head.appendChild(title)
    body.appendChild(build(root))
    top.appendChild(head)
    top.appendChild(body)
  }
  const text = runtime ? runtime.serialize(doc) : new XMLSerializer().serializeToString(doc)
  xml(text, runtime)
  return new Blob([text])
}
