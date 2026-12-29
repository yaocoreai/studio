export type Spot = {
  x: number
  y: number
  width: number
  height: number
  target: string
  name?: string
}
export type Version = {
  id: string
  image: string
  prompt: string
  description: string
  hotspots: Spot[]
}
export type Page = { id: string; versions: Version[] }
export const isPage = (name: string) =>
  !/^theme\.mdx$/i.test(name) && /^[^./\\:\0][^/\\:\0]*\.mdx$/i.test(name)
export const pageName = (n: { component?: string; props?: { src?: string } }) => {
  const src = n.props?.src?.replace(/^\.\//, '') || ''
  return (n.component === 'File' || n.component === 'Program') && isPage(src) ? src : ''
}
const fence = /^```json ux-page[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*\r?$/gm
export function parsePage(text: string): Page {
  const matches = [...text.matchAll(fence)]
  if (matches.length !== 1) throw Error('Invalid page')
  const page = JSON.parse(matches[0][1])
  const ids = new Set<string>()
  if (!page || typeof page.id !== 'string' || !page.id || !Array.isArray(page.versions))
    throw Error('Invalid page')
  for (const v of page.versions) {
    if (
      !v ||
      typeof v.id !== 'string' ||
      !v.id ||
      ids.has(v.id) ||
      typeof v.image !== 'string' ||
      !/^asset\/[^./\\:\x00-\x1f][^/\\:\x00-\x1f]*\.(png|jpe?g|webp)$/i.test(v.image) ||
      typeof v.prompt !== 'string' ||
      typeof v.description !== 'string' ||
      !Array.isArray(v.hotspots)
    )
      throw Error('Invalid page')
    ids.add(v.id)
    for (const spot of v.hotspots) {
      if (
        !spot ||
        typeof spot.target !== 'string' ||
        !isPage(spot.target) ||
        ![spot.x, spot.y, spot.width, spot.height].every(Number.isFinite) ||
        spot.x < 0 ||
        spot.y < 0 ||
        spot.width <= 0 ||
        spot.height <= 0 ||
        spot.x + spot.width > 1.000001 ||
        spot.y + spot.height > 1.000001 ||
        (spot.name !== undefined && typeof spot.name !== 'string')
      )
        throw Error('Invalid page')
    }
  }
  return page
}
export function pageText(text: string, page: Page) {
  const json = JSON.stringify(page, null, 2).replace(/\n/g, text.includes('\r\n') ? '\r\n' : '\n')
  return text.replace(fence, (all, body) => all.replace(body, () => json))
}
export function blankPage(name: string) {
  return (
    '# ' +
    name.replace(/[<>{}]/g, '') +
    '\n\n```json ux-page\n' +
    JSON.stringify({ id: name, versions: [] }, null, 2) +
    '\n```\n'
  )
}

export function requiredFile(root: string, path: string) {
  return ['index.json', 'index.mdx', 'theme.mdx'].some((name) => path === root + '/' + name)
}

export function overlaps(a: Omit<Spot, 'target'>, b: Omit<Spot, 'target'>) {
  return (
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1e-8 &&
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1e-8
  )
}

export function conflictingTarget(spots: Spot[], rect: Omit<Spot, 'target'>, skip?: number) {
  return spots.find((spot, i) => i !== skip && overlaps(spot, rect))?.target
}

// Check every version, including pages currently closed on the canvas.
export function pageReferences(page: Page, matches: (file: string) => boolean) {
  return page.versions
    .filter((v) => matches(v.image) || v.hotspots.some((h) => matches(h.target)))
    .map((v) => v.id)
}
