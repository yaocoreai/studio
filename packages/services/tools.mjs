import fs from 'node:fs'
import { delimiter, isAbsolute, join } from 'node:path'

// Inspect the host PATH only. Never run a program supplied by a manifest.
export function toolsFor(meta, path = process.env.PATH || '') {
  return (meta?.tools || []).map((name) => ({
    name,
    available: path.split(delimiter).some((dir) => {
      if (!isAbsolute(dir)) return false
      try {
        const file = join(dir, name)
        fs.accessSync(file, fs.constants.X_OK)
        return fs.statSync(file).isFile()
      } catch {
        return false
      }
    }),
  }))
}
