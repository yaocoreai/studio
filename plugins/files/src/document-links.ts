export function indexHeadings(root: ParentNode) {
  const generated: Element[] = []
  const ids = new Set(Array.from(root.querySelectorAll('[id]'), (el) => el.id))
  for (const heading of root.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    const base = heading.textContent
      ?.trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '')
      .replace(/ /g, '-')
    if (!base || heading.id) continue
    let id = base
    for (let i = 1; ids.has(id); i++) id = base + '-' + i
    heading.id = id
    ids.add(id)
    generated.push(heading)
  }
  // React may reuse the same DOM nodes for an edited document.
  return () => {
    for (const heading of generated) heading.removeAttribute('id')
  }
}

export function jumpTo(id: string, root: ParentNode = document) {
  if (!id) return
  const target =
    root.querySelector('#' + CSS.escape(id)) ||
    root.querySelector('a[name="' + CSS.escape(id) + '"]')
  if (target) target.scrollIntoView()
}

export function followLink(event: MouseEvent, request: (href: string) => void) {
  if (event.defaultPrevented || !(event.target instanceof Element)) return
  const link = event.target.closest('a,area')
  const href = link?.getAttribute('href') ?? link?.getAttribute('xlink:href')
  if (href == null) return
  event.preventDefault()
  if (!event.isTrusted || !href) return
  if (!href.startsWith('#')) return request(href)
  try {
    jumpTo(decodeURIComponent(href.slice(1)), link?.closest('.markdown-preview') ?? document)
  } catch {
    // Ignore malformed escapes in a document anchor.
  }
}
