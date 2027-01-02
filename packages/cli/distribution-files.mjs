import fs from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { sign, verify, createPublicKey, createPrivateKey } from 'node:crypto'
import { check } from '../contracts/index.mjs'
import { base, version } from '../services/environment.mjs'

// Runtime dependencies are copied from the installed kit, never from the project.
export function copyModules(dest) {
  const seen = new Set()
  function copy(name, from) {
    if (seen.has(name)) return
    seen.add(name)
    const require = createRequire(join(from, 'package.json'))
    let dir = dirname(require.resolve(name))
    while (dir !== dirname(dir)) {
      const file = join(dir, 'package.json')
      if (fs.existsSync(file)) {
        const pkg = JSON.parse(fs.readFileSync(file))
        if (pkg.name === name) {
          fs.cpSync(dir, join(dest, 'node_modules', name), {
            recursive: true,
            filter: (p) => !p.startsWith(join(dir, 'node_modules')),
          })
          for (const dep of Object.keys(pkg.dependencies ?? {})) copy(dep, dir)
          return
        }
      }
      dir = dirname(dir)
    }
    throw Error('Missing runtime dependency: ' + name)
  }
  for (const name of ['tar', 'fflate']) copy(name, base)
}
export function runtimeFiles(root) {
  const dest = join(root, 'runtime')
  fs.mkdirSync(dest)
  fs.writeFileSync(join(dest, 'package.json'), JSON.stringify({ type: 'module', version }))
  const preset=join(base,'presets/desktop.json')
  if(fs.existsSync(preset)){
    fs.mkdirSync(join(dest,'presets'))
    fs.copyFileSync(preset,join(dest,'presets/desktop.json'))
    for (const file of ['default.json','sources.json']) {
      const source = join(base,'presets',file)
      if (fs.existsSync(source)) fs.copyFileSync(source,join(dest,'presets',file))
    }
    for(const id of JSON.parse(fs.readFileSync(preset)).clients??[]){
      check(/^[a-z][a-z0-9-]*$/.test(id),'Invalid client')
      for(const prefix of ['clients','dist/clients']){
        const source=join(base,prefix,id)
        if(fs.existsSync(source))fs.cpSync(source,join(dest,prefix,id),{recursive:true})
      }
    }
  }
  for (const dir of ['packages', 'languages', 'dist']) {
    const source = join(base, dir)
    fs.cpSync(source, join(dest, dir), {
      recursive: true,
      filter: (p) => {
        const sub = p.slice(source.length + 1)
        if (!sub) return true
        if (dir === 'packages')
          return (
            !sub.includes('node_modules') && (fs.statSync(p).isDirectory() || p.endsWith('.mjs') || sub.startsWith('cli/guides/'))
          )
        if (dir === 'dist')
          return (
            (!sub.includes('/') &&
              ([
                'app.js',
                'embed.js',
                'style.css',
                'reference.json',
                'Geist-LICENSE.txt',
              ].includes(sub) ||
                sub.endsWith('.woff2'))) ||
            sub === 'monaco' ||
            sub.startsWith('monaco/')
          )
        return true
      },
    })
  }
  copyModules(dest)
  fs.copyFileSync(process.execPath, join(dest, 'node'))
  fs.chmodSync(join(dest, 'node'), 0o755)
}

export function signRelease(stage, key) {
  const privateKey = createPrivateKey(fs.readFileSync(resolve(key)))
  check(privateKey.asymmetricKeyType === 'ed25519', 'Expected Ed25519 signing key')
  const signature = sign(null, fs.readFileSync(join(stage, 'release.json')), privateKey)
  fs.writeFileSync(join(stage, 'release.sig'), signature)
}
export function authenticate(dir, key) {
  const pub = createPublicKey(fs.readFileSync(resolve(key)))
  check(
    pub.asymmetricKeyType === 'ed25519' &&
      verify(
        null,
        fs.readFileSync(join(dir, 'release.json')),
        pub,
        fs.readFileSync(join(dir, 'release.sig')),
      ),
    'Invalid release signature',
  )
  return pub.export({format:'der',type:'spki'})
}
