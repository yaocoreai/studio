import sourcePaths from '../../presets/sources.json' with { type: 'json' }
import { handbook } from '../../plugins/layout/src/handbook.ts'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { commands as registry, commandIndex } from '../../packages/cli/commands.mjs'
import { connectDiscovery } from '../../packages/services/skill-guide.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { dirname, resolve } from 'node:path'
import { compile } from '@mdx-js/mdx'
import { mxEntries } from '../../plugins/multilingual/src/mx-entry.ts'

test('Documentation projects have renderable entries and valid local links', async () => {
  const read = (file) => fs.readFileSync(file, 'utf8')
  const projects = [...fs.globSync('docs/*.mx'), ...fs.globSync('plugins/*/docs/*.mx')]
  assert(projects.length)
  for (const project of projects) {
    assert(project.endsWith('.mx'),project)
    const root=resolve(project)
    const files=fs.readdirSync(root).map(name=>({name}))
    const ext=files.some(f=>f.name==='en.md')?'.md':'.mdx'
    assert.deepEqual(files.map(f=>f.name).sort(),['en'+ext,'zh-CN'+ext])
    assert.doesNotMatch(read(resolve(root,'en'+ext)), /\p{Script=Han}/u)
    assert.match(read(resolve(root,'zh-CN'+ext)), /\p{Script=Han}/u)
    for (const language of ['zh','zh-CN','de','en']) {
      const {current} = mxEntries(files,language)
      assert.equal(current.file.name, (language.startsWith('zh') ? 'zh-CN':'en')+ext)
    }
    for (const {name} of files) {
      const path = resolve(root,name)
      if (ext === '.md') continue
      await compile(
        { path, value: read(path) },
        {
          remarkPlugins: [
            () => (tree) => {
              function checkNode(node) {
                if (node.type === 'link' && !/^[a-z]+:/i.test(node.url)) {
                  const file = node.url.split('#')[0]
                  if (file) assert(fs.existsSync(resolve(dirname(path), file)), path + ' ' + file)
                }
                if (node.type === 'mdxTextExpression' || node.type === 'mdxFlowExpression')
                  assert.fail(path + ' unexpected expression ' + node.value)
                node.children?.forEach(checkNode)
              }
              checkNode(tree)
            },
          ],
        },
      )
    }
  }
})

