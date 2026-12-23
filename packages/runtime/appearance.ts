import type { Registry } from '../core'
export function applyAppearance(registry: Registry, config: Record<string, any>) {
  const html = document.documentElement
  const select = (slot: string, id: string) =>
    registry.get(slot).find((row) => row.owner + ':' + row.id === id)
  const theme = select('ui.themes', config.themeId)
  const mode = config.theme === 'dark' ? 'dark' : 'light'
  const effective = theme && !theme[mode] ? (mode === 'dark' ? 'light' : 'dark') : mode
  html.dataset.theme = effective
  html.dataset.themeId = theme ? config.themeId : 'zinc'
  const keys: string[] = []
  for (const [key, value] of Object.entries(theme?.[effective] ?? {})) {
    html.style.setProperty('--' + key, String(value))
    keys.push('--' + key)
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
