// Scope the baseline to one project, theme and open session. Never write over a working file.
export function mergeTheme(local, remote, baseline = new Map()) {
  const sources = Object.create(null)
  const states = Object.create(null)
  const next = new Map()
  const names = [...new Set([...Object.keys(local), ...Object.keys(remote)])].sort()
  for (const name of names) {
    const disk = Object.hasOwn(local, name) ? local[name] : undefined
    const site = Object.hasOwn(remote, name) ? remote[name] : undefined
    const value = (file) => (typeof file === 'string' ? file : file?.base64)
    const same = disk !== undefined && typeof disk === typeof site && value(disk) === value(site)
    const clean = same || (baseline.has(name) && value(disk) === baseline.get(name))
    if (clean) next.set(name, value(disk))
    const useLocal = disk !== undefined && !clean
    states[name] = useLocal ? 'not-uploaded' : same ? 'online' : 'not-downloaded'
    const chosen = useLocal ? disk : site
    if (chosen !== undefined) sources[name] = chosen
  }
  return { sources, states, baseline: next }
}

const hex = /^[a-f0-9]{64}$/
const valid = (value) => typeof value === 'string' && hex.test(value)
const record = (value) => value && typeof value === 'object' && !Array.isArray(value)
export function parseSync(text) {
  if (text === undefined) return { version: 1, themes: {} }
  const invalid = () => {
    throw Error('INVALID_SYNC')
  }
  if (text.length > 3 * 1024 * 1024) invalid()
  const data = JSON.parse(text)
  if (!record(data) || data.version !== 1 || !record(data.themes) || Object.keys(data).length !== 2)
    invalid()
  for (const [key, files] of Object.entries(data.themes)) {
    if (!valid(key) || !record(files)) invalid()
    for (const [path, hash] of Object.entries(files)) if (!valid(path) || !valid(hash)) invalid()
  }
  return data
}
async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}
export const syncScope = (url, siteId, theme) =>
  digest(JSON.stringify([new URL(url).origin, siteId, theme]))
// Persist only fingerprints of proven equal copies. Differences never advance the baseline.
export async function openSync(text, scope, local, partial = false) {
  if (!valid(scope)) throw Error('INVALID_SYNC')
  const data = parseSync(text)
  const saved = data.themes[scope] ?? {}
  const hashes = new Map()
  const baseline = new Map()
  for (const [name, file] of Object.entries(local)) {
    const path = await digest(name)
    const value = typeof file === 'string' ? file : file.base64
    const hash = await digest((typeof file === 'string' ? 'text:' : 'asset:') + value)
    hashes.set(name, [path, hash])
    if (saved[path] === hash) baseline.set(name, value)
  }
  return {
    baseline,
    async serialize(next) {
      const files = partial ? { ...saved } : {}
      for (const [name, value] of next) {
        const [path, hash] = hashes.get(name) ?? [
          await digest(name),
          await digest('asset:' + value),
        ]
        files[path] = hash
      }
      if (Object.keys(files).length) data.themes[scope] = files
      else delete data.themes[scope]
      if (!text && !Object.keys(data.themes).length) return
      const serialized = JSON.stringify(data) + '\n'
      parseSync(serialized)
      if (serialized !== text) return serialized
    },
  }
}
