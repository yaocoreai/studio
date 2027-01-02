import fs from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { sign, verify, createPublicKey, createPrivateKey } from 'node:crypto'
import { check } from '../contracts/index.mjs'
import { buildLoader } from './toolchain.mjs'
import { base, version } from '../services/environment.mjs'

// Runtime dependencies are copied from the installed kit, never from the project.
export function copyModules(dest, bundled = true) {
  const seen = new Set()
  function copy(name, from) {
    if (seen.has(name)) return
    seen.add(name)
    const require = typeof from === 'function' ? from : createRequire(join(from, 'package.json'))
    const file = require.resolve(name + '/package.json')
    const pkg = JSON.parse(fs.readFileSync(file))
    check(pkg.name === name, 'Invalid runtime dependency: ' + name)
    const dir = dirname(file)
    fs.cpSync(dir, join(dest, 'node_modules', name), {
      recursive: true,
      filter: (p) => !p.startsWith(join(dir, 'node_modules')),
    })
    for (const dep of Object.keys(pkg.dependencies ?? {})) copy(dep, dir)
  }
  for (const name of ['tar', 'fflate']) copy(name, base)
  if (bundled) {
    const loader = buildLoader()
    for (const name of ['react', 'react-dom', 'typescript']) copy(name, loader)
  }
}

// The CLI bundles the esbuild API and its native executable from a
// platform-specific optional package, including for installs with scripts off.
function copyPluginBuilder(dest) {
  const manifest = buildLoader().resolve('esbuild/package.json')
  const engine = JSON.parse(fs.readFileSync(manifest))
  const platform = '@esbuild/' + process.platform + '-' + process.arch
  const binary = createRequire(manifest).resolve(platform + '/package.json')
  const native = JSON.parse(fs.readFileSync(binary))
  check(
    native.name === platform && native.version === engine.optionalDependencies[platform],
    'Incompatible esbuild package: ' + platform,
  )
  const executable = process.platform === 'win32' ? 'esbuild.exe' : 'bin/esbuild'
  for (const [pkg, file, paths] of [
    ['esbuild', manifest, ['package.json', 'LICENSE.md', 'lib/main.js']],
    [platform, binary, ['package.json', executable]],
  ]) {
    for (const path of paths) {
      const source = join(dirname(file), path)
      check(fs.lstatSync(source).isFile(), 'Invalid build dependency: ' + path)
      fs.cpSync(source, join(dest, 'node_modules', pkg, path))
    }
  }
  fs.accessSync(join(dest, 'node_modules', platform, executable), fs.constants.X_OK)
}

export function runtimeFiles(root, toolchain = 'bundled') {
  const dest = join(root, 'runtime')
  fs.mkdirSync(dest)
  fs.writeFileSync(join(dest, 'package.json'), JSON.stringify({ type: 'module', version, studioToolchain: toolchain }))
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
        const sub = p.slice(source.length + 1).replaceAll('\\', '/')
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
  // Required development inputs must be present before sealing the runtime.
  for (const path of ['packages/cli/project-template.txt', 'dist/plugin-sdk', 'dist/plugin-types'])
    fs.cpSync(join(base, path), join(dest, path), { recursive: true })
  copyModules(dest, toolchain === 'bundled')
  if (toolchain === 'bundled') copyPluginBuilder(dest)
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
