import english from '../../languages/en/messages.json' with { type: 'json' }
import chinese from '../../languages/zh-CN/messages.json' with { type: 'json' }
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { environment, directoryExtensions } from '../../packages/services/environment.mjs'
import { serve } from '../../packages/server/index.mjs'
import { execFileSync } from 'node:child_process'
import {
  cliText,
  userLanguage,
  saveLanguage,
  matchSystemLanguage,
} from '../../packages/services/language.mjs'
import { hash } from '../../packages/services/files.mjs'

function isolate(t) {
  const before = process.env.HOME
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-locale-'))
  process.env.HOME = temp
  t.after(() => {
    if (before === undefined) delete process.env.HOME
    else process.env.HOME = before
    fs.rmSync(temp, { recursive: true, force: true })
  })
  return temp
}

test('Host locales select only supported languages and respect Chinese script', () => {
  for (const [tag, expected] of Object.entries({
    'zh-Hans': 'zh-CN',
    zh_CN: 'zh-CN',
    'zh-SG': 'zh-CN',
    'zh-Hant-CN': 'en',
    'zh-TW': 'en',
    'zh-HK': 'en',
    'de_AT.UTF-8': 'de',
    'ja-JP': 'ja',
    'ko-KR': 'ko',
    'en-US': 'en',
    'fr-FR': 'en',
    C: 'en',
    '???': 'en',
  }))
    assert.equal(matchSystemLanguage(tag), expected, tag)
  assert.equal(matchSystemLanguage(undefined), 'en')
})

test('Automatic selection follows host changes across launches until overridden', (t) => {
  const home = isolate(t)
  const launch = (locale) =>
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        "import { userLanguage } from './packages/services/language.mjs'; console.log(userLanguage())",
      ],
      { encoding: 'utf8', env: { ...process.env, LC_ALL: locale } },
    ).trim()
  assert.equal(launch('ja_JP.UTF-8'), 'ja')
  assert(!fs.existsSync(join(home, '.studio')))
  saveLanguage('en')
  assert.equal(launch('de_DE.UTF-8'), 'en')
  saveLanguage('system')
  assert.equal(launch('de_DE.UTF-8'), 'de')
  assert.equal(launch('fr_FR.UTF-8'), 'en')
  if (process.platform === 'darwin') {
    const dir = join(home, 'Library/Preferences')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(
      join(dir, '.GlobalPreferences.plist'),
      '<plist version="1.0"><dict><key>AppleLanguages</key><array><string>zh-Hans-CN</string><string>en</string></array></dict></plist>',
    )
    assert.equal(launch('en_US.UTF-8'), 'zh-CN')
  }
})

