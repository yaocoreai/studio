// A developer's custom disk locations must never be used by a synthetic plugin.
export function isolateStorage(t) {
  for (const area of ['STORAGE', 'CONFIG', 'CACHE', 'DATA']) {
    const key = 'STUDIO_PLUGIN_' + area + '_DIR'
    const value = process.env[key]
    delete process.env[key]
    if (value !== undefined)
      t.after(() => {
        process.env[key] = value
      })
  }
}
