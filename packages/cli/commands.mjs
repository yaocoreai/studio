// Command names shared by dispatch, contextual help and documentation checks.
export const queries = ['list', 'info', 'skill', 'resolve']
export const management = ['install', 'update', 'enable', 'disable', 'uninstall', 'rollback']
export const development = ['create', 'dev', 'build', 'verify', 'pack']
export const commands = {
  open: ['PATH... [-w DIR] [-p PORT] [--readonly] [--no-open]', 'PATH --verify [-p PORT] [--json]'],
  status: ['[--all | -w DIR | -p PORT] [--json]'],
  doctor: ['[--security] [--json]'],
  update: ['[--all] [--dry-run] [--yes]'],
  extension: [
    'store list [--json]', 'store prune [--dry-run] [--json]',
    'list [--skills] [--local | --global] [--json]', 'list --sources [--local | --global]', 'info ID [--local | --global] [--json]', 'skill ID[/guide.md]', 'resolve TARGET [--json]',
    'call ID SERVICE [--stdin] [--yes]', 'run ID COMMAND [ARGS...]',
    'install PACKAGE|collection.json [--local] [--dry-run] [--yes]',
    'update ID|--all [--local] [--to VERSION] [--dry-run] [--yes]',
    ...management.slice(2).map(action => action + ' ID [--local] [--dry-run]'),
    'create ID --standalone|--ui|--project', 'dev PATH --standalone [--uri URI]', 'build PATH', 'verify PATH', 'pack PATH [--output FILE]',
    'create ID [--local|--global]', 'dev PATH [--local|--global] [--dry-run|--yes]',
    'deploy PATH [--local|--global] [--dry-run|--yes]',
  ],
  file: ['stat URI','list URI','read URI','write URI --revision TOKEN'],
  docs: ['sdk','ui','interfaces','slots','services','actions','events','contexts','commands','keybindings','settings',
    'service ID','action ID','event ID','context ID','types [--output FILE.d.ts]'],
  app: ['install [--window | --browser]', 'start [--window | --browser] [-w PATH]', 'status','uninstall'],
  distribution: ['dev MANIFEST', 'build MANIFEST --sign-key KEY', 'verify RELEASE --public-key KEY',
    'run RELEASE --public-key KEY', 'install RELEASE --output DIR --public-key KEY',
    'rollback DIR --public-key KEY', 'app RELEASE --output NAME.app --public-key KEY',
    'command RELEASE OWNER COMMAND [ARGS...] --public-key KEY'],
  mcp: [''],
}
export function usage(group) {
  if (!group) return [
    'studio [PATH | URI] [-w DIR] [--readonly] [--no-open] [-p PORT] [--global | --home DIR] [--json]',
    'studio .    Open the current folder',
    'studio ' + Object.keys(commands).join(' | '),
    'studio COMMAND --help [--json]',
    'studio --version [--json]',
    'studio --safe-mode [restore] [--json]',
  ].join('\n')
  const lines=commands[group].map(line => {
    const filter = group === 'docs' && !line.includes(' ') ? ' [NAME] [--json]' : ''
    const json = group !== 'mcp' && !(line + filter).includes('--json') ? ' [--json]' : ''
    return ('studio ' + group + ' ' + line + filter + json).trim()
  })
  if(group==='file') lines.push('Local ranges: #L25, #L25-L48, #L25C5-L48C12 (UTF-16, 1-based, end column exclusive). Read and write the same quoted URI. Supply only replacement text via stdin.')
  return lines.join('\n')
}

export function commandIndex() {
  return Object.entries(commands).map(([group, lines]) => {
    const verbs = [...new Set(lines.map(line => line.split(' ')[0]).filter(name => /^[a-z]+$/.test(name)))]
    return 'studio ' + group + (verbs.length ? ' ' + verbs.join(' | ') : '')
  }).join('\n')
}
