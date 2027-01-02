// Only the verified distribution may assign these. Never merge a plugin manifest into this map.
const defaults = new Set(['shortcuts.hints', 'resource.links', 'clipboard.write', 'activity.receive'])
const rights = new Set([
  ...defaults,
  'install.approve',
  'state.read',
  'state.write',
  'commands.send',
  'commands.receive',
  'activity.send',
  'protection.filter',
  'protection.viewer',
])
export function validateViewGrants(grants, views) {
  if (!grants || typeof grants !== 'object' || Array.isArray(grants))
    throw Error('Invalid view grants')
  const exclusive = new Set()
  for (const [id, list] of Object.entries(grants)) {
    if (!views.has(id) || !Array.isArray(list) || new Set(list).size !== list.length)
      throw Error('Invalid view grant owner')
    for (const right of list) {
      if (!rights.has(right)) throw Error('Unknown view grant')
      if (right === 'install.approve' || right.startsWith('protection.')) {
        if (exclusive.has(right)) throw Error('Ambiguous protection role')
        exclusive.add(right)
      }
    }
  }
  return grants
}
export function granted(view, right) {
  return !!view?.active && (defaults.has(right) || view.viewGrants?.includes(right) === true)
}
