// Command names shared by dispatch, contextual help and documentation checks.
export const queries = ['list', 'info', 'skill', 'resolve']
export const management = ['install', 'update', 'enable', 'disable', 'uninstall', 'rollback']
export const development = ['create', 'dev', 'build', 'verify', 'pack']
export const commands = {
  host:['list','use PACKAGE...','remove ID...'],
  client: ['list', 'use ID', 'start [ARGS...]', 'enable ID', 'disable ID', 'revoke ID'],
  trust: ['PATH | --global', 'list', 'revoke PATH | --global'],
  open: ['PATH... [-w DIR] [-p PORT] [--readonly] [--no-open]', 'PATH --verify [-p PORT] [--json]'],
  status: ['[--all | -w DIR | -p PORT] [--json]'],
  doctor: ['[--security] [--json]'],
  update: ['[--all] [--dry-run] [--yes]', 'ID|--plugins [-g] [--json]'],
  extension: [
    'toolchain [--dry-run] [--json]',
    'store list [--json]',
    'store prune [--dry-run] [--json]',
    'list [--skills] [--local | --global] [--json]',
    'list --sources [--local | --global]',
    'info ID [--local | --global] [--json]',
    'skill ID[/guide.md]',
    'resolve TARGET [--json]',
    'call ID SERVICE [--stdin]',
    'run ID COMMAND [ARGS...]',
    'install PACKAGE|github:OWNER/REPO[#TAG]|ARCHIVE.tgz|collection.json [--local|--global] [--dry-run] [--yes]',
    'update ID|--all [--local|--global] [--to VERSION] [--dry-run] [--yes]',
    ...management.slice(2).map((action) => action + ' ID [--local] [--dry-run]'),
    'create ID --standalone|--ui|--dom|--tab|--project',
    'dev PATH --standalone [--uri URI]',
    'build PATH',
    'verify PATH',
    'pack PATH [--output FILE]',
    'create ID [--local|--global]',
    'dev PATH [--local|--global] [--dry-run|--yes]',
    'deploy PATH [--local|--global] [--dry-run|--yes]',
  ],
  file: [
    'stat URI',
    'list URI [--cursor TOKEN]',
    'read URI [--binary]',
    'write URI --revision TOKEN [--binary | --sync upload|download|auto]',
  ],
  docs: [
    'sdk',
    'ui',
    'interfaces',
    'contracts',
    'slots',
    'services',
    'actions',
    'events',
    'contexts',
    'commands',
    'keybindings',
    'settings',
    'service ID',
    'action ID',
    'event ID',
    'context ID',
    'types [--output FILE.d.ts]',
  ],
  install: ['[SOURCE] [-g] [--source npm|github|local] [--registry URL]'],
  i: ['[SOURCE] [-g]'],
  rm: ['ID [-g]'],
  plugin: ['search TERM'],
  uninstall: ['ID [-g]'],
  link: ['DIRECTORY [-g]'],
  list: ['[-g]'],
  info: ['ID'],
  search: ['TERM [--scope URI] [--content]'],
  enable: ['ID [-g]'],
  disable: ['ID [-g]'],
  run: ['[SCRIPT] [-- ARGS...]'],
  resolve: ['URI [--base URI]'],
  contract: ['list', 'info CONTRACT', 'providers CONTRACT', 'bind CONTRACT PROVIDER'],
  distribution: [
    'dev MANIFEST',
    'build MANIFEST --sign-key KEY',
    'verify RELEASE --public-key KEY',
    'run RELEASE --public-key KEY',
    'install RELEASE --output DIR --public-key KEY',
    'rollback DIR --public-key KEY',
    'app RELEASE --output BUNDLE --public-key KEY',
    'command RELEASE OWNER COMMAND [ARGS...] --public-key KEY',
  ],
  mcp: [''],
}
import { existsSync, readFileSync } from 'node:fs'
import { bundledClients } from './client-catalog.mjs'
for (const [id, client] of bundledClients) commands[id] = client.commands
export const hostCommands = new Map()
const catalog = new URL('../../dist/catalog.json', import.meta.url)
if (existsSync(catalog)) {
  for (const { server } of Object.values(JSON.parse(readFileSync(catalog, 'utf8')))) {
    if (!server?.cli) continue
    registerHost(server)
  }
}
export function syncHostCommands(active) {
  for(const name of hostCommands.keys())delete commands[name]
  hostCommands.clear()
  for(const p of Object.values(active))if(p.server?.cli)registerHost(p.server)
}
export function registerHost(server, replace = false) {
  const { namespace, cli } = server
  if (
    !/^[a-z][a-z0-9-]*$/.test(namespace) ||
    (Object.hasOwn(commands, namespace) && !(replace && hostCommands.has(namespace))) ||
    !Array.isArray(cli)
  )
    throw Error('Invalid host namespace')
  const verbs = new Map()
  for (const row of cli) {
    const [verb, ...args] = row.usage.split(' ')
    if (!/^[a-z][a-z0-9-]*$/.test(verb) || args.some((x) => !/^\[?[A-Z][A-Z0-9_.-]*\]?$/.test(x)))
      throw Error('Invalid host command')
    if (verbs.has(verb)) throw Error('Duplicate host command')
    verbs.set(verb, { action: row.action ?? verb, args, navigate: row.navigate === true })
  }
  hostCommands.set(namespace, verbs)
  commands[namespace] = cli.map((row) => row.usage)
}
export function usage(group) {
  if (!group)
    return [
      'studio [PATH | URI] [--filesystem ID] [-w DIR] [--readonly] [--open | --no-open] [-p PORT] [--global | --home DIR] [--json]',
      'studio .           Start or reuse the current folder service and print its URL',
      'studio . --open    Also open the URL in the default browser',
      'studio ' + Object.keys(commands).join(' | '),
      'studio COMMAND --help [--json]',
      'studio --version [--json]',
      'studio --safe-mode [restore] [--json]',
    ].join('\n')
  const lines = commands[group].map((line) => {
    const filter = group === 'docs' && !line.includes(' ') ? ' [NAME] [--json]' : ''
    const json = group !== 'mcp' && !(line + filter).includes('--json') ? ' [--json]' : ''
    return ('studio ' + group + ' ' + line + filter + json).trim()
  })
  if (group === 'file')
    lines.push(
      'Local ranges: #L25, #L25-L48, #L25C5-L48C12 (UTF-16, 1-based, end column exclusive). Read and write the same quoted URI. Supply only replacement text via stdin. Binary providers support --binary for raw stdin/stdout and --sync upload, --sync download or --sync auto for explicit synchronization.',
    )
  return lines.join('\n')
}

export function commandIndex() {
  return Object.entries(commands)
    .map(([group, lines]) => {
      const verbs = [
        ...new Set(lines.map((line) => line.split(' ')[0]).filter((name) => /^[a-z]+$/.test(name))),
      ]
      return 'studio ' + group + (verbs.length ? ' ' + verbs.join(' | ') : '')
    })
    .join('\n')
}