test('System language on first run, Chinese across local and global workspaces, temporary read-only changes', async (t) => {
  const temp = isolate(t)
  const global = join(temp, '.studio')
  async function explorer(name, home, readonly = false) {
    const root = join(temp, name)
    fs.mkdirSync(root, { recursive: true })
    const opts = { root, home, readonly }
    const env = environment(opts)
    const effective =
      name === 'mixed' ? directoryExtensions(env, environment({ home: global })) : env
    const app = await serve(opts, effective, 0, true)
    t.after(() => {
      app.server.closeAllConnections()
      app.server.close()
    })
    const html = await (await fetch(app.url)).text()
    const token = html.match(/name="studio" content="([^"]+)"/)[1]
    assert(html.includes('lang="' + userLanguage() + '"'))
    return async (value) => {
      const input =
        typeof value === 'object'
          ? value
          : value === undefined
            ? { op: 'bootstrap' }
            : { op: 'config', args: { key: 'language', value } }
      const response = await fetch(app.url + '/api', {
        method: 'POST',
        headers: { origin: app.url, 'x-studio': token },
        body: JSON.stringify(input),
      })
      const data = await response.json()
      assert(response.ok, data.error)
      return data.value
    }
  }
  const local = join(temp, 'first', '.studio')
  const first = await explorer('first', local)
  assert.equal((await first()).config.languagePreference, 'system')
  assert.equal((await first()).config.language, userLanguage())
  assert(!fs.existsSync(global))
  const instructions = { op: 'skillText', args: { id: 'document' } }
  assert.match(await first(instructions), /# Interactive documents/)
  assert(!fs.existsSync(join(temp, 'first', 'AGENTS.md')))
  assert(!fs.existsSync(join(local, 'skills.json')))
  const input = {id:'studio', enabled:true}
  const plan = await first({op:'connectDiscovery', args:{...input, action:'preview'}})
  const connected = await first({ op:'connectDiscovery', args:{...input, action:'apply', confirmed:true, token:plan.token} })
  const skill = connected.plugins.find((s) => s.id === 'document')
  assert.equal(skill.installationScope, 'local')
  assert.equal(skill.distribution, 'official')
  assert(!skill.shadowedGlobalVersion)
  assert(skill.active && skill.hasGuide && connected.discoveryConnected)
  assert(!fs.existsSync(join(local,'AGENTS.md')))
  await first('zh-CN')
  assert.match(await first(instructions), new RegExp('# ' + chinese['Interactive documents']))
  assert(!fs.existsSync(join(local,'config.json')))
  assert.equal(userLanguage(), 'zh-CN')
  const cacheMessage = 'Build cache valid, skipping build'
  assert.equal(cliText(cacheMessage), cacheMessage)
  assert.equal(cliText(cacheMessage, 'zh-CN'), chinese[cacheMessage])
  const second = await explorer('second', global)
  const disabled = (await second()).plugins.find((row) => row.id === 'document')
  assert(disabled.active && disabled.hasGuide)
  assert.equal(disabled.distribution, 'official')
  assert.equal(disabled.installationScope, 'global')
  assert.match(await second(instructions), new RegExp('# ' + chinese['Interactive documents']))
  assert.equal((await second()).config.language, 'zh-CN')
  assert(!fs.existsSync(join(global,'AGENTS.md')))
  const mixed = await explorer('mixed', join(temp, 'mixed', '.studio'))
  const merged = await mixed()
  const fallback = await second()
  for (const kind of ['plugins']) {
    for (const item of fallback[kind]) {
      assert.equal(item.installationScope, 'global')
      const matches = merged[kind].filter((m) => m.id === item.id)
      assert.equal(matches.length, 1)
      assert.equal(matches[0].installationScope, 'global')
      assert.equal(matches[0].distribution, 'official')
      assert.equal(matches[0].shadowedGlobalVersion, undefined)
    }
  }
  const reader = await explorer('third', global, true)
  assert.match(await reader(instructions), new RegExp('# ' + chinese['Interactive documents']))
  await reader('system')
  assert.equal((await reader()).config.languagePreference, 'system')
  assert.equal(userLanguage(), 'zh-CN')
  await reader('en')
  assert.equal((await reader()).config.language, 'en')
  assert.equal(userLanguage(), 'zh-CN')
  const write = fs.writeFileSync
  const denied = t.mock.method(fs, 'writeFileSync', (path, ...args) => {
    if (String(path).startsWith(join(global, 'config.json.studio-')))
      throw Object.assign(new Error('permission denied'), { code: 'EPERM' })
    return write(path, ...args)
  })
  assert.deepEqual(await first('ja'), { temporary: true })
  assert.equal((await first()).config.language, 'ja')
  assert.equal((await second()).config.language, 'zh-CN')
  assert.equal(userLanguage(), 'zh-CN')
  denied.mock.restore()
  await first('de')
  assert.equal((await first()).config.language, 'de')
  assert.equal(userLanguage(), 'de')
  await second('en')
  assert.equal((await first()).config.language, 'en')
  await first('system')
  assert.equal((await second()).config.languagePreference, 'system')
  assert.equal((await second()).config.language, userLanguage())
})

test('user language preserves other preferences and rejects links and invalid locales', (t) => {
  const temp = isolate(t)
  const home = join(temp, '.studio')
  fs.mkdirSync(home)
  const file = join(home, 'config.json')
  fs.writeFileSync(file, JSON.stringify({ theme: 'dark' }))
  saveLanguage('zh-CN')
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), { theme: 'dark', language: 'zh-CN' })
  assert.throws(() => saveLanguage('"><x>'))
  fs.renameSync(file, join(temp, 'backup'))
  fs.symlinkSync(join(temp, 'backup'), file)
  assert.throws(() => saveLanguage('en'))
  assert.equal(JSON.parse(fs.readFileSync(join(temp, 'backup'))).language, 'zh-CN')
})

