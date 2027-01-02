// Build on the target OS and CPU so Node and platform dependencies match.
import fs from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { toolNames } from '../packages/cli/toolchain.mjs'
import { stageDependencies } from '../packages/cli/product-build.mjs'
import { compileLauncher, plist } from '../clients/launcher/mac-app.mjs'
import { desktopEntry } from '../clients/launcher/desktop.mjs'

const { platform, arch } = process
const pkg = JSON.parse(fs.readFileSync('package.json'))
const ext = { darwin: 'dmg', win32: 'exe', linux: 'deb' }[platform]
if (!ext || !['x64', 'arm64'].includes(arch)) throw Error('Unsupported desktop target')
const name = 'Studio-' + pkg.version + '-' + platform + '-' + arch
const output = resolve('desktop-build')
fs.mkdirSync(output, { recursive: true })
const target = join(output, name + '.' + ext)
const stage = fs.mkdtempSync(join(tmpdir(), 'studio-desktop-'))
const run = (program, args) => execFileSync(program, args, { stdio: 'inherit' })
const cli = 'packages/cli/index.mjs'
function prepare(root) {
  fs.mkdirSync(root, { recursive: true })
  const build = fs.statSync('dist')
  for (const file of fs.globSync(['package.json', ...pkg.files])) {
    fs.cpSync(file, join(root, file), {
      recursive: true,
      filter: (path) => {
        if (fs.lstatSync(path).isSymbolicLink()) throw Error('Linked package file: ' + path)
        const name = basename(path)
        return (
          !['.DS_Store', '.git', '.npmrc', '.studio', '.env'].includes(name) &&
          !name.startsWith('.env.')
        )
      },
    })
  }
  if (fs.statSync('dist').ino !== build.ino) throw Error('Build changed during packaging')
  const source = fs.realpathSync('.')
  const dependencies = {
    ...pkg.dependencies,
    ...Object.fromEntries(toolNames.map(name => [name, pkg.devDependencies[name]])),
  }
  fs.writeFileSync(join(root, 'package.json'), JSON.stringify({
    ...pkg, dependencies, studioToolchain: 'bundled',
  }))
  stageDependencies(source, root, source, dependencies)
  if (!fs.existsSync(join(root, 'node_modules/@esbuild', platform + '-' + arch)))
    throw Error('Missing platform esbuild package')
  const node = join(root, platform === 'win32' ? 'node.exe' : 'node')
  fs.copyFileSync(process.execPath, node)
  fs.chmodSync(node, 0o755)
  const bin = dirname(process.execPath)
  const license = [
    process.env.NODE_LICENSE,
    join(bin, '../LICENSE'),
    join(bin, 'LICENSE'),
    '/usr/share/doc/nodejs/copyright',
  ].find((p) => p && fs.existsSync(p) && /Node\.js/i.test(fs.readFileSync(p, 'utf8')))
  if (!license) throw Error('Set NODE_LICENSE to the Node.js distribution license')
  fs.copyFileSync(license, join(root, 'NODE-LICENSE.txt'))
  const home = fs.mkdtempSync(join(stage, 'check-'))
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    TMPDIR: home,
    TEMP: home,
    TMP: home,
    PATH: '',
  }
  for (const key of Object.keys(env))
    if (key.startsWith('STUDIO_') || key === 'NODE_PATH') delete env[key]
  for (const key of Object.keys(env)) if (key.toLowerCase() === 'path') env[key] = ''
  const extension = (...args) => JSON.parse(execFileSync(
    node, [join(root, cli), 'extension', ...args, '--json'], { cwd: home, env, encoding: 'utf8' },
  ))
  if (extension('toolchain', '--dry-run').status !== 'bundled')
    throw Error('Missing desktop toolchain')
  extension('create', 'desktop-check', '--project')
  if (extension('build', './desktop-check').id !== 'desktop-check')
    throw Error('Desktop React build failed')
  const result = execFileSync(node, [join(root, cli), 'client', 'list'], {
    cwd: home,
    env,
    encoding: 'utf8',
  })
  if (!JSON.parse(result).some((c) => c.id === 'launcher' && c.selected))
    throw Error('Missing bundled launcher')
  // Resolve only the staged runtime, including the compiled view and default services.
  execFileSync(
    node,
    [
      '--input-type=module',
      '-e',
      `
    import { startSession } from './packages/sdk/client.mjs'
    import { createClient } from './clients/launcher/mac-app.mjs'
    const session = await startSession(createClient(), {})
    try {
      const page = await fetch(session.url)
      if (!page.ok || !(await page.text()).includes('app.js')) throw Error('Desktop smoke check failed')
    } finally { session.close() }
    process.exit(0)
  `,
    ],
    { cwd: root, env, timeout: 45000, stdio: 'inherit' },
  )
}

