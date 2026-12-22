import english from '../../languages/en/messages.json' with { type: 'json' }
import chinese from '../../languages/zh-CN/messages.json' with { type: 'json' }
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { environment, workspaceExtensions } from '../../packages/services/environment.mjs'
import { serve } from '../../packages/server/index.mjs'
import { userLanguage, saveLanguage } from '../../packages/services/language.mjs'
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

test('English on first run, Chinese across local and global workspaces, temporary read-only changes', async (t) => {
  const temp = isolate(t)
  const global = join(temp, '.studio')
  async function workspace(name, home, readonly = false) {
    const root = join(temp, name)
    fs.mkdirSync(root, { recursive: true })
    const opts = { root, home, readonly, wid: hash(root) }
    const env = environment(opts)
    if (!readonly) env.sync()
    if (name === 'first') env.toggle('skill', 'studio-plugin-dev', true)
    const effective =
      name === 'mixed' ? workspaceExtensions(env, environment({ home: global })) : env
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
  const first = await workspace('first', local)
  assert.equal((await first()).config.language, 'en')
  assert(!fs.existsSync(global))
  const instructions = { op: 'skillText', args: { id: 'studio-plugin-dev' } }
  assert.match(await first(instructions), /# Plugin development/)
  assert(!fs.existsSync(join(temp, 'first', 'AGENTS.md')))
  assert(!fs.existsSync(join(local, 'skills.json')))
  const connected = await first({ op: 'connectSkills', args: { confirmed: true } })
  const skill = connected.skills.find((s) => s.id === 'studio-plugin-dev')
  assert.equal(skill.installationScope, 'local')
  assert.equal(skill.distribution, 'official')
  assert(!skill.shadowedGlobalVersion)
  assert(!skill.active)
  assert.match(await first(instructions), /# Plugin development/)
  await first({
    op: 'toggle',
    args: { type: 'skill', id: skill.id, enabled: true, selectionVersion: skill.selectionVersion },
  })
  assert.match(await first(instructions), /# Plugin development/)
  assert.match(fs.readFileSync(join(local, 'AGENTS.md'), 'utf8'), /Check your environment/)
  await first('zh-CN')
  assert.match(await first(instructions), new RegExp('# ' + chinese['Plugin development']))
  assert.equal(JSON.parse(fs.readFileSync(join(local, 'config.json'))).language, undefined)
  assert.equal(userLanguage(), 'zh-CN')
  const second = await workspace('second', global)
  const disabled = (await second()).skills.find((row) => row.id === 'studio-plugin-dev')
  assert.equal(disabled.active, false)
  assert.equal(disabled.distribution, 'official')
  assert.equal(disabled.installationScope, 'global')
  assert.match(await second(instructions), new RegExp('# ' + chinese['Plugin development']))
  assert.equal((await second()).config.language, 'zh-CN')
  assert.match(
    fs.readFileSync(join(global, 'AGENTS.md'), 'utf8'),
    new RegExp(
      chinese[
        'Check your environment with studio doctor. Run studio sync --dry-run before updating.'
      ].split('studio doctor')[0] + 'studio doctor',
    ),
  )
  const mixed = await workspace('mixed', join(temp, 'mixed', '.studio'))
  const merged = await mixed()
  const fallback = await second()
  for (const kind of ['plugins', 'skills']) {
    for (const item of fallback[kind]) {
      assert.equal(item.installationScope, 'global')
      const matches = merged[kind].filter((m) => m.id === item.id)
      assert.equal(matches.length, 1)
      assert.equal(matches[0].installationScope, 'local')
      assert.equal(matches[0].distribution, 'official')
      assert.equal(matches[0].shadowedGlobalVersion, item.version)
    }
  }
  const reader = await workspace('third', global, true)
  assert.match(await reader(instructions), new RegExp('# ' + chinese['Plugin development']))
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

test('English is the default for skill metadata and presentation keys', () => {
  for (const id of Object.keys(JSON.parse(fs.readFileSync('presets/skills.json')))) {
    const dir = join('skills/official', id)
    const meta = JSON.parse(fs.readFileSync(join(dir, 'skill.json')))
    const body = fs.readFileSync(join(dir, 'SKILL.md'), 'utf8')
    assert(body.includes('description: ' + meta.description + '\n'))
    assert(body.includes('# ' + meta.title + '\n'))
    assert(chinese[meta.title] && chinese[meta.description])
  }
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
  assert.equal(translate('ja', 'Plugin development', row.messages), 'Plugin development')
})

test('Bundled translations use English keys and cover all official skills', async () => {
  const { valid } = await import('../../packages/contracts/index.mjs')
  const { cliText } = await import('../../packages/services/language.mjs')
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
    assert.equal(cliText('Workspace', locale), dictionary['Workspace'])
    for (const id of Object.keys(JSON.parse(fs.readFileSync('presets/skills.json')))) {
      const root = join('skills/official', id)
      const meta = JSON.parse(fs.readFileSync(join(root, 'skill.json')))
      const body = fs.readFileSync(join(root, 'SKILL.' + locale.split('-')[0] + '.md'), 'utf8')
      assert(body.includes('description: ' + dictionary[meta.description] + '\n'))
      assert(body.includes('# ' + dictionary[meta.title] + '\n'))
      for (const [, value] of body.matchAll(/```json\n([\s\S]*?)\n```/g)) JSON.parse(value)
      for (const [, link] of body.matchAll(/\]\(([^)]+)\)/g))
        assert(fs.existsSync(join(root, link)))
    }
  }
})

test('Initial global sync preserves storage and rejects links and unknown directories', (t) => {
  const temp = isolate(t)
  const home = join(temp, '.studio')
  fs.mkdirSync(home)
  saveLanguage('zh-CN')
  const storage = join(home, 'keys')
  fs.symlinkSync(temp, storage, 'dir')
  const sync = () => environment({ home }).sync()
  assert.throws(sync, /unmanaged/i)
  fs.unlinkSync(storage)
  fs.mkdirSync(storage)
  fs.writeFileSync(join(storage, 'fixture'), 'keep')
  fs.mkdirSync(join(home, 'unknown'))
  assert.throws(sync, /unmanaged/i)
  fs.rmdirSync(join(home, 'unknown'))
  sync()
  assert.equal(userLanguage(), 'zh-CN')
  assert.equal(fs.readFileSync(join(storage, 'fixture'), 'utf8'), 'keep')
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
    'skills',
    'docs',
    'presets',
  ])
    inspect(dir)
})
