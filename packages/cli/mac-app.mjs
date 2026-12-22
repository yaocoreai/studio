import fs from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { fork, execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { desktopInstances } from '../services/control.mjs'
import { cliText, userLanguage } from '../services/language.mjs'
import {
  defaultSpace,
  validateSpace,
  readSpaces,
  saveSpace,
  resolveInstance,
  spaceMenu,
} from '../services/app-spaces.mjs'
import { check } from '../contracts/index.mjs'

const run = promisify(execFile)
const plist = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Studio</string>
<key>CFBundleIdentifier</key><string>ai.yaocore.studio.launcher</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleExecutable</key><string>Studio</string>
<key>CFBundleIconFile</key><string>Studio.icns</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSUIElement</key><true/>
</dict></plist>`
const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'"
const marker = '#!/bin/sh\n# @yaocoreai/studio macOS launcher\n'
const usage = 'studio app install|start [--window | --browser] [-w DIR] | uninstall | status'

const files = ['Contents/Info.plist', 'Contents/MacOS/Studio', 'Contents/Resources/Studio.icns']
const dirs = ['Contents', 'Contents/MacOS', 'Contents/Resources']

export function writeLauncher(stage, mode, cliDir) {
  check(['browser', 'window'].includes(mode), usage)
  const args = [process.execPath, join(cliDir, 'index.mjs'), 'app', 'start', '--' + mode]
  const script =
    marker +
    'if ! message=$(' +
    args.map(quote).join(' ') +
    ` 2>&1 >/dev/null); then
  /usr/bin/osascript -e 'on run argv' -e 'display alert "Studio" message (item 1 of argv) as critical' -e 'end run' "$message"
  exit 1
fi
`
  for (const name of dirs) fs.mkdirSync(join(stage, name))
  fs.writeFileSync(join(stage, files[0]), plist)
  fs.writeFileSync(join(stage, files[1]), script, { mode: 0o755 })
  fs.copyFileSync(new URL('./Studio.icns', import.meta.url), join(stage, files[2]))
}

export async function appCommand(action, workspace, main, mode, pick = chooseFolder) {
  check(process.platform === 'darwin', 'macOS only')
  check(!workspace || ['install', 'start'].includes(action), usage)
  if (action === 'start') {
    let target = defaultSpace()
    if (workspace) {
      const explicit = validateSpace(fs.realpathSync(workspace))
      if (!target) saveSpace(explicit, true, readSpaces().version)
      target = explicit
    }
    while (!target) {
      const before = readSpaces()
      const chosen = await pick(true, !!before.defaultWorkspace)
      if (!chosen) return
      try {
        target = validateSpace(chosen)
      } catch {
        await run('/usr/bin/osascript', [
          '-e',
          'on run argv\ndisplay alert "Studio" message (item 1 of argv)\nend run',
          cliText('Choose a writable workspace folder.'),
        ])
        continue
      }
      saveSpace(target, true, before.version)
    }
    return main(['-w', target], false, mode)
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
    return console.log(
      JSON.stringify({
        installed,
        path: app,
        instances: (await desktopInstances()).map(({ status, url, terminal }) => ({
          ...status,
          url,
          terminal,
        })),
      }),
    )
  check(action === 'install' || action === 'uninstall', usage)
  check(!exists(join(homedir(), '.studio/.updating/release.json')), 'Environment update in progress')
  if (action === 'uninstall') {
    if (installed) {
      for (const name of files) fs.unlinkSync(path(name))
      for (const name of dirs.toReversed()) fs.rmdirSync(path(name))
      fs.rmdirSync(app)
    }
    return
  }
  const target = workspace && fs.realpathSync(workspace)
  if (target) validateSpace(target)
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
  if (target) saveSpace(target, true, readSpaces().version)
  console.log(app)
}

async function startInstance(root) {
  const child = fork(new URL('./mac-worker.mjs', import.meta.url), [], {
    cwd: root,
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

export async function chooseFolder(initial = false, missing = false) {
  const locale = userLanguage()
  const title = cliText(initial ? 'Choose a default workspace' : 'Open folder', locale)
  const detail = cliText(
    missing
      ? 'The default workspace is unavailable. Reconnect it or choose another folder.'
      : 'Choose a folder for your files. Studio will open it on every launch.',
    locale,
  )
  const { stdout } = await run('/usr/bin/osascript', [
    '-l',
    'JavaScript',
    join(import.meta.dirname, 'mac-choose.js'),
    initial ? 'initial' : 'open',
    title,
    detail,
    join(import.meta.dirname, 'Studio.icns'),
  ])
  const path = stdout.replace(/\n$/, '')
  return path ? fs.realpathSync(path) : null
}

async function getTarget(path) {
  const live = await resolveInstance(path)
  if (live) return live
  const port = await startInstance(path)
  const next = await resolveInstance(path)
  check(next?.status.port === port, 'Studio app unavailable')
  return next
}

let repairing
export async function repairDefault({ root, port, mode }, pick = chooseFolder) {
  if (repairing || defaultSpace()) return {}
  repairing = true
  try {
    const before = readSpaces()
    const chosen = await pick(true, true)
    if (!chosen) return {}
    saveSpace(chosen, true, before.version)
    if (root !== before.defaultWorkspace || root === chosen) return {}
    const target = await getTarget(chosen)
    const { ticket } = await target.grant(mode, port)
    return { destination: target.status.port, ticket }
  } finally {
    repairing = false
  }
}

export async function manageSpaces({ root, port, readonly, mode }, { action, id, version }) {
  const instances = await desktopInstances()
  const menu = await spaceMenu(root, port, instances)
  if (action === 'list') return menu
  check(menu.version === version, 'Workspace list changed. Please try again.')
  const row = menu.rows.find((r) => r.id === id)
  if (['browser', 'switch', 'default'].includes(action))
    check(row, 'Workspace list changed. Please try again.')
  if (action === 'browser') {
    // Resolve only a live address from the authenticated instance list.
    check(row?.url && /^http:\/\/127\.0\.0\.1:\d+$/.test(row.url), 'Studio app unavailable')
    await run('/usr/bin/open', [row.url])
    return menu
  }
  if (action === 'default') {
    check(row && !row.readonly && !readonly, 'Access denied')
    saveSpace(row.path, true, version)
    return spaceMenu(root, port)
  }
  check((action === 'switch' && row) || (action === 'choose' && !readonly), 'Access denied')
  const path = action === 'choose' ? await chooseFolder() : row.path
  if (!path || path === root) return menu
  if (action === 'switch' && !row.readonly) validateSpace(path)
  // Keep live selections pinned to the exact instance shown in the card.
  const next =
    action === 'switch' && row.url
      ? instances.find((x) => x.root === path && x.url === row.url)
      : await getTarget(path)
  check(next, 'Studio app unavailable')
  const { ticket } = await next.grant(mode, port)
  if (!readonly && !next.status.readonly) saveSpace(path, false, version)
  return { destination: next.status.port, ticket }
}

export async function routeDesktop(root, home, start) {
  if (!start) return false
  const next = await getTarget(root)
  const { ticket } = await next.grant(start)
  const url =
    next.url + '/?studioApp=' + (start === 'window' ? 'window' : '1') + '#launch=' + ticket
  if (start === 'window') {
    const locale = userLanguage()
    const labels = [
      'Copy workspace URL',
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
  return true
}
