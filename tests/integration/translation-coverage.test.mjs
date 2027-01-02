import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'
import { languagePack } from '../fixtures/language-pack.mjs'

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const locales = fs
  .readdirSync('languages')
  .filter((id) => fs.existsSync('languages/' + id + '/package.json'))
const english = languagePack('en').messages
const catalogs = locales.map((id) => [id, languagePack(id).messages])

test('Every default plugin has a localized, single-line settings description', () => {
  const sources = read('presets/sources.json')
  const languages = new Map(catalogs)
  for (const locale of ['en', 'zh-CN', 'de', 'ja', 'ko'])
    assert(languages.has(locale), 'Missing language pack: ' + locale)
  for (const id of read('presets/default.json')) {
    const { studio } = read((sources[id] ?? 'plugins/' + id) + '/package.json')
    const key = studio.description
    assert.equal(studio.id, id)
    assert(typeof key === 'string' && key.trim() && key !== studio.title, id + ' missing studio.description')
    assert.match(key, /^[A-Z].*[.]$/, id + ' needs an English sentence')
    for (const [locale, messages] of languages) {
      const text = messages[key]
      const context = id + ' / ' + locale
      assert(Object.hasOwn(messages, key) && typeof text === 'string' && text.trim(), context)
      assert.equal(text, text.trim(), context)
      assert.doesNotMatch(text, /[\r\n]/, context)
      if (locale === 'en') assert.equal(text, key, context)
      else assert.notEqual(text, key, context + ' needs a translation')
    }
  }
})

test('Official manifests and static interface keys have direct translations in every bundled language', () => {
  const keys = new Map()
  function add(key, file) {
    if (typeof key === 'string' && key.trim())
      keys.set(Object.hasOwn(english, key) ? key : key.trim().replace(/\s*\n\s*/g, ' '), file)
  }
  function walk(data, file) {
    if (!data || typeof data !== 'object') return
    for (const [field, value] of Object.entries(data)) {
      if (
        ['title', 'description', 'label', 'tooltip', 'placeholder'].includes(field) &&
        !['Zinc', 'Sitenera'].includes(value)
      )
        add(value, file)
      walk(value, file)
    }
  }
  const git = read('plugins/git/languages/en.json')
  for (const folder of ['plugins', 'packages', 'clients']) {
    for (const name of fs.readdirSync(folder, { recursive: true })) {
      if (/(^|\/)(node_modules|dist|\.studio)\//.test(name)) continue
      const file = folder + '/' + name
      if (folder !== 'packages' && name.endsWith('package.json')) {
        const meta = read(file).studio
        if (meta?.type === 'plugin') walk(meta, file)
      }
      if (!/\.(?:tsx?|[cm]?jsx?)$/.test(name) || name.endsWith('.d.ts')) continue
      const src = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest)
      function visit(n) {
        if (
          ts.isCallExpression(n) &&
          ts.isIdentifier(n.expression) &&
          ['t', 'trusted', 'currentText', 'uiText', 'cliText', 'translate', 'label'].includes(
            n.expression.text,
          )
        ) {
          const arg = n.arguments[0]
          if (arg && ts.isStringLiteralLike(arg)) {
            if (file.startsWith('plugins/git/') && n.expression.text === 't')
              assert(Object.hasOwn(git, arg.text), file + ' ' + arg.text)
            else add(arg.text, file)
          }
        }
        if (
          ts.isJsxText(n) &&
          (/^[A-Z][a-z]+ [a-z]+.*[.!?]$/s.test(n.text.trim()) ||
            /^[A-Z][a-z]+ (?:ID|URL)$/.test(n.text.trim())) &&
          n.text.trim() !== 'The quick brown fox jumps over the lazy dog.'
        )
          add(n.text, file)
        if (
          ts.isJsxAttribute(n) &&
          n.initializer &&
          ts.isStringLiteral(n.initializer) &&
          [
            'title',
            'tooltip',
            'label',
            'aria-label',
            'confirm',
            'cancel',
            'description',
            'placeholder',
            'alt',
            'hint',
            'readOnlyReason',
            'error',
          ].includes(n.name.getText(src)) &&
          /^[A-Za-z]+ /.test(n.initializer.text)
        )
          add(n.initializer.text, file)
        ts.forEachChild(n, visit)
      }
      visit(src)
    }
  }
  const missing = []
  for (const [key, file] of keys)
    for (const [id, messages] of catalogs) {
      if (!Object.hasOwn(messages, key) || !messages[key].trim()) missing.push({ file, key, id })
    }
  assert.deepEqual(missing, [])
})

test('Plugin-owned dictionaries have complete locale keys and nonempty values', () => {
  const check = (file, base, translated) => {
    assert.deepEqual(Object.keys(translated).sort(), Object.keys(base).sort(), file)
    for (const [key, value] of Object.entries(translated))
      assert(typeof value === 'string' && value.trim(), file + ' ' + key)
  }
  const dir = 'plugins/sitenera/languages/'
  for (const locale of locales) {
    const file = 'plugins/git/languages/' + locale + '.json'
    check(file, read('plugins/git/languages/en.json'), read(file))
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith('.json') || name === 'site-starter.json') continue
      const pack = read(dir + name)
      check(name + ' ' + locale, pack.en, pack[locale.split('-')[0]])
    }
  }
})

test('Chinese plugin names agree across settings, navigation, panels and guides', () => {
  const zh = languagePack('zh-CN').messages
  assert.equal(read('plugins/git/languages/zh-CN.json').title, zh.Git)
  assert.match(zh.Git, /Git/)
  for (const key of [
    'Open Explorer',
    'Explorer toolbar',
    'Explorer content',
    'Explorer status',
    'Explorer summary',
  ]) {
    assert(zh[key].includes(zh.Explorer), key)
  }
  for (const id of [
    'git',
    'explorer',
    'authorization',
    'resource-contract',
    'privacy-contract',
    'service-contract',
    'web-contract',
    'web-preview',
    'proxy',
  ]) {
    const { title } = read('plugins/' + id + '/package.json').studio
    const skill = fs.readFileSync('plugins/' + id + '/skill/SKILL.zh.md', 'utf8')
    assert.equal(skill.match(/^# (.+)$/m)?.[1], zh[title], id)
  }
})
