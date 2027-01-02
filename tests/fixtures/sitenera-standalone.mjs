import fs from 'node:fs'
import { join, relative, basename, dirname } from 'node:path'

// Copy source only. Never inherit credentials, build caches or a developer's database.
export function standaloneSource(upstream, dest) {
  const dependencies = join(upstream, 'node_modules')
  fs.mkdirSync(dest, { recursive: true })
  for (const key of [
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'apps',
    'database',
    'packages',
    'scripts',
  ]) {
    const start = join(upstream, key)
    fs.cpSync(start, join(dest, key), {
      recursive: true,
      filter(path) {
        const name = basename(path)
        if (
          name.startsWith('.') ||
          ['node_modules', 'dist', 'coverage', 'tsconfig.tsbuildinfo'].includes(name) ||
          relative(upstream, path) === 'apps/service/runtime' ||
          /\.(pem|key|sqlite|db|p12)$/.test(name)
        )
          return false
        return !fs.lstatSync(path).isSymbolicLink()
      },
    })
  }
  const pkg = JSON.parse(fs.readFileSync(join(dest, 'package.json')))
  const direct = new Set(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }))
  const modules = join(dest, 'node_modules')
  fs.mkdirSync(join(modules, '@sitenera'), { recursive: true })
  for (const name of ['admin', 'service', 'sitenera'])
    fs.symlinkSync(join(dest, 'apps', name), join(modules, '@sitenera', name))
  for (const entry of fs.readdirSync(dependencies)) {
    if (entry.startsWith('.') || entry === '@sitenera') continue
    const names = entry.startsWith('@')
      ? fs.readdirSync(join(dependencies, entry)).map((name) => join(entry, name))
      : [entry]
    for (const name of names) {
      const dir = join(modules, name),
        from = join(dependencies, name)
      if (!fs.existsSync(join(from, 'package.json'))) continue
      fs.mkdirSync(dirname(dir), { recursive: true })
      if (direct.has(name)) fs.cpSync(from, dir, { recursive: true, verbatimSymlinks: true })
      else fs.symlinkSync(from, dir)
    }
  }
  fs.writeFileSync(
    join(dest, '.env.standalone'),
    'STORAGE_DRIVER=filesystem\nSTORAGE_DIR=apps/service/runtime/files\nADMIN_SKIP_LOGIN=false\nTHEME_DIR=theme\n',
  )
}
