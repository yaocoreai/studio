import fs from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { homedir } from 'node:os'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { check, cliDirectory, report, desktopInstances } from './sdk.mjs'

const run = promisify(execFile)
const windows = process.platform === 'win32'
const cli = join(cliDirectory, 'index.mjs')
const system = (...parts) => join(process.env.SystemRoot, 'System32', ...parts)
async function powershell(script, env = {}) {
  const { stdout } = await run(
    system('WindowsPowerShell', 'v1.0', 'powershell.exe'),
    [
      '-NoProfile',
      '-NonInteractive',
      '-STA',
      '-Command',
      "$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); " +
        script,
    ],
    { windowsHide: true, env: { ...process.env, ...env } },
  )
  return stdout.replace(/\r?\n$/, '')
}

export async function pickDirectory(title) {
  if (windows)
    return powershell(
      `
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
    $dialog.Description = $env:STUDIO_TITLE
    try { if ($dialog.ShowDialog() -eq 'OK') { $dialog.SelectedPath } }
    finally { $dialog.Dispose() }`,
      { STUDIO_TITLE: title },
    )
  check(process.platform === 'linux', 'Unsupported desktop')
  const kde = !fs.existsSync('/usr/bin/zenity')
  try {
    const { stdout } = await run(
      kde ? '/usr/bin/kdialog' : '/usr/bin/zenity',
      kde
        ? ['--title', title, '--getexistingdirectory', homedir()]
        : ['--file-selection', '--directory', '--title', title],
    )
    return stdout.replace(/\n$/, '')
  } catch (error) {
    if (error.code === 1 && !error.stderr) return ''
    throw Error('Folder picker unavailable. Install zenity or kdialog.')
  }
}

export function appBrowser() {
  const candidates = windows
    ? [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]
        .filter(Boolean)
        .flatMap((dir) =>
          ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe'].map(
            (file) => join(dir, file),
          ),
        )
    : [
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/usr/bin/google-chrome',
        '/usr/bin/microsoft-edge',
        '/snap/bin/chromium',
      ]
  return candidates.find((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile())
}

export async function openDesktop(url, browser) {
  const program = browser ?? (windows ? system('rundll32.exe') : '/usr/bin/xdg-open')
  const args = browser ? ['--app=' + url] : windows ? ['url.dll,FileProtocolHandler', url] : [url]
  const child = spawn(program, args, { detached: true, stdio: 'ignore', windowsHide: true })
  await new Promise((resolve, reject) => {
    child.once('error', () => reject(Error('Studio app startup failed')))
    child.once('spawn', resolve)
  })
  child.unref()
}

// Desktop Entry quoting and Exec field codes are two separate parsing steps.
export function desktopEntry(node, entry, mode, icon) {
  const quote = (value) => {
    check(!/[\x00-\x1f]/.test(value), 'Invalid desktop path')
    return (
      '"' +
      value
        .replace(/["`$\\]/g, '\\$&')
        .replaceAll('\\', '\\\\')
        .replaceAll('%', '%%') +
      '"'
    )
  }
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Studio',
    'Comment=Yaocore Studio',
    'Terminal=false',
    'Icon=' + icon.replaceAll('\\', '\\\\'),
    'Exec=' + quote(node) + ' ' + quote(entry) + ' client start --' + mode,
    'Categories=Development;',
    '',
  ].join('\n')
}

const shortcut = `
  $link = (New-Object -ComObject WScript.Shell).CreateShortcut($env:STUDIO_LINK)
  $prefix = [string][char]34 + $env:STUDIO_ENTRY + [char]34 + ' client start --'
  if ($env:STUDIO_MODE) {
    $link.TargetPath = $env:STUDIO_NODE
    $link.Arguments = $prefix + $env:STUDIO_MODE
    $link.Description = '@yaocoreai/studio launcher'
    $link.IconLocation = $env:STUDIO_ICON
    $link.WindowStyle = 7
    $link.Save()
  } elseif ($link.Description -eq '@yaocoreai/studio launcher' -and $link.TargetPath -eq $env:STUDIO_NODE) {
    foreach ($m in 'browser','window') {
      if ($link.Arguments -eq ($prefix + $m)) { $m }
    }
  }`

export async function desktopCommand(action, mode, json) {
  check(windows || process.platform === 'linux', 'Unsupported desktop')
  const home = homedir()
  const data = process.env.XDG_DATA_HOME
  const dir = windows
    ? await powershell("[Environment]::GetFolderPath('Programs')")
    : join(data && isAbsolute(data) ? data : join(home, '.local/share'), 'applications')
  return manageShortcut(dir, action, mode, json)
}

export async function manageShortcut(dir, action, mode, json) {
  const home = homedir()
  check(isAbsolute(dir), 'Invalid applications directory')
  const path = join(dir, windows ? 'Studio.lnk' : 'ai.yaocore.studio.desktop')
  const icon = join(import.meta.dirname, windows ? 'Studio.ico' : 'Studio.png')
  const entry = (m) => desktopEntry(process.execPath, cli, m, icon)
  const link = (file, m = '') =>
    powershell(shortcut, {
      STUDIO_LINK: file,
      STUDIO_MODE: m,
      STUDIO_NODE: process.execPath,
      STUDIO_ENTRY: cli,
      STUDIO_ICON: icon,
    })
  const stat = (file) => fs.lstatSync(file, { throwIfNoEntry: false })
  const parent = stat(dir)
  check(!parent || parent.isDirectory(), 'Invalid applications directory')
  const existing = stat(path)
  let current = null
  if (existing) {
    check(existing.isFile() && existing.size < 65536, 'Studio shortcut conflict')
    current = windows
      ? await link(path)
      : ['browser', 'window'].find((m) => entry(m) === fs.readFileSync(path, 'utf8'))
    check(['browser', 'window'].includes(current), 'Studio shortcut conflict')
  }
  function unchanged() {
    const now = stat(path)
    check(
      now?.ino === existing?.ino && now?.ctimeMs === existing?.ctimeMs,
      'Studio shortcut conflict',
    )
  }
  if (action === 'inspect') return current
  if (action === 'status')
    return report(
      'App status',
      {
        path,
        installed: !!current,
        mode: current,
        instances: (await desktopInstances()).map(({ root, product, status, url, terminal }) => ({
          root,
          product,
          ...status,
          url,
          terminal,
        })),
      },
      json,
    )
  check(!stat(join(home, '.studio/.updating/release.json')), 'Environment update in progress')
  if (action === 'uninstall') {
    unchanged()
    if (current) fs.unlinkSync(path)
    return report('App uninstalled', { path, installed: false }, json)
  }
  check(action === 'install' && ['browser', 'window'].includes(mode), 'Invalid launcher command')
  fs.mkdirSync(dir, { recursive: true })
  check(stat(dir).isDirectory(), 'Invalid applications directory')
  const stage = fs.mkdtempSync(join(dir, '.studio-'))
  try {
    const file = join(stage, windows ? 'Studio.lnk' : 'Studio.desktop')
    if (windows) await link(file, mode)
    else fs.writeFileSync(file, entry(mode), { mode: 0o755 })
    unchanged()
    if (current) fs.renameSync(file, path)
    else fs.linkSync(file, path)
  } finally {
    fs.rmSync(stage, { recursive: true, force: true })
  }
  report('App installed', { path, installed: true, mode }, json)
}
