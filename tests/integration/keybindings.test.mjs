import sourcePaths from '../../presets/sources.json' with { type: 'json' }
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  accelerators,
  shortcutOptions,
  nextKey,
  shortcutStroke,
  allowedInInput,
  chord,
  validChord,
  resolveBindings,
  validateBindings,
} from '../../packages/contracts/keybindings.mjs'
import { descriptor } from '../../packages/contracts/descriptors.mjs'
const binding = {
  id: 'probe.open',
  title: 'Open',
  keys: 'Mod+P',
  scope: 'global',
}
const plugin = (...keybindings) => ({
  id: 'probe',
  active: true,
  contributes: { keybindings },
})
test('Portable shortcuts match exact modifiers, preserving composition and AltGraph', () => {
  assert.equal(chord({ key: 'p', metaKey: true }), 'Mod+P')
  assert.equal(chord({ key: 'P', ctrlKey: true, shiftKey: true }), 'Mod+Shift+P')
  assert.equal(chord({ key: 'π', code: 'KeyP', metaKey: true, altKey: true }), 'Mod+Alt+P')
  for (const rest of [
    { isComposing: true },
    { keyCode: 229 },
    { getModifierState: () => true },
    { metaKey: true },
  ]) {
    assert.equal(chord({ key: 'p', ctrlKey: true, ...rest }), '')
  }
  assert.equal(chord({ key: 'F2' }), 'F2')
  assert.equal(validChord('Mod+Mod+P'), false)
})
test('Declarations are qualified, unique, bounded and cannot alias host commands', () => {
  validateBindings(plugin(binding))
  for (const bad of [
    { id: 'layout.settings' },
    { command: 'privacy.lock' },
    { keys: 'P' },
    { scope: 'other' },
    { keys: 'F13' },
    { secondary: 'Leader abc' },
    { primary: 'F4' },
    { scope: 'view', keys: 'Delete' },
    { keys: 4 },
    { title: '' },
  ])
    assert.throws(() => validateBindings(plugin({ ...binding, ...bad })))
  assert.throws(() => validateBindings(plugin(binding, binding)))
})
test('Workspace and environment overrides support unbinding, conflicts, reset and inactive plugins', () => {
  const other = {
    id: 'core',
    active: true,
    official: true,
    contributes: { keybindings: [{ ...binding, id: 'core.open' }] },
  }
  const plugins = [plugin(binding), other]
  assert.equal(resolveBindings(plugins)[0].id, 'core.open')
  const global = { 'probe.open': 'Mod+K' }
  assert.equal(resolveBindings(plugins, global)[0].keys, 'Mod+K')
  assert.equal(resolveBindings(plugins, global, { 'probe.open': '' })[0].keys, '')
  assert.equal(resolveBindings(plugins, global, { 'core.open': 'Mod+K' })[0].owner, 'core')
  plugins[0].active = false
  assert.equal(resolveBindings(plugins, global)[0].active, false)
  assert.equal(binding.keys, 'Mod+P')
})
test('All default manifests match generated shortcut documentation and mounted SDK handlers', () => {
  const catalog = JSON.parse(fs.readFileSync('dist/catalog.json'))
  for (const id of JSON.parse(fs.readFileSync('presets/default.json'))) {
    const p = catalog[id]
    validateBindings(p)
    const rows = descriptor(p).keybindings
    assert.equal(rows.length, p.contributes?.keybindings?.length ?? 0, id)
    if (!rows.length) continue
    const source = fs
      .readdirSync('plugins/' + id + '/src', { recursive: true })
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => fs.readFileSync('plugins/' + id + '/src/' + f, 'utf8'))
      .join('\n')
    for (const row of rows)
      assert.ok(
        source
          .replace(/useKeybinding\(\s*/g, 'useKeybinding(')
          .includes("useKeybinding('" + row.id + "'"),
        row.id,
      )
  }
})

test('Editable targets keep selection, clipboard, undo and redo even when remapped', () => {
  for (const keys of [
    'Mod+C',
    'Mod+X',
    'Mod+V',
    'Mod+A',
    'Mod+Z',
    'Mod+Y',
    'Mod+Shift+Z',
    'Delete',
    'F2',
    'Alt+ArrowLeft',
  ])
    assert.equal(allowedInInput(keys), false, keys)
  for (const keys of ['Mod+S', 'Mod+P', 'Mod+Shift+P'])
    assert.equal(allowedInInput(keys), true, keys)
})

