const colors = new Set([
  'background',
  'foreground',
  'primary',
  'primary-foreground',
  'accent',
  'accent-foreground',
  'border',
  'input',
  'ring',
  'sidebar-background',
  'sidebar-foreground',
  'muted-foreground',
  'destructive',
  'success',
  'card',
  'card-foreground',
  'popover',
  'popover-foreground',
  'secondary',
  'secondary-foreground',
])
function tokens(value) {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length > 0 &&
    Object.entries(value).every(([key, color]) => {
      const m = typeof color === 'string' && /^(\d{1,3}) (\d{1,3})% (\d{1,3})%$/.exec(color)
      return colors.has(key) && m && +m[1] <= 360 && +m[2] <= 100 && +m[3] <= 100
    })
  )
}
export function validateAppearance(row, resources) {
  if (!['ui.themes', 'ui.fonts', 'ui.icons'].includes(row.slot)) return
  if (row.render || row.command) throw Error('Appearance contributions must be static')
  if (row.slot === 'ui.themes') {
    if (
      !(row.light || row.dark) ||
      [row.light, row.dark].some((mode) => mode !== undefined && !tokens(mode))
    )
      throw Error('Invalid theme tokens')
  } else if (row.slot === 'ui.fonts') {
    if (
      !['sans', 'mono'].includes(row.role) ||
      typeof row.file !== 'string' ||
      !/^assets\/[a-zA-Z0-9_-]+\.woff2$/.test(row.file) ||
      !Array.isArray(resources) ||
      !resources.includes(row.file)
    )
      throw Error('Undeclared font')
  } else {
    if (
      !row.paths ||
      typeof row.paths !== 'object' ||
      !Object.keys(row.paths).length ||
      Object.entries(row.paths).some(
        ([id, path]) =>
          !/^[-a-zA-Z][\w.-]{0,80}$/.test(id) ||
          typeof path !== 'string' ||
          path.length > 8192 ||
          !/^M[\d.,\sMmLlHhVvCcSsQqTtAaZz+-]+$/.test(path),
      )
    )
      throw Error('Invalid icon path')
  }
}
export function validateFont(bytes) {
  if (
    bytes.length < 48 ||
    bytes.length > 4 * 1024 * 1024 ||
    bytes.toString('ascii', 0, 4) !== 'wOF2' ||
    bytes.readUInt32BE(8) !== bytes.length ||
    bytes.readUInt32BE(16) > 16 * 1024 * 1024
  )
    throw Error('Invalid WOFF2 resource')
  return bytes
}
