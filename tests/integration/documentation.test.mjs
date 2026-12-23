import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { commands as registry, commandIndex } from '../../packages/cli/commands.mjs'
import { connectDiscovery } from '../../packages/services/skill-guide.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { dirname, resolve } from 'node:path'
import { compile } from '@mdx-js/mdx'
import { documentEntries } from '../../plugins/document/src/document-entry.ts'

test('Documentation projects have renderable entries and valid local links', async () => {
  const ids = new Set()
  const read = (file) => fs.readFileSync(file, 'utf8')
  const projects = fs.readdirSync('docs').filter((name) => !name.startsWith('.'))
  assert(projects.length)
  for (const project of projects) {
    if (project.endsWith('.md')) {
      const text = read(resolve('docs', project))
      assert.match(text, /^# /)
      for (const [, target] of text.replace(/```[\s\S]*?```/g, '').matchAll(/\]\(([^)]+)\)/g)) {
        if (target.startsWith('#')) assert(text.includes('id="' + target.slice(1) + '"'), target)
        else if (!/^[a-z]+:/i.test(target)) assert(fs.existsSync(resolve('docs', target.split('#')[0])), target)
      }
      continue
    }
    assert(project.endsWith('.ai'), project)
    const root = resolve('docs', project)
    const meta = JSON.parse(read(resolve(root, 'studio.json')))
    assert(meta.id && !ids.has(meta.id))
    ids.add(meta.id)
    const canvas = JSON.parse(read(resolve(root, 'canvas.json')))
    assert(canvas.nodes.some((n) => n.component === 'Program' && !n.props?.src))
    for (const node of canvas.nodes) {
      const src = node.props?.src
      if (src) assert(fs.existsSync(resolve(root, src)), project + ' missing ' + src)
    }
    const files = fs.readdirSync(root).map((name) => ({ name }))
    const { resolved, variants } = await documentEntries(
      files,
      meta.entry,
      { language: 'en' },
      () => assert.fail(),
    )
    assert.equal(resolved.base, 'index.mdx')
    assert.doesNotMatch(read(resolve(root, resolved.base)), /\p{Script=Han}/u)
    assert.match(read(resolve(root, 'index-zh.mdx')), /\p{Script=Han}/u)
    assert.equal(resolved.entry, 'index.mdx')
    for (const language of ['zh', 'zh-CN', 'de']) {
      const localized = await documentEntries(files, meta.entry, { language }, () => assert.fail())
      assert.equal(localized.resolved.entry, language === 'de' ? 'index.mdx' : 'index-zh.mdx')
    }
    for (const name of [resolved.base, ...variants.map((v) => v.entry)]) {
      const path = resolve(root, name)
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
    ...fs.globSync('docs/*.ai/*.mdx'),
  ]
  for (const path of paths) {
    const source = fs.readFileSync(path, 'utf8')
    assert.doesNotMatch(
      source,
      /docs\/(?:features|runtime|privacy-acceptance|EXTENSIONS)(?:\.en)?\.md\b/,
      path,
    )
    for (const [, url] of source.matchAll(/\]\(([^\s)]+)\)/g)) {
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
const manuals = ['README.md', 'README-zh.md', ...fs.globSync('docs/*.ai/*.mdx'), 'AGENTS.md']

test('Published examples use current CLI commands and folder launch semantics', t => {
  const home = fs.mkdtempSync(resolve(tmpdir(), 'studio-docs-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const help = execFileSync(process.execPath, [resolve('packages/cli/index.mjs'), '--help'], {
    cwd: home, env: { HOME: home, LANG: 'en_US.UTF-8' }, encoding: 'utf8',
  })
  const commands = new Set(Object.keys(registry).map(name => name + ' --help'))
  for (const [group, lines] of Object.entries(registry)) {
    assert(help.includes(group))
    for (const line of lines) commands.add(group + ' ' + line.split(' ')[0])
  }
  const { text } = connectDiscovery({}, home, { preview: true })
  for (const file of [...manuals, ...fs.globSync('packages/cli/guides/**/*.md'), 'packages/cli/kit.md', 'plugins/layout/src/handbook.ts']) {
    const source = readText(file)
    if (/^## (Command reference|\u547d\u4ee4\u5165\u53e3)$/m.test(source) && !file.includes('guide.ai') && !file.endsWith('kit.md'))
      assert(source.includes(commandIndex()), file + ' run node tools/command-docs.mjs')
    for (const [, command] of source.matchAll(/\bstudio ((?:docs|distribution|extension|file|app) [a-z-]+)/g))
      assert(commands.has(command), file + ' ' + command)
    assert.doesNotMatch(source, /\bcd [^\n]+\nstudio\s*\n|studio (?:plugin|skill|toolkit|init|sync|rollback|rotate)\b|\.studio\/skills\/|extension-system-plan-zh\.md/, file)
    if (file.startsWith('README')) assert(source.includes(text), file + ' discovery block')
  }
})

test('Default extension list, layout and guide visibility match the documented architecture', () => {
  const preset = JSON.parse(readText('presets/default.json'))
  for (const id of preset) assert.equal(JSON.parse(readText('plugins/' + id + '/plugin.json')).id, id)
  const settings = readText('plugins/layout/src/settings.tsx')
  assert.match(settings, /category: ['"]layout['"],\s*id: ['"]startPage['"]/)
  assert.match(settings, /<DeveloperInterfaces\b[\s\S]*?meta\.active && current\.meta\.hasGuide[\s\S]*?AI guide[\s\S]*?<\/DeveloperInterfaces>/)
  assert.match(readText('plugins/layout/src/help.tsx'), /Developer interfaces[\s\S]*?\{children\}/)
  const obsolete = readText('tests/integration/obsolete-documentation.txt').trim().split(/\r?\n/)
  const zh = JSON.parse(readText('languages/zh-CN/messages.json'))
  for (const file of manuals) {
    const source = readText(file)
    for (const phrase of obsolete) assert(!source.includes(phrase), file + ' ' + phrase)
    if (file.includes('privacy-acceptance')) continue
    const labels = file.includes('-zh.') || file === 'AGENTS.md' ? zh : {}
    const interfaces = labels['Developer interfaces'] ?? 'Developer interfaces'
    const guide = labels['AI guide'] ?? 'AI guide'
    assert(source.split('\n').some(line => line.includes(interfaces) && line.includes(guide, line.indexOf(interfaces))), file)
    if (file.includes('features.ai') || file === 'AGENTS.md') continue
    assert(source.includes('.studio/extensions.lock.json'), file)
    const intro = source.split('\n').find(line => line.includes('shell.root') && line.includes('`layout`'))
    assert(intro, file)
    const names = [...intro.split('Core')[0].matchAll(/`([a-z-]+)`/g)].map(m => m[1])
    assert.deepEqual(names, preset, file)
    assert(intro.includes('shell.root'), file)
  }
})
