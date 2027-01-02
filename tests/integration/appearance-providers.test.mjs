import test from 'node:test'
import assert from 'node:assert/strict'
import {
  layers,
  mergeLayers,
  selectProvider,
  interfaceLanguage,
} from '../../packages/contracts/configuration.mjs'
import { validateAppearance } from '../../packages/contracts/appearance.mjs'
import { matchSystemLanguage, cliText } from '../../packages/services/language.mjs'

test('Provider identity, overlay order, scope and removal never depend on plugin load order', () => {
  const plugins = [
    { id: 'base', source: 'builtin' },
    { id: 'personal', global: true },
    { id: 'project' },
    { id: 'another' },
  ]
  const rows = plugins.map(({ id: owner }) => ({
    id: 'en',
    owner,
    order: 999,
    messages: { Title: owner, [owner]: owner },
  }))
  const resolve = (items, preferred) => mergeLayers(layers(items, plugins, preferred), 'messages')
  assert.equal(resolve(rows).Title, 'project')
  assert.deepEqual(resolve(rows), resolve([...rows].reverse()))
  assert.equal(resolve(rows, ['personal:en']).Title, 'personal')
  assert.equal(resolve(rows, ['personal:en']).project, 'project')
  assert.equal(resolve(rows.slice(0, 2), ['project:en']).Title, 'personal')
  assert.equal(resolve(rows.slice(0, 1)).Title, 'base')
  assert.equal(selectProvider(rows, 'project:en').owner, 'project')
  assert.equal(selectProvider(rows.slice(0, 1), 'project:en').owner, 'base')
  assert.equal(interfaceLanguage('ja', []), 'en')
  assert.equal(matchSystemLanguage('zh-TW', ['zh-CN']), 'en')
  assert.equal(matchSystemLanguage('zh-TW', ['zh-Hant']), 'zh-Hant')
  assert.equal(cliText('Settings', 'en'), 'Settings')
})
test('Appearance accepts only bounded metrics and static resources', () => {
  const theme = { slot: 'ui.themes', metrics: { radius: 8, spacing: 4, motionDuration: 0 } }
  validateAppearance(theme)
  assert.throws(() => validateAppearance({ ...theme, recipes: { button: { radius: 'url(a)' } } }))
  assert.throws(() => validateAppearance({ ...theme, recipes: { 'html *': { radius: 7 } } }))
  for (const metrics of [
    { radius: -1 },
    { spacing: 22 },
    { lineHeight: NaN },
    { color: 'red' },
    { shadow: 'url(a)' },
    {},
  ])
    assert.throws(() => validateAppearance({ ...theme, metrics }))
  assert.throws(() => validateAppearance({ ...theme, command: 'x' }))
  assert.throws(() => validateAppearance({ slot: 'ui.icons', paths: { home: '<svg/>' } }))
  assert.throws(() =>
    validateAppearance({ slot: 'ui.fonts', role: 'mono', file: '../file.woff2' }, []),
  )
})