test('Readmes, handbook and skills point to current documents and headings', () => {
  const paths = [
    'README.md',
    'README-zh.md',
    'AGENTS.md',
    'plugins/layout/src/handbook.ts',
    ...fs.globSync('packages/cli/guides/**/*.md'), ...fs.globSync('plugins/*/skill/**/*.md'),
    ...fs.globSync('docs/*.mx/*.md*'), ...fs.globSync('plugins/*/docs/*.mx/*.md*'), ...fs.globSync('tools/maintenance/*.md'),
  ]
  for (const path of paths) {
    const source = fs.readFileSync(path, 'utf8')
    assert.doesNotMatch(
      source,
      /docs\/(?:features|runtime|privacy-acceptance|EXTENSIONS)(?:\.en)?\.md\b/,
      path,
    )
    for (const [, url] of source.replace(/`[^`\n]+`/g, '').matchAll(/\]\(([^\s)]+)\)/g)) {
      if (/^[a-z]+:/i.test(url)) continue
      const [name, fragment] = url.split('#')
      const target = name ? resolve(dirname(path), name) : path
      assert(fs.existsSync(target), path + ' ' + url)
      if (fragment) {
        const headings = [...fs.readFileSync(target, 'utf8').matchAll(/^#+ (.+)$/gm)].map(
          ([, label]) =>
            label
              .trim()
              .toLowerCase()
              .replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '')
              .replace(/ /g, '-'),
        )
        assert(headings.includes(decodeURIComponent(fragment)), path + ' ' + url)
      }
    }
  }
})

const readText = file => fs.readFileSync(file, 'utf8')
const manuals = ['README.md', 'README-zh.md', ...fs.globSync('docs/*.mx/*.md*'), ...fs.globSync('plugins/*/docs/*.mx/*.md*'), 'AGENTS.md']

test('Published examples use current CLI commands and folder launch semantics', t => {
  const home = fs.mkdtempSync(resolve(tmpdir(), 'studio-docs-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const help = execFileSync(process.execPath, [resolve('packages/cli/index.mjs'), '--help'], {
    cwd: home, env: { HOME: home, LANG: 'en_US.UTF-8' }, encoding: 'utf8',
  })
  const { scripts } = JSON.parse(readText('package.json'))
  for (const file of fs.globSync('docs/testing.mx/*.md'))
    for (const [, script] of readText(file).matchAll(/\bnpm run ([\w:-]+)/g))
      assert(Object.hasOwn(scripts, script), file + ' ' + script)
  const commands = new Set(Object.keys(registry).map(name => name + ' --help'))
  for (const [group, lines] of Object.entries(registry)) {
    assert(help.includes(group))
    for (const line of lines) commands.add(group + ' ' + line.split(' ')[0])
  }
  const { text } = connectDiscovery({}, home, { preview: true })
  for (const file of [...manuals, ...fs.globSync('packages/cli/guides/**/*.md'), 'packages/cli/kit.md', 'plugins/layout/src/handbook.ts']) {
    const source = readText(file)
    if (/^## (Command reference|\u547d\u4ee4\u5165\u53e3)$/m.test(source) && !file.includes('guide.mx') && !file.endsWith('kit.md'))
      assert(source.includes(commandIndex()), file + ' run node tools/command-docs.mjs')
    for (const [, command] of source.matchAll(/\bstudio ((?:docs|distribution|extension|file|app|plugin) [a-z-]+)/g))
      assert(commands.has(command), file + ' ' + command)
    assert.doesNotMatch(source, /\bcd [^\n]+\nstudio\s*\n|studio (?:plugin(?! search\b)|skill|toolkit|init|sync|rollback|rotate)\b|\.studio\/skills\/|extension-system-plan-zh\.md/, file)
    if (file.startsWith('README')) assert(source.includes(text), file + ' discovery block')
  }
})

test('Generated references match the command registry and canonical chapters', () => {
  execFileSync(process.execPath, ['tools/command-docs.mjs', '--check'])
  for (const lang of ['en','zh-CN']) assert(readText('docs/cli.mx/'+lang+'.mdx').includes(commandIndex()))
  const obsolete = readText('tests/integration/obsolete-documentation.txt').trim().split(/\r?\n/)
  for (const file of manuals) {
    const source = readText(file)
    for (const phrase of obsolete) assert(!source.includes(phrase), file + ' ' + phrase)
  }
})

test('Published architecture tables track the distribution and localized client guides', () => {
  const read = file => fs.readFileSync(file, 'utf8')
  const preset = JSON.parse(read('presets/default.json'))
  const desktop = JSON.parse(read('presets/desktop.json'))
  assert.deepEqual(JSON.parse(read('presets/minimal.json')), [])
  assert.deepEqual(desktop.plugins, preset)
  assert(desktop.clients.includes(desktop.defaultClient))
  for (const id of preset) assert.equal(JSON.parse(read((sourcePaths[id] ?? 'plugins/' + id) + '/package.json')).studio.id, id)
  for (const lang of ['en','zh-CN']) {
    const file = 'docs/architecture.mx/'+lang+'.md'
    const rows = [...read(file).matchAll(/^\| `([a-z0-9-]+)` \|/gm)]
    assert.deepEqual(rows.map(m=>m[1]).filter(name=>preset.includes(name)),preset,file)
  }
  for (const suffix of ['', '.de', '.ja', '.ko', '.zh']) {
    for (const guide of ['workbench','development']) {
      const file='packages/cli/guides/'+guide+suffix+'.md'
      const body=read(file)
      for(const command of ['stu client list','stu client use ID','stu client start','stu proxy list'])
        assert(body.includes(command),file+' missing '+command)
      assert.doesNotMatch(body,/studio\.manifest\b|\bstu(?:dio)? desktop\b|\.studio\/plugins\//)
    }
  }
})

test('Authoring guides use one manifest and contain no empty command examples', () => {
  const files = [...manuals, 'packages/cli/kit.md', 'plugins/layout/src/handbook.ts',
    ...fs.globSync('packages/cli/guides/**/*.md'), ...fs.globSync('examples/plugins/**/README*.md'),
    ...fs.globSync('plugins/*/skill/**/*.md')]
  for (const file of files) {
    const source = readText(file)
    assert.doesNotMatch(source, /^(?:```|~~~)(?:sh|bash|shell)\s*^(?:```|~~~)\s*$/m, file)
    assert.doesNotMatch(source, /package\.json`?\s*(?:,|and|\u548c)\s*`?package\.json\b|(?:two|both) manifests|\u4e24\u4efd\u6e05\u5355/i, file)
  }
})

test('All localized help catalogs cover the current handbook', () => {
  const keys = new Set()
  handbook(key => {
    keys.add(key)
    return key
  })
  assert(keys.size > 0)
  for (const locale of ['en', 'zh-CN', 'de', 'ja', 'ko']) {
    const catalog = JSON.parse(readText(`languages/${locale}/package.json`))
    const messages = catalog.studio.contributes.slots[0].messages
    for (const key of keys) {
      assert(messages[key]?.trim(), locale + ' lacks ' + key)
      assert.doesNotMatch(messages[key], /plugin\.json|folder\.list-converters/, locale + ' ' + key)
    }
  }
})

test('Plugin guides and localized development skills point to the running UI patterns', () => {
  const names = ['SettingsExample', 'ResultsExample', 'ActionsExample']
  const controls = ['PreferenceGroup', 'PreferenceRow', 'PreferenceSwitch', 'ViewState',
    'InlineMessage', 'EmptyState', 'ErrorState', 'LoadingState', 'ConfirmDialog']
  const example = readText('plugins/layout/src/components/settings-example.tsx').trim()
  const files = ['', '.zh', '.de', '.ja', '.ko'].map(s => 'packages/cli/guides/development' + s + '.md')
  for (const language of ['en', 'zh-CN']) {
    const file = 'docs/plugin-development.mx/' + language + '.mdx'
    assert(readText(file).includes(example), file + ' must match the gallery source')
    files.push(file)
  }
  for (const file of files) {
    const text = readText(file)
    for (const term of [...names, ...controls, 'primary', 'outline', 'ghost', 'studio.description'])
      assert(text.includes(term), file + ' missing ' + term)
  }
})