test('English is the default for extension guides', () => {
  assert.match(fs.readFileSync('plugins/document/skill/SKILL.md','utf8'),/# Interactive documents/)
})

test('language packs validate dictionaries and fall back to English for missing strings', async () => {
  const { valid } = await import('../../packages/contracts/index.mjs')
  const { build } = await import('esbuild')
  const out = await build({
    entryPoints: ['packages/sdk/i18n.ts'],
    bundle: true,
    write: false,
    format: 'esm',
  })
  const { translate } = await import(
    'data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].contents).toString('base64')
  )
  for (const [id, label] of Object.entries({
    todo: 'To do',
    'in-progress': 'In progress',
    done: 'Done',
  })) {
    assert.equal(translate('en', id), label)
    assert.equal(translate('zh-CN', id, chinese), chinese[id])
    assert.match(chinese[id], /\p{Script=Han}/u)
    assert.equal(translate('fr', id, {}), label)
  }
  const row = {
    slot: 'ui.languages',
    id: 'ja',
    title: 'Japanese',
    messages: { Settings: 'Translated settings' },
  }
  const validate = (change = {}) =>
    valid(
      {
        type: 'plugin',
        id: 'lang-ja',
        apiVersion: 1,
        version: '1.0.0',
        contributes: { slots: [{ ...row, ...change }] },
      },
      'plugin',
    )
  validate()
  for (const change of [
    { id: 'en' },
    { id: 'zh-CN' },
    { messages: { Settings: 1 } },
    { messages: [] },
    { messages: {} },
  ])
    assert.throws(() => validate(change))
  assert.equal(translate('ja', 'Settings', row.messages), 'Translated settings')
  assert.equal(translate('ja', 'Interactive documents', row.messages), 'Interactive documents')
})

test('Bundled translations use English keys and cover all official skills', async () => {
  const { valid } = await import('../../packages/contracts/index.mjs')
  for (const locale of ['ja', 'ko', 'de', 'zh-CN']) {
    const dictionary =
      locale === 'zh-CN'
        ? chinese
        : (() => {
            const folder = join('languages', locale)
            const pkg = JSON.parse(fs.readFileSync(join(folder, 'package.json')))
            const pack = valid(JSON.parse(fs.readFileSync(join(folder, 'plugin.json'))), 'plugin')
            assert.equal(pkg.version, pack.version)
            const row = pack.contributes.slots[0]
            assert.equal(row.id, locale)
            assert.equal(row.slot, 'ui.languages')
            return row.messages
          })()
    const keys = Object.keys(dictionary)
    assert.deepEqual(
      keys.sort(),
      Object.keys(english).sort(),
      locale + ' must match the English catalog',
    )
    for (const key of keys) {
      assert.doesNotMatch(key, /\p{Script=Han}/u)
      const value = dictionary[key]
      assert(value?.trim(), locale + ' missing ' + key)
      assert.doesNotMatch(value, /[�⁇]|<unk>/)
      const tokens = (s) => (s.match(/\{\w+\}|--[a-z-]+/g) || []).sort()
      assert.deepEqual(tokens(value), tokens(key), locale + ' ' + key)
    }
    assert.equal(cliText('Folder', locale), dictionary['Folder'])
    for (const [root,name] of [['plugins/document/skill','SKILL'],['packages/cli/guides','development'],['packages/cli/guides','skill'],['packages/cli/guides','workbench']]) {
      const body = fs.readFileSync(join(root, name+'.' + locale.split('-')[0] + '.md'), 'utf8')
      for (const [, value] of body.matchAll(/```json\n([\s\S]*?)\n```/g)) JSON.parse(value)
      for (const [, link] of body.matchAll(/\]\(([^)]+)\)/g))
        assert(fs.existsSync(join(root, link)))
    }
  }
})

test('Bundled discovery leaves existing storage untouched', t => {
  const temp = isolate(t)
  const home = join(temp, '.studio')
  fs.mkdirSync(home)
  saveLanguage('zh-CN')
  fs.symlinkSync(temp, join(home,'unknown'), 'dir')
  const before = fs.readdirSync(home)
  assert(environment({home}).inspect().some(r => r.active))
  assert.deepEqual(fs.readdirSync(home),before)
  assert.equal(userLanguage(), 'zh-CN')
})

test('Default source and fixtures use English and keep localized text in language packs', () => {
  function inspect(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (!['node_modules', 'dist', 'languages', '.studio', 'command-ja'].includes(entry.name))
          inspect(path)
      } else if (entry.isFile() && /\.(?:[cm]?[jt]sx?|json|css|html)$/.test(entry.name)) {
        assert(!/\p{Script=Han}/u.test(fs.readFileSync(path, 'utf8')), path)
      }
    }
  }
  for (const dir of [
    'packages',
    'plugins',
    'examples',
    'tools',
    'tests',
    'docs',
    'presets',
  ])
    inspect(dir)
})
