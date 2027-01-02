const protectedSlots = new Set([
  'file.guard',
  'file.reference',
  'file.afterRead',
  'file.beforeWrite',
  'file.beforeImport',
  'file.beforeExport',
])

const scoped = new Set([
  'ui.themes', 'ui.icons', 'ui.fonts', 'ui.languages', 'shell.root',
  'resource.converters',
  'resource.types',
  'project.types',
  'project.templates',
  'project.icon',
])

export const isProtectedSlot = (slot) => protectedSlots.has(slot)
export const isOwnerScoped = (slot) => scoped.has(slot)
export const allowsViewReplacement = (slot) =>
  !isProtectedSlot(slot) &&
  !isOwnerScoped(slot) &&
  slot !== 'settings.content' &&
  slot !== 'ui.languages'
