import fs from 'node:fs'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { changeFolders, readFolders } from './recent-folders.mjs'
import { appCommand, routeDesktop, resolveTarget } from './mac-app.mjs'
import { check, userStudioHome } from './sdk.mjs'
const {
  positionals: [command, ...args],
  values: v,
} = parseArgs({
  allowPositionals: true,
  options: {
    json: { type: 'boolean' },
    window: { type: 'boolean' },
    browser: { type: 'boolean' },
    'no-open': { type: 'boolean' },
    cwd: { type: 'string', short: 'w' },
  },
})
const print = (value) => console.log(JSON.stringify(value, null, 2))
try {
  check(!(v.browser && v.window) && !(v.cwd && args.length), 'Conflicting options')
  const raw = v.cwd ?? args[0]
  const directory = (p) => fs.realpathSync(p)
  if (['start', 'open', 'settings'].includes(command)) {
    check(args.length <= 1 && !(command === 'open' && !raw), 'Expected a folder')
    const { root, resource } = command === 'settings' ? {} : resolveTarget(raw)
    const mode = v['no-open'] ? 'headless' : v.browser ? 'browser' : 'window'
    const result = await routeDesktop(
      root ?? '',
      resource ? userStudioHome() : undefined,
      mode,
      resource,
    )
    if (v.json || v['no-open']) print(result)
  } else if (['install', 'uninstall', 'status'].includes(command)) {
    check(!raw, 'Unexpected path')
    await appCommand(command, v.browser ? 'browser' : 'window', v.json)
  } else if (command === 'list') print(readFolders())
  else {
    check(raw, 'Missing directory')
    const before = readFolders()
    if (command === 'startup')
      print(changeFolders(command, args[1] ? directory(args[1]) : undefined, raw, before.version))
    else {
      const path =
        command === 'add'
          ? directory(raw)
          : (before.recent.find((p) => p === resolve(raw)) ?? directory(raw))
      print(changeFolders(command, path, command === 'move' ? Number(args[1]) : args[1], before.version))
    }
  }
} catch (error) {
  console.error(v.json ? JSON.stringify({ error: error.message }) : error.message)
  process.exitCode = 1
}
