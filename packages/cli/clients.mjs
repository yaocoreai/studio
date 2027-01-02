import fs from 'node:fs'
import { join, relative, isAbsolute } from 'node:path'
import { spawn } from 'node:child_process'
import { bundledClients, defaultClient } from './client-catalog.mjs'
import { userStudioHome, atomic, json, hash } from '../services/files.mjs'
import { digest } from '../services/extension-store.mjs'
import { commands } from './commands.mjs'
import { check, idPattern } from '../contracts/index.mjs'
export async function runClient([id, ...args]) {
  if (
    !id ||
    !idPattern.test(id) ||
    (id !== 'client' && Object.hasOwn(commands, id) && !bundledClients.has(id))
  )
    return false
  const { packageAt, pluginPath, authorizeClient } = await import('./workspace.mjs')
  const home = userStudioHome(),
    settings = packageAt(home).studio ?? {}
  const prefs = join(home, 'clients.json'),
    state = json(prefs, { disabled: [] })
  const clients = new Map(bundledClients)
  for (const ref of settings.plugins ?? []) {
    const path = pluginPath(home, ref)
    if (!fs.existsSync(join(path, 'package.json'))) continue
    const directory = fs.realpathSync(path)
    const meta = packageAt(directory).studio
    if (!meta?.client) continue
    check(
      typeof meta.client.entry === 'string' &&
        Array.isArray(meta.client.commands) &&
        meta.client.commands.every((command) => typeof command === 'string'),
      'Invalid client declaration',
    )
    check(
      meta.type === 'plugin' &&
        meta.apiVersion === 1 &&
        typeof meta.id === 'string' &&
        idPattern.test(meta.id) &&
        !clients.has(meta.id) &&
        !Object.hasOwn(commands, meta.id),
      'Invalid or reserved client ID',
    )
    clients.set(meta.id, { ...meta.client, directory })
  }
  const disabled = (name) => settings.disabled?.includes(name) || state.disabled.includes(name)
  const receipt = (name) => join(home, 'trust', 'clients', hash(name) + '.json')
  const selected =
    state.selected ??
    (clients.has(defaultClient) && !disabled(defaultClient) ? defaultClient : undefined)
  if (id === 'client') {
    const action = args.shift()
    if (!action || action === '--help') return false
    if (action === 'list') {
      console.log(
        JSON.stringify(
          [...clients].map(([id]) => ({
            id,
            bundled: bundledClients.has(id),
            active: !disabled(id),
            selected: id === selected,
          })),
        ),
      )
      return true
    }
    if (action === 'start') {
      id = selected
      check(id && clients.has(id), 'Select an installed client')
      args.unshift('start')
    } else {
      const name = args[0]
      check(name && clients.has(name), 'Unknown client')
      if (action === 'revoke') {
        fs.rmSync(receipt(name), { force: true })
        return true
      }
      if (action === 'use') {
        check(!disabled(name), 'Disabled client')
        state.selected = name
      } else if (action === 'disable') {
        state.disabled = [...new Set([...state.disabled, name])]
        if (state.selected === name) delete state.selected
      } else if (action === 'enable') state.disabled = state.disabled.filter((x) => x !== name)
      else throw Error('Unknown client operation')
      atomic(prefs, state)
      return true
    }
  }
  const client = clients.get(id)
  if (!client) return false
  check(!disabled(id), 'Disabled client')
  if (!args.length || args.includes('--help')) {
    console.log(client.commands.map((line) => 'stu ' + id + ' ' + line).join('\n'))
    return true
  }
  const entry = fs.realpathSync(join(client.directory, client.entry))
  const rel = relative(client.directory, entry)
  check(
    rel && !rel.startsWith('..') && !isAbsolute(rel) && fs.statSync(entry).isFile(),
    'Invalid client entry',
  )
  if (!bundledClients.has(id)) {
    const fingerprint = () =>
      hash(
        JSON.stringify([
          id,
          'client',
          client.directory,
          rel,
          digest(client.directory, { npmTree: true }),
        ]),
      )
    const reviewed = fingerprint()
    if (json(receipt(id), {}).digest !== reviewed) {
      check(
        await authorizeClient(client.directory, id, reviewed, () =>
          atomic(receipt(id), { digest: reviewed }),
        ),
        'Native client requires trust',
      )
    }
    check(reviewed === fingerprint(), 'Client changed during approval')
  }
  const env = {
    ...process.env,
    STUDIO_CLIENT_ID: id,
    STUDIO_CLIENT_SDK: new URL('../sdk/client.mjs', import.meta.url).href,
  }
  const child = spawn(process.execPath, [entry, ...args], { env, stdio: 'inherit' })
  const stop = () => child.kill('SIGTERM')
  process.once('SIGTERM', stop)
  try {
    process.exitCode = await new Promise((ok, fail) => {
      child.once('error', fail)
      child.once('exit', (code) => ok(code ?? 1))
    })
  } finally {
    process.off('SIGTERM', stop)
  }
  return true
}
