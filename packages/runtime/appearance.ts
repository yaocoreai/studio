import type { Registry } from '../core'
export function applyAppearance(registry: Registry, config: Record<string, any>) {
  const html = document.documentElement
  const select = (slot: string, id: string) =>
    registry.get(slot).find((row) => row.owner + ':' + row.id === id)
  const themes = registry.get('ui.themes')
  const theme = select('ui.themes', config.themeId) ?? themes[0]
  const mode = config.theme === 'dark' ? 'dark' : 'light'
  const effective =
    theme && (theme.light || theme.dark) && !theme[mode]
      ? mode === 'dark'
        ? 'light'
        : 'dark'
      : mode
  html.dataset.theme = effective
  html.dataset.themeId = theme ? theme.owner + ':' + theme.id : 'fallback'
  const keys: string[] = []
  for (const [key, value] of Object.entries(theme?.[effective] ?? {})) {
    html.style.setProperty('--' + key, String(value))
    keys.push('--' + key)
  }
  const metric = (name: string, key: string, unit = 'px') => {
    const value = theme?.metrics?.[name]
    if (typeof value !== 'number') return
    html.style.setProperty(key, value + unit)
    keys.push(key)
  }
  metric('radius', '--radius')
  metric('controlHeight', '--studio-control-height')
  metric('spacing', '--spacing')
  metric('borderWidth', '--studio-border-width')
  metric('lineHeight', '--studio-line-height', '')
  metric('motionDuration', '--default-transition-duration', 'ms')
  metric('shadow', '--studio-shadow')
  if (!config.fontSize) metric('fontSize', 'font-size')
  // Only validated, numeric metrics are permitted. Each variable is removed on change.
  for (const [component, values] of Object.entries(theme?.recipes ?? {})) {
    for (const [name, value] of Object.entries(values as Record<string, number>)) {
      const key = '--studio-' + component + '-' + name
      const unit = name === 'motionDuration' ? 'ms' : name === 'lineHeight' ? '' : 'px'
      html.style.setProperty(key, value + unit)
      keys.push(key)
    }
  }
  let disposed = false
  const faces: FontFace[] = []
  for (const role of ['sans', 'mono']) {
    const row = select('ui.fonts', config[role + 'Font'])
    if (!row || row.role !== role) continue
    const name = 'studio-' + row.owner + '-' + row.id
    const face = new FontFace(name, 'url("/font/' + row.owner + '/' + row.file + '")')
    void face
      .load()
      .then(() => {
        if (disposed) return
        faces.push(face)
        document.fonts.add(face)
        const key = '--font-' + role
        html.style.setProperty(
          key,
          '"' + name + '", ' + getComputedStyle(html).getPropertyValue(key),
        )
        keys.push(key)
      })
      .catch(() => {})
  }
  return () => {
    disposed = true
    for (const key of keys) html.style.removeProperty(key)
    for (const face of faces) document.fonts.delete(face)
  }
}