function mac() {
  const image = join(stage, 'image')
  const app = join(image, 'Studio Desktop.app')
  fs.mkdirSync(app, { recursive: true })
  const script = `#!/bin/sh
set -eu
cd "$(dirname "$0")/runtime"
case "$#" in
  0) ;;
  1) case "$1" in
    studio://*) ;;
    /*) set -- -w "$1" ;;
    *) exit 2 ;;
  esac ;;
  *) exit 2 ;;
esac
exec ./node ./packages/cli/index.mjs client start --window "$@"
`
  compileLauncher(
    app,
    script,
    plist.replace('ai.yaocore.studio.launcher', 'ai.yaocore.studio.desktop'),
    (resources) => prepare(join(resources, 'runtime')),
  )
  run('/usr/bin/codesign', ['--verify', '--strict', app])
  fs.symlinkSync('/Applications', join(image, 'Applications'))
  run('/usr/bin/hdiutil', [
    'create',
    '-volname',
    'Studio',
    '-format',
    'UDZO',
    '-srcfolder',
    image,
    join(stage, name + '.dmg'),
  ])
}
function linux() {
  const root = join(stage, 'deb')
  const prefix = '/opt/yaocore-studio'
  prepare(join(root, prefix))
  run('chmod', ['-R', 'u=rwX,go=rX', root])
  const apps = join(root, 'usr/share/applications')
  fs.mkdirSync(apps, { recursive: true })
  fs.writeFileSync(
    join(apps, 'ai.yaocore.studio.desktop'),
    desktopEntry(
      prefix + '/node',
      prefix + '/' + cli,
      'window',
      prefix + '/clients/launcher/Studio.png',
    ),
  )
  fs.mkdirSync(join(root, 'DEBIAN'))
  fs.writeFileSync(
    join(root, 'DEBIAN/control'),
    `Package: yaocore-studio
Version: ${pkg.version.replace('-', '~')}
Architecture: ${arch === 'x64' ? 'amd64' : 'arm64'}
Maintainer: Yaocore Studio
Depends: libc6 (>= 2.28), libstdc++6, xdg-utils, zenity | kdialog
Description: Studio desktop workspace with bundled Node.js
`,
  )
  run('dpkg-deb', ['--build', '--root-owner-group', root, join(stage, name + '.deb')])
}
function windows() {
  prepare(join(stage, 'runtime'))
  const spec = join(stage, 'studio.iss')
  fs.writeFileSync(
    spec,
    String.raw`[Setup]
AppId=ai.yaocore.studio.desktop
AppName=Studio Desktop
AppVersion=${pkg.version}
DefaultDirName={localappdata}\Programs\Yaocore Studio
PrivilegesRequired=lowest
ArchitecturesAllowed=${arch === 'arm64' ? 'arm64' : 'x64compatible'}
OutputDir=.
OutputBaseFilename=${name}
SetupIconFile=runtime\clients\launcher\Studio.ico
UninstallDisplayIcon={app}\clients\launcher\Studio.ico
[Files]
Source: "runtime\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
[Icons]
Name: "{userprograms}\Studio Desktop"; Filename: "{app}\node.exe"; Parameters: """{app}\packages\cli\index.mjs"" client start --window"; WorkingDir: "{app}"; IconFilename: "{app}\clients\launcher\Studio.ico"; Flags: runminimized
`,
  )
  run(process.env.ISCC || 'ISCC.exe', [spec])
}
try {
  if (platform === 'darwin') mac()
  else if (platform === 'linux') linux()
  else windows()
  const artifact = join(stage, name + '.' + ext)
  const hash = createHash('sha256')
  for await (const chunk of fs.createReadStream(artifact)) hash.update(chunk)
  fs.copyFileSync(artifact, target, fs.constants.COPYFILE_EXCL)
  fs.writeFileSync(target + '.sha256', hash.digest('hex') + '  ' + name + '.' + ext + '\n', {
    flag: 'wx',
  })
  console.log(target)
} finally {
  fs.rmSync(stage, { recursive: true, force: true })
}
