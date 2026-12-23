// Canonical chords keep platform display separate from the persisted value.
export function validChord(value) {
  return (
    typeof value === 'string' &&
    /^(?:(?:Mod\+(?:Alt\+)?(?:Shift\+)?|Alt\+(?:Shift\+)?)(?:[A-Z0-9,./=;-]|Enter|ArrowLeft|ArrowRight|ArrowUp|ArrowDown)|Delete|F(?:[1-9]|1[0-2]))$/.test(
      value,
    )
  )
}
export function chord(event) {
  if (
    event.isComposing ||
    event.keyCode === 229 ||
    event.getModifierState?.('AltGraph') ||
    (event.ctrlKey && event.metaKey)
  )
    return ''
  const key =
    event.altKey && /^(Key[A-Z]|Digit\d)$/.test(event.code)
      ? event.code.slice(-1)
      : event.key.length === 1
        ? event.key.toUpperCase()
        : event.key
  const value =
    (event.metaKey || event.ctrlKey ? 'Mod+' : '') +
    (event.altKey ? 'Alt+' : '') +
    (event.shiftKey ? 'Shift+' : '') +
    key
  return validChord(value) ? value : ''
}
// Editing shortcuts take precedence over custom workbench bindings.
export function allowedInInput(keys) {
  return keys.startsWith('Mod+') && !/^Mod\+(?:[ACVXZY]|Shift\+Z)$/.test(keys)
}
export function validateBindings(meta) {
  const rows = meta.contributes?.keybindings
  if (rows === undefined) return
  if (!Array.isArray(rows) || rows.length > 64) throw Error('Invalid keybindings')
  const ids = new Set()
  for (const row of rows) {
    if (
      !row ||
      typeof row.id !== 'string' ||
      !row.id.startsWith(meta.id + '.') ||
      !/^[-a-z0-9]+\.[\w.-]{1,80}$/.test(row.id) ||
      ids.has(row.id) ||
      [row.publicLauncher, row.palette].some(
        (v) => v !== undefined && (typeof v !== 'boolean' || row.scope !== 'global'),
      ) ||
      row.primary === null ||
      row.keys === null ||
      typeof row.title !== 'string' ||
      !row.title.trim() ||
      row.title.length > 100 ||
      (row.command !== undefined && row.command !== row.id) ||
      (row.when !== undefined && (row.when !== 'tree' || row.scope !== 'view')) ||
      !['global', 'view'].includes(row.scope) ||
      (row.primary !== undefined && row.keys !== undefined) ||
      !validMapping(row.primary ?? row.keys, row) ||
      (row.secondary !== undefined && !validMapping(row.secondary, row)) ||
      (row.titleEn !== undefined && typeof row.titleEn !== 'string')
    )
      throw Error('Invalid keybinding')
    ids.add(row.id)
  }
}
export function nextKey(e) {
  if (
    e.isComposing ||
    e.keyCode === 229 ||
    e.getModifierState?.('AltGraph') ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    e.shiftKey
  )
    return ''
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key
  return validSequence('Leader ' + key) ? key : ''
}
// A new modified chord interrupts a sequence and is handled on its own.
export function shortcutStroke(event, waiting) {
  const tail = waiting ? nextKey(event) : ''
  return { key: tail || chord(event), continuation: !!tail }
}
export function passwordTarget(event) {
  return event
    .composedPath()
    .some((node) => node instanceof HTMLInputElement && node.type === 'password')
}
function validSequence(keys) {
  return (
    typeof keys === 'string' &&
    /^Leader (?:[A-Z0-9,./=;-]|Arrow(?:Left|Right|Up|Down)|Backspace|Enter|Delete|F(?:[1-9]|1[0-2]))$/.test(
      keys,
    )
  )
}
function validMapping(keys, b) {
  return (
    keys === '' ||
    validSequence(keys) ||
    (validChord(keys) && (keys !== 'Delete' || b.when === 'tree'))
  )
}
export function shortcutOptions(global, project) {
  const get = (key) => project?.[key] ?? global?.[key]
  const leader = get('$leader'),
    delay = get('$delay')
  return {
    leader: validChord(leader) && leader !== 'Delete' ? leader : 'Alt+J',
    delay: Number.isInteger(delay) && delay >= 500 && delay <= 5000 ? delay : 2000,
    primary: get('$primary') !== false,
    secondary: get('$secondary') !== false,
  }
}
export function resolveBindings(plugins, global = {}, project = {}) {
  const options = shortcutOptions(global, project)
  const rows = []
  for (const p of plugins)
    for (const b of p.contributes?.keybindings || []) {
      function read(id, fallback) {
        const level = Object.hasOwn(project || {}, id) ? 2 : Object.hasOwn(global || {}, id) ? 1 : 0
        const raw = level === 2 ? project[id] : level ? global[id] : fallback
        return { level, value: validMapping(raw, b) ? raw : '' }
      }
      const defaults = b.primary ?? b.keys ?? '',
        secondaryDefault = b.secondary ?? ''
      const a = read(b.id, defaults),
        c = read('$' + b.id, secondaryDefault)
      rows.push({
        id: b.id,
        owner: p.id,
        title: b.title,
        titleEn: b.titleEn,
        scope: b.scope,
        when: b.when,
        active: p.active,
        defaults,
        secondaryDefault,
        level: a.level,
        secondaryLevel: c.level,
        primary: a.value,
        keys: options.primary ? a.value : '',
        secondary: options.secondary ? c.value : '',
        secondaryValue: c.value,
      })
    }
  return rows.sort(priority)
}
function priority(a, b) {
  return b.level - a.level || a.id.localeCompare(b.id)
}
export function accelerators(rows) {
  return rows
    .flatMap((b) => [
      { ...b, column: 'primary' },
      { ...b, column: 'secondary', keys: b.secondary, level: b.secondaryLevel },
    ])
    .filter((b) => b.active && b.keys)
    .sort(priority)
}

// Keep each override in the scope where the user set it.
export function editMapping(global, project, id, value) {
  const local = Object.hasOwn(project ?? {}, id)
  const next = { ...(local ? project : global) }
  if (value === undefined) delete next[id]
  else next[id] = value
  return { local, next }
}

export function shortcutConflicts(rows, id, leader) {
  const slots = accelerators(rows)
  const current = slots.find((b) => (b.column === 'secondary' ? '$' : '') + b.id === id)
  if (!current) return []
  return slots.filter(
    (other) =>
      other !== current &&
      (other.scope === 'global' || current.scope === 'global' || other.owner === current.owner) &&
      (other.keys === current.keys ||
        (current.keys === leader && other.keys.startsWith('Leader ')) ||
        (other.keys === leader && current.keys.startsWith('Leader '))),
  )
}

export function validShortcutSettings(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const entries = Object.entries(value)
  return (
    entries.length <= 4096 &&
    entries.every(([name, v]) => {
      if (name === '$primary' || name === '$secondary') return typeof v === 'boolean'
      if (name === '$leader') return validChord(v) && v !== 'Delete'
      if (name === '$delay') return Number.isInteger(v) && v >= 500 && v <= 5000
      return (
        /^\$?[a-z][a-z0-9-]{0,62}\.[\w.-]{1,80}$/.test(name) && validMapping(v, { when: 'tree' })
      )
    })
  )
}
