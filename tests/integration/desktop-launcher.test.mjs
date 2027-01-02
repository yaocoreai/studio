import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { desktopEntry } from '../../clients/launcher/desktop.mjs'

test('Desktop Exec quotes literal paths and rejects extra keys', () => {
  const entry = desktopEntry('/usr/bin/node', '/A B/%f/$(demo)/"cli"', 'window', '/icon')
  assert.ok(
    entry.includes(
      String.raw`Exec="/usr/bin/node" "/A B/%%f/\\$(demo)/\\"cli\\"" client start --window`,
    ),
  )
  assert.throws(() => desktopEntry('/node', '/cli\nExec=invalid', 'window', '/icon'))
})

test(
  'Linux menu entry supports mode changes and refuses foreign files and links',
  { skip: process.platform === 'win32' },
  (t) => {
    const home = fs.mkdtempSync(join(tmpdir(), 'studio-menu-'))
    t.after(() => fs.rmSync(home, { recursive: true, force: true }))
    const data = join(home, 'Local Data')
    const file = join(data, 'applications', 'ai.yaocore.studio.desktop')
    const moduleUrl = new URL('../../clients/launcher/desktop.mjs', import.meta.url).href
    const run = (action, mode = 'window') =>
      execFileSync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `
      const { desktopCommand } = await import(${JSON.stringify(moduleUrl)})
      Object.defineProperty(process,'platform',{value:'linux'})
      await desktopCommand(process.argv[1],process.argv[2],true)
    `,
          action,
          mode,
        ],
        {
          cwd: home,
          env: { ...process.env, HOME: home, TMPDIR: home, XDG_DATA_HOME: data },
          encoding: 'utf8',
          stdio: 'pipe',
        },
      )
    assert.equal(JSON.parse(run('install')).path, file)
    assert.match(fs.readFileSync(file, 'utf8'), /client start --window/)
    run('install', 'browser')
    assert.equal(JSON.parse(run('status')).mode, 'browser')
    run('uninstall')
    assert.deepEqual(fs.readdirSync(join(data, 'applications')), [])
    fs.writeFileSync(file, 'foreign')
    assert.throws(() => run('install'), /conflict/)
    assert.throws(() => run('uninstall'), /conflict/)
    assert.equal(fs.readFileSync(file, 'utf8'), 'foreign')
    fs.unlinkSync(file)
    fs.symlinkSync(join(home, 'absent'), file)
    assert.throws(() => run('install'), /conflict/)
    assert.ok(fs.lstatSync(file).isSymbolicLink())
  },
)

test(
  'Windows Start menu shortcuts round-trip through WScript in an isolated folder',
  { skip: process.platform !== 'win32' },
  (t) => {
    const home = fs.mkdtempSync(join(tmpdir(), 'studio-win-'))
    t.after(() => fs.rmSync(home, { recursive: true, force: true }))
    const dir = join(home, 'Start & Programs')
    const moduleUrl = new URL('../../clients/launcher/desktop.mjs', import.meta.url).href
    const run = (action, mode = 'window') =>
      execFileSync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `
      const { manageShortcut } = await import(${JSON.stringify(moduleUrl)})
      const current = await manageShortcut(process.argv[1], process.argv[2], process.argv[3], true)
      if (current) console.log(current)
    `,
          dir,
          action,
          mode,
        ],
        {
          cwd: home,
          env: { ...process.env, USERPROFILE: home, HOME: home, TEMP: home, TMP: home },
          encoding: 'utf8',
          stdio: 'pipe',
        },
      ).trim()
    run('install')
    const saved = JSON.parse(execFileSync(
      join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', `
        [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
        $link = (New-Object -ComObject WScript.Shell).CreateShortcut($env:TEST_LINK)
        $link | Select-Object TargetPath, Arguments, Description | ConvertTo-Json -Compress
      `],
      { env: { ...process.env, TEST_LINK: join(dir, 'Studio.lnk') }, encoding: 'utf8' },
    ))
    assert.deepEqual({ ...saved, TargetPath: saved.TargetPath.toLowerCase() }, {
      TargetPath: process.execPath.toLowerCase(),
      Arguments: '"' + join(process.cwd(), 'packages/cli/index.mjs') + '" client start --window',
      Description: '@yaocoreai/studio launcher',
    })
    assert.equal(run('inspect'), 'window')
    run('install', 'browser')
    assert.equal(run('inspect'), 'browser')
    run('uninstall')
    assert.deepEqual(fs.readdirSync(dir), [])
    const file = join(dir, 'Studio.lnk')
    fs.writeFileSync(file, 'foreign')
    assert.throws(() => run('uninstall'))
    assert.equal(fs.readFileSync(file, 'utf8'), 'foreign')
  },
)
