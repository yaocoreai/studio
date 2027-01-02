import fs from 'node:fs'
import { join, resolve, basename } from 'node:path'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

export function finderHarness(home, run) {
  const helper = join(home, 'finder')
  run(
    '/usr/bin/swiftc',
    '-module-cache-path',
    join(home, 'modules'),
    resolve('tests/macos/finder.swift'),
    '-o',
    helper,
  )
  const handler = run(helper, 'handler')
  const check = () => assert(run(helper, 'handler') === handler, 'Default studio handler changed')
  const script = (source, ...args) =>
    run('/usr/bin/osascript', '-e', 'on run argv\n' + source + '\nend run', ...args)
  function prepare(original) {
    const id = randomUUID().toLowerCase()
    const dir = join(home, 'Finder-' + id)
    fs.mkdirSync(dir)
    const app = join(dir, 'Probe-' + id.slice(0, 8) + '.app')
    fs.cpSync(original, app, { recursive: true, verbatimSymlinks: true })
    const plist = join(app, 'Contents/Info.plist')
    run('/usr/bin/plutil', '-remove', 'CFBundleURLTypes', plist)
    run(
      '/usr/bin/plutil',
      '-replace',
      'CFBundleIdentifier',
      '-string',
      'test.studio.finder.' + id,
      plist,
    )
    const shell = join(app, 'Contents/Resources/Studio.sh')
    assert.match(home, /^\/[a-zA-Z0-9/_.-]+$/)
    const env =
      'export HOME="' +
      home +
      '" TMPDIR="' +
      home +
      '" LANG=en_US.UTF-8 PATH="' +
      home +
      ':/usr/bin:/bin:/usr/sbin:/sbin"'
    const source = fs.readFileSync(shell, 'utf8')
    assert(source.startsWith('#!/bin/sh\n'))
    fs.writeFileSync(shell, source.replace('#!/bin/sh\n', '#!/bin/sh\n' + env + '\n'))
    run('/usr/bin/codesign', '--force', '--sign', '-', app)
    run('/usr/bin/codesign', '--verify', '--strict', app)
    return app
  }
  function launch(app, target) {
    check()
    const dir = resolve(target || app, '..')
    if (target) assert(target.startsWith(home + '/') && fs.realpathSync(target) === target)
    else assert.deepEqual(fs.readdirSync(dir).filter((name) => name !== '.DS_Store'), [basename(app)])
    const id = script(
      `set probe to POSIX file (item 1 of argv) as alias
 tell application "Finder"
 activate
 set w to make new Finder window to probe
 set current view of w to icon view
 return id of w
 end tell`,
      dir,
    )
    try {
      if (target) {
        const selected = script(
          `set probe to POSIX file (item 1 of argv) as alias
 set chosen to POSIX file (item 2 of argv) as alias
 set wid to (item 3 of argv) as integer
 tell application "Finder"
 if (id of front Finder window as integer) is not wid then error "Unexpected window"
 if (target of front Finder window as alias) is not probe then error "Unexpected folder"
 reveal chosen
 repeat 30 times
 delay 0.1
 if (id of front Finder window as integer) is not wid then error "Unexpected window"
 set picked to selection as alias list
 if (count of picked) is 1 then return POSIX path of (item 1 of picked)
 end repeat
 error "Finder selection unavailable"
 end tell`,
          dir, target, id,
        )
        assert.equal(fs.realpathSync(selected), target)
        run(helper, app, 'open', target)
      } else run(helper, app, id)
    } finally {
      script(
        `set probe to POSIX file (item 1 of argv) as alias
 set wid to (item 2 of argv) as integer
 tell application "Finder"
 if exists Finder window id wid then
 set w to Finder window id wid
 if (target of w as alias) is probe then close w
 end if
 end tell`,
        dir,
        id,
      )
    }
  }
  return { prepare, launch, check }
}
