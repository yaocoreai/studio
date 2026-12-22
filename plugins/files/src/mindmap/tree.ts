export type Topic = {
  id?: string
  layout?: string
  line?: string
  title: string
  children: Topic[]
}
export type Path = number[]
export const maxDepth = 32,
  maxNodes = 500

export const invalidMap = 'Invalid map.json'
export function parse(text: string): Topic {
  let root: Topic
  try {
    root = JSON.parse(text)
  } catch {
    throw Error(invalidMap)
  }
  const ids = new Set<string>()
  let count = 0
  function validate(node: Topic, depth: number) {
    if (
      !node ||
      typeof node.title !== 'string' ||
      !Array.isArray(node.children) ||
      Object.keys(node).some(
        (k) =>
          ![
            'title',
            'children',
            ...(root.id !== undefined ? ['id'] : []),
            ...(node === root && root.id ? ['layout', 'line'] : []),
          ].includes(k),
      ) ||
      (node.layout !== undefined && !['left', 'right', 'both'].includes(node.layout)) ||
      (node.line !== undefined && !['curve', 'straight', 'rounded'].includes(node.line)) ||
      (root?.id !== undefined &&
        (typeof node.id !== 'string' ||
          !/^[-a-zA-Z0-9_]{1,80}$/.test(node.id) ||
          ids.has(node.id))) ||
      ++count > maxNodes ||
      depth > maxDepth
    )
      throw Error(invalidMap)
    if (node.id) ids.add(node.id)
    node.children.forEach((child) => validate(child, depth + 1))
  }
  validate(root, 0)
  return root
}

export function at(root: Topic, path: Path) {
  return path.reduce((node, i) => node.children[i], root)
}

export function replace(node: Topic, path: Path, next: Topic): Topic {
  if (!path.length) return next
  const children = node.children.slice()
  children[path[0]] = replace(children[path[0]], path.slice(1), next)
  return { ...node, children }
}

export function count(node: Topic): number {
  return 1 + node.children.reduce((n, c) => n + count(c), 0)
}

function height(node: Topic): number {
  return node.children.reduce((h, c) => Math.max(h, 1 + height(c)), 0)
}

export type Placement = 'before' | 'after' | 'child'

// Resolve against the original tree. Index is the insertion point after removal.
export function destination(
  root: Topic,
  from: Path,
  to: Path,
  placement: Placement,
  split = false,
) {
  if (!from.length || (!to.length && placement !== 'child') || from.every((n, i) => to[i] === n))
    return
  const parentPath = placement === 'child' ? to : to.slice(0, -1)
  const parent = at(root, parentPath)
  const source = at(root, from)
  if (parentPath.length + 1 + height(source) > maxDepth) return
  const same = at(root, from.slice(0, -1)) === parent
  const old = from.at(-1)!
  // Alternating root branches on the same side move in steps of two.
  const stride =
    split && same && parent === root && placement !== 'child' && old % 2 === to[0] % 2 ? 2 : 1
  let index =
    placement === 'child'
      ? parent.children.length
      : to.at(-1)! + (placement === 'after' ? stride : 0)
  if (same && old < index) index -= stride
  if (same && old === index) return
  return { parentPath, index, stride }
}

export function move(
  root: Topic,
  from: Path,
  to: Path,
  placement: Placement = 'child',
  split = false,
) {
  const plan = destination(root, from, to, placement, split)
  if (!plan) return
  const { index, stride } = plan
  const old = from.at(-1)!
  const parentPath = from.slice(0, -1)
  const parent = at(root, parentPath)
  const children = parent.children.slice()
  if (stride === 2) {
    const step = Math.sign(index - old) * stride
    for (let i = old; i !== index; i += step) children[i] = children[i + step]
    children[index] = parent.children[old]
    return { root: { ...root, children }, path: [index] }
  }
  const [source] = children.splice(old, 1)
  const rest = replace(root, parentPath, { ...parent, children })
  // Removing an earlier sibling shifts the destination's index at that level.
  const dest = plan.parentPath.slice()
  if (parentPath.every((v, i) => dest[i] === v) && dest[parentPath.length] > old)
    dest[parentPath.length]--
  const target = at(rest, dest)
  const siblings = target.children.slice()
  siblings.splice(index, 0, source)
  return { root: replace(rest, dest, { ...target, children: siblings }), path: [...dest, index] }
}
