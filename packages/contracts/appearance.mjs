const colors = new Set([
  'accent',
  'accent-foreground',
  'background',
  'border',
  'card',
  'card-foreground',
  'chart-1',
  'chart-2',
  'chart-3',
  'chart-4',
  'chart-5',
  'destructive',
  'destructive-foreground',
  'foreground',
  'info',
  'info-foreground',
  'input',
  'muted-foreground',
  'muted-surface',
  'popover',
  'popover-foreground',
  'primary',
  'primary-foreground',
  'ring',
  'secondary',
  'secondary-foreground',
  'sidebar-accent',
  'sidebar-accent-foreground',
  'sidebar-background',
  'sidebar-border',
  'sidebar-foreground',
  'sidebar-primary',
  'sidebar-primary-foreground',
  'sidebar-ring',
  'success',
  'success-foreground',
  'warning',
  'warning-foreground',
])
const bounds = {
  radius: [0, 32],
  controlHeight: [24, 64],
  spacing: [2, 8],
  fontSize: [12, 22],
  motionDuration: [0, 1000],
  borderWidth: [0, 4],
  lineHeight: [1, 2.5],
  shadow: [0, 32],
}
function metrics(values) {
  return (
    values &&
    typeof values === 'object' &&
    !Array.isArray(values) &&
    Object.entries(values).every(
      ([key, value]) =>
        Object.hasOwn(bounds, key) &&
        Number.isFinite(value) &&
        value >= bounds[key][0] &&
        value <= bounds[key][1],
    )
  )
}
function tokens(value) {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length > 0 &&
    Object.entries(value).every(([key, color]) => {
      const m =
        typeof color === 'string' &&
        /^(\d{1,3}(?:\.\d+)?) (\d{1,3}(?:\.\d+)?)% (\d{1,3}(?:\.\d+)?)%$/.exec(color)
      return colors.has(key) && m && +m[1] <= 360 && +m[2] <= 100 && +m[3] <= 100
    })
  )
}
function recipes(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  const entries = Object.entries(input)
  return (
    entries.length > 0 &&
    entries.every(
      ([name, values]) =>
        [
          'button',
          'input',
          'select-trigger',
          'dialog-content',
          'tabs-trigger',
          'dropdown-menu-item',
        ].includes(name) &&
        metrics(values) &&
        Object.keys(values).length > 0 &&
        Object.keys(values).every((key) =>
          ['radius', 'spacing', 'fontSize', 'lineHeight', 'motionDuration'].includes(key),
        ),
    )
  )
}
export function validateAppearance(row, resources) {
  if (!['ui.themes', 'ui.fonts', 'ui.icons'].includes(row.slot)) return
  if (row.render || row.command) throw Error('Appearance contributions must be static')
  if (row.slot === 'ui.themes') {
    if (
      (row.recipes !== undefined && !recipes(row.recipes)) ||
      (row.metrics !== undefined && !metrics(row.metrics)) ||
      !(row.recipes || row.light || row.dark || (row.metrics && Object.keys(row.metrics).length)) ||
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
