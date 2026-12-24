import { report } from './output.mjs'
import fs from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { fork, execFile, execFileSync, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { desktopInstances, discover } from '../services/control.mjs'
import { cliText, userLanguage } from '../services/language.mjs'
import {
  validateFolder,
  lastFolder,
  compatibleInstances,
  resolveInstance,
  folderMenu,
} from '../services/recent-folders.mjs'
import { check } from '../contracts/index.mjs'

const run = promisify(execFile)
const plist = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Studio</string>
<key>CFBundleIdentifier</key><string>ai.yaocore.studio.launcher</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleExecutable</key><string>applet</string>
<key>CFBundleDocumentTypes</key><array><dict><key>CFBundleTypeRole</key><string>Viewer</string><key>LSHandlerRank</key><string>Alternate</string><key>LSItemContentTypes</key><array><string>public.data</string><string>public.folder</string></array></dict></array>
<key>CFBundleURLTypes</key><array><dict>
<key>CFBundleURLName</key><string>ai.yaocore.studio.resource</string>
<key>CFBundleTypeRole</key><string>Viewer</string>
<key>CFBundleURLSchemes</key><array><string>studio</string></array>
</dict></array>
<key>CFBundleIconFile</key><string>Studio.icns</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSUIElement</key><true/>
</dict></plist>`
const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'"
const marker = '#!/bin/sh\n# @yaocoreai/studio macOS launcher\n'
const usage = 'studio app install [--window | --browser] | start [-w PATH | studio://URI] [--window | --browser] | uninstall | status'

const files = [
  'Contents/Info.plist',
  'Contents/Resources/Studio.sh',
  'Contents/Resources/Studio.icns',
  'Contents/MacOS/applet',
  'Contents/Resources/Scripts/main.scpt',
  'Contents/Resources/applet.rsrc',
  'Contents/_CodeSignature/CodeResources',
]
const dirs = [
  'Contents',
  'Contents/MacOS',
  'Contents/Resources',
  'Contents/Resources/Scripts',
  'Contents/_CodeSignature',
]

// A shell executable alone cannot receive macOS open-location Apple events.
const receiver = `on run
  do shell script quoted form of ((POSIX path of (path to me)) & "Contents/Resources/Studio.sh")
end run
on open itemsToOpen
  repeat with itemToOpen in itemsToOpen
    do shell script (quoted form of ((POSIX path of (path to me)) & "Contents/Resources/Studio.sh")) & " " & quoted form of (POSIX path of itemToOpen) & " </dev/null >/dev/null 2>&1 &"
  end repeat
end open
on open location linkText
  if linkText does not start with "studio://" then return
  if (length of linkText) > 4096 then return
  display dialog linkText with title "Studio" buttons {"Cancel", "Open"} default button "Cancel" cancel button "Cancel"
  do shell script (quoted form of ((POSIX path of (path to me)) & "Contents/Resources/Studio.sh")) & " " & quoted form of linkText & " </dev/null >/dev/null 2>&1 &"
end open location`

export function writeLauncher(stage, mode, cliDir) {
  check(['browser', 'window'].includes(mode), usage)
  const args = [process.execPath, join(cliDir, 'index.mjs'), 'app', 'start', '--' + mode]
  const script =
    marker +
    `if [ "$#" -gt 0 ]; then
  [ "$#" -eq 1 ] || exit 2
  case "$1" in
    studio://*) exec ${args.map(quote).join(' ')} "$1" ;;
    /*) exec ${args.map(quote).join(' ')} -w "$1" ;;
    *) exit 2 ;;
  esac
fi
` +
    'if ! message=$(' +
    args.map(quote).join(' ') +
    ` 2>&1 >/dev/null); then
  /usr/bin/osascript -e 'on run argv' -e 'display alert "Studio" message (item 1 of argv) as critical' -e 'end run' "$message"
  exit 1
fi
`
  compileLauncher(stage, script, plist)
}

export function compileLauncher(stage,script,info,prepare,icon){
  const bundle = join(stage, 'Studio.app')
  execFileSync('/usr/bin/osacompile', ['-o', bundle, '-e', receiver], {
    stdio: 'pipe',
  })
  for(const [dir,suffix] of [['MacOS',''],['Resources','.rsrc']]){
    const path=join(bundle,'Contents',dir,'droplet'+suffix)
    if(fs.existsSync(path))fs.renameSync(path,join(bundle,'Contents',dir,'applet'+suffix))
  }
  for (const extra of [
    'Contents/Resources/droplet.icns',
    'Contents/PkgInfo',
    'Contents/Resources/Assets.car',
    'Contents/Resources/applet.icns',
  ])
    fs.rmSync(join(bundle, extra), { force: true })
  fs.writeFileSync(join(bundle, files[0]), info)
  fs.writeFileSync(join(bundle, files[1]), script, { mode: 0o755 })
  fs.copyFileSync(icon ?? new URL('./Studio.icns', import.meta.url), join(bundle, files[2]))
  prepare?.(join(bundle,'Contents/Resources'))
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', bundle], {
    stdio: 'pipe',
  })
  fs.renameSync(join(bundle, 'Contents'), join(stage, 'Contents'))
  fs.rmdirSync(bundle)
}

export function productLauncher(stage,product,prepare,icon){
  check(process.platform==='darwin' && product && /^[a-z][a-z0-9.-]*$/.test(product.id),'macOS product identity required')
  const xml=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const info=plist.replace('ai.yaocore.studio.launcher',product.id)
    .replace('ai.yaocore.studio.resource',product.id+'.resource')
    .replace('<string>Studio</string>',()=>'<string>'+xml(product.name)+'</string>')
    .replace('<key>CFBundleVersion</key>',()=>'<key>CFBundleShortVersionString</key><string>'+xml(product.version)+'</string><key>CFBundleVersion</key>')
  const script=`#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ "$#" -gt 0 ]; then
  [ "$#" -eq 1 ] || exit 2
  case "$1" in
    studio://*) set -- --readonly --uri "$1" ;;
    /*) set -- -w "$1" ;;
    *) exit 2 ;;
  esac
fi
"$PWD/release/runtime/node" "$PWD/release/runtime/packages/cli/index.mjs" distribution run ./release --desktop --public-key ./publisher.pem "$@" </dev/null >/dev/null 2>&1 &
`
  compileLauncher(stage,script,info,prepare,icon)
}

export async function appCommand(action, folder, main, mode, jsonOutput = false) {
  check(process.platform === 'darwin', 'macOS only')
  check(!folder || action === 'start', usage)
  if (action === 'start') {
    if (folder?.startsWith('studio://')) return main(['--global', '--readonly', folder, ...(jsonOutput ? ['--json'] : [])], false, mode)
    const target = folder ? fs.realpathSync(folder) : lastFolder()
    if (target && !fs.statSync(target).isFile()) validateFolder(target)
    return main([...(target ? ['-w', target] : []), ...(jsonOutput ? ['--json'] : [])], false, mode)
  }
  const dir = join(homedir(), 'Applications')
  const app = join(dir, 'Studio.app')
  const exists = (path) => fs.lstatSync(path, { throwIfNoEntry: false })
  if (exists(dir)) check(exists(dir).isDirectory(), 'Invalid Applications directory')
  const path = (name) => join(app, name)
  const installed = !!exists(app)
  if (installed) {
    // Never remove or overwrite a different app, links, or user-added files.
    check(
      ['', ...dirs].every(
        (name) =>
          exists(path(name))?.isDirectory() &&
          fs
            .readdirSync(path(name))
            .every((item) => [...dirs, ...files].includes(join(name, item))),
      ) &&
        files.every((name) => exists(path(name))?.isFile()) &&
        fs.readFileSync(path(files[0]), 'utf8') === plist &&
        fs.readFileSync(path(files[1]), 'utf8').startsWith(marker),
      'Studio.app conflict',
    )
  }
  if (action === 'inspect') {
    if (!installed) return null
    const script = fs.readFileSync(path(files[1]), 'utf8')
    const match = script.match(/'app' 'start' '--(browser|window)' 2>&1 >\/dev\/null\); then/)
    check(match, 'Studio.app conflict')
    return match[1]
  }
  if (action === 'status')
    return report('App status', {
      installed,
      path: app,
      instances: (await desktopInstances()).map(({ status, url, terminal, root, product }) => ({
        root, product,
        ...status,
        url,
        terminal,
      })),
    }, jsonOutput)
  check(action === 'install' || action === 'uninstall', usage)
  check(
    !exists(join(homedir(), '.studio/.updating/release.json')),
    'Environment update in progress',
  )
  if (action === 'uninstall') {
    if (installed) {
      for (const name of files) fs.unlinkSync(path(name))
      for (const name of dirs.toReversed()) fs.rmdirSync(path(name))
      fs.rmdirSync(app)
    }
    return report('App uninstalled', {path:app, installed:false}, jsonOutput)
  }
  if (!exists(dir)) fs.mkdirSync(dir)
  const stage = fs.mkdtempSync(join(dir, '.studio-'))
  try {
    writeLauncher(stage, mode, import.meta.dirname)
    if (installed) {
      for (const name of files) fs.renameSync(join(stage, name), path(name))
    } else fs.renameSync(stage, app)
  } finally {
    if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true, force: true })
  }
  report('App installed', {path:app, installed:true, mode}, jsonOutput)
}

async function startInstance(root,product,resource) {
  const script=product?'./index.mjs':'./mac-worker.mjs'
  const args=product?['distribution','run',product.release,'--public-key',product.key,'--no-open','-w',root]:resource ? [resource] : root?[]:['empty']
  const child = fork(new URL(script, import.meta.url), args, {
    cwd: root || homedir(),
    detached: true,
    stdio: 'ignore',
    execArgv: [],
  })
  try {
    return await new Promise((resolve, reject) => {
      const fail = () => reject(Error('Studio app startup failed'))
      const timer = setTimeout(fail, 30000)
      child.once('error', fail)
      child.once('exit', () => {
        clearTimeout(timer)
        fail()
      })
      child.once('message', (message) => {
        clearTimeout(timer)
        if (message.error) reject(Error(message.error))
        else resolve(message.port)
      })
    })
  } catch (error) {
    child.kill()
    throw error
  } finally {
    if (child.connected) child.disconnect()
    child.unref()
  }
}

export async function chooseFolder() {
  const title = cliText('Open folder', userLanguage())
  const { stdout } = await run('/usr/bin/osascript', [
    '-l',
    'JavaScript',
    join(import.meta.dirname, 'mac-choose.js'),
    title,
    join(import.meta.dirname, 'Studio.icns'),
  ])
  const path = stdout.replace(/\n$/, '')
  return path ? fs.realpathSync(path) : null
}

async function getTarget(path,product) {
  const find = () => resolveInstance(path, undefined, product?.home)
  const live = await find()
  if (live) return live
  const port = await startInstance(path,product)
  const next = await discover(path, undefined, port)
  check(next?.status.port === port, 'Studio app unavailable')
  return next
}

export async function manageFolders({ root, port, readonly, mode }, { action, id, version },product) {
  const instances = compatibleInstances(await desktopInstances(), product?.home)
  const menu = await folderMenu(root, port, instances)
  if (action === 'list') return menu
  check(menu.version === version, 'Folder list changed. Please try again.')
  const row = menu.rows.find((r) => r.id === id)
  if (['browser', 'switch'].includes(action))
    check(row, 'Folder list changed. Please try again.')
  if (action === 'browser') {
    // Resolve only a live address from the authenticated instance list.
    check(row?.url && /^http:\/\/127\.0\.0\.1:\d+$/.test(row.url), 'Studio app unavailable')
    await run('/usr/bin/open', [row.url])
    return menu
  }
  const child = action === 'child' && root && !readonly && typeof id === 'string' &&
    id.split('/').every(part => part && part !== '.' && part !== '..' && part !== '.studio')
  check(child || (action === 'switch' && row) || (action === 'choose' && !readonly), 'Access denied')
  const path = child ? validateFolder(join(root,id)) : action === 'choose' ? await chooseFolder() : row.path
  if (!path || path === root) return menu
  if (action === 'switch' && !row.readonly) validateFolder(path)
  // Keep live selections pinned to the exact instance shown in the card.
  const next =
    action === 'switch' && row.url
      ? instances.find((x) => x.root === path && x.url === row.url)
      : await getTarget(path,product)
  check(next, 'Studio app unavailable')
  const { ticket } = await next.grant(mode, port)
  return { destination: next.status.port, ticket }
}

export async function routeDesktop(root, home, start, resource) {
  if (!start) return false
  const next = root && !resource
    ? await getTarget(root)
    : await discover(undefined, home, await startInstance('', undefined, resource))
  check(next,'Studio app unavailable')
  const { ticket } = await next.grant(start)
  const url =
    next.url + '/?studioApp=' + (start === 'window' ? 'window' : '1') + '#launch=' + ticket
  if (start === 'window') {
    const locale = userLanguage()
    const labels = [
      'Copy window URL',
      'Open in browser',
      'Save changes before closing the window.',
      'Close',
      'Quit Studio',
      'Edit',
      'Undo',
      'Redo',
      'Cut',
      'Copy',
      'Paste',
      'Select All',
    ]
    const child = spawn(
      '/usr/bin/osascript',
      [
        '-l',
        'JavaScript',
        join(import.meta.dirname, 'mac-window.js'),
        url,
        join(import.meta.dirname, 'Studio.icns'),
        ...labels.map((label) => cliText(label, locale)),
      ],
      { detached: true, stdio: 'ignore' },
    )
    const failed = new Promise((_, reject) => {
      child.once('error', reject)
      child.once('exit', () => reject(Error('Studio app startup failed')))
    })
    child.unref()
    await Promise.race([
      failed,
      next
        .waitForTab('window')
        .then((result) => check(result.status === 'ok', 'Studio app unavailable')),
    ])
  } else await run('/usr/bin/open', [url])
  return { root:next.root ?? root, url:next.url, port:next.status.port, mode:start }
}