test('Independent shortcut columns, inheritance, switches and prefix validation', () => {
  const item = {
    ...binding,
    keys: undefined,
    primary: 'Mod+P',
    secondary: 'Leader F',
  }
  validateBindings(plugin(item))
  const plugins = [plugin(item)]
  const global = {
    'probe.open': 'F4',
    '$probe.open': 'Leader H',
    $primary: false,
  }
  const project = { '$probe.open': '', $primary: true }
  assert.deepEqual(
    accelerators(resolveBindings(plugins, global)).map((x) => x.keys),
    ['Leader H'],
  )
  assert.deepEqual(
    accelerators(resolveBindings(plugins, global, project)).map((x) => x.keys),
    ['F4'],
  )
  assert.equal(accelerators(resolveBindings(plugins, global, { $secondary: false })).length, 0)
  assert.equal(shortcutOptions({ $leader: 'Alt+B' }, { $delay: 3000 }).leader, 'Alt+B')
  assert.equal(shortcutOptions({}, { $delay: 99999 }).delay, 2000)
  assert.equal(nextKey({ key: 'f' }), 'F')
  assert.equal(nextKey({ key: 'f', isComposing: true }), '')
  assert.equal(nextKey({ key: 'f', metaKey: true }), '')
})
test('Both columns compete by override level for all four collision combinations', () => {
  for (const a of ['', '$'])
    for (const b of ['', '$']) {
      const plugins = [plugin(binding, { ...binding, id: 'probe.two' })]
      const rows = accelerators(
        resolveBindings(plugins, { [a + 'probe.open']: 'F4' }, { [b + 'probe.two']: 'F4' }),
      )
      assert.equal(rows.find((r) => r.keys === 'F4').id, 'probe.two')
    }
})
test('Every binding declared by the active preset has two usable accelerators', () => {
  const plugins = Object.values(JSON.parse(fs.readFileSync('dist/catalog.json'))).map((p) => ({
    ...p,
    active: true,
  }))
  const rows = resolveBindings(plugins)
  const expected = JSON.parse(fs.readFileSync('presets/default.json')).flatMap(id => {
    const pkg = JSON.parse(fs.readFileSync((sourcePaths[id] ?? 'plugins/' + id) + '/package.json'))
    return (pkg.studio.contributes?.keybindings ?? []).map(binding => binding.id)
  })
  assert(expected.length > 0)
  assert.deepEqual(rows.map(row => row.id).sort(), expected.sort())
  assert.equal(accelerators(rows).length, expected.length * 2)
  for (const b of rows) assert.match(b.secondary, /^Leader /)
})

test('Published shortcut declarations are usable without private contract modules', () => {
  const types = fs.readFileSync('dist/plugin-types/sdk/keybindings.d.ts', 'utf8')
  assert.doesNotMatch(types, /\.\.\/contracts\//)
  for (const name of ['shortcutOptions', 'shortcutNextKey', 'useKeybindings'])
    assert.ok(types.includes('function ' + name + '('), name)
})

test('Pending sequences allow another chord, a fresh leader and Backspace as a suffix', () => {
  assert.deepEqual(shortcutStroke({ key: 's', ctrlKey: true }, true), {
    key: 'Mod+S',
    continuation: false,
  })
  assert.deepEqual(shortcutStroke({ key: 'j', altKey: true }, true), {
    key: 'Alt+J',
    continuation: false,
  })
  assert.deepEqual(shortcutStroke({ key: 'Backspace' }, true), {
    key: 'Backspace',
    continuation: true,
  })
  assert.equal(shortcutStroke({ key: 'ArrowDown', altKey: true }, false).key, 'Alt+ArrowDown')
  for (const flags of [{ isComposing: true }, { keyCode: 229 }, { getModifierState: () => true }])
    assert.equal(shortcutStroke({ key: 'g', ...flags }, true).key, '')
})

test('An existing project mapping stays local when its value passes through the global default', async () => {
  const { editMapping } = await import('../../packages/contracts/keybindings.mjs')
  const global = { $secondary: true, $delay: 3000, 'probe.open': 'F7' }
  let project = { $secondary: false, $delay: 1000, 'probe.open': 'F6' }
  for (const [key, value] of Object.entries(global)) {
    const original = project[key]
    const equal = editMapping(global, project, key, value)
    const again = editMapping(global, equal.next, key, original)
    assert.ok(equal.local && again.local)
    assert.deepEqual(again.next, project)
    project = again.next
  }
  const reset = editMapping(global, project, 'probe.open')
  assert.equal(reset.local, true)
  assert.equal(resolveBindings([plugin(binding)], global, reset.next)[0].keys, 'F7')
  const fresh = editMapping(global, reset.next, '$probe.open', 'Leader G')
  assert.equal(fresh.local, false)
  assert.equal(fresh.next['$probe.open'], 'Leader G')
  assert.equal(global['$probe.open'], undefined)
})

test('Core resolves primary, secondary and leader conflicts without any layout', async () => {
  const { shortcutConflicts, validShortcutSettings } =
    await import('../../packages/contracts/keybindings.mjs')
  const rows = resolveBindings([
    plugin(
      { ...binding, secondary: 'Leader X' },
      { ...binding, id: 'probe.other', secondary: 'Mod+P' },
      { ...binding, id: 'probe.single', keys: 'Alt+J' },
    ),
  ])
  assert.equal(shortcutConflicts(rows, 'probe.open', 'Alt+J').length, 2)
  assert.equal(shortcutConflicts(rows, '$probe.other', 'Alt+J').length, 2)
  assert.equal(shortcutConflicts(rows, '$probe.open', 'Alt+J')[0].id, 'probe.single')
  assert.equal(shortcutConflicts(rows, 'probe.single', 'Alt+J')[0].id, 'probe.open')
  assert(validShortcutSettings({ 'probe.open': 'F4', '$probe.open': 'Leader C', $delay: 750 }))
  for (const bad of [
    null,
    [],
    { $delay: 1 },
    { $leader: 'Delete' },
    { 'probe.open': 'bad' },
    { $primary: 1 },
  ])
    assert(!validShortcutSettings(bad))
})
