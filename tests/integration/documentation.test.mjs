import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { dirname, resolve } from 'node:path'
import { compile } from '@mdx-js/mdx'
import { documentEntries } from '../../plugins/interactive-document/src/document-entry.ts'

test('Documentation projects have renderable entries and valid local links', async () => {
  const ids = new Set()
  const read = (file) => fs.readFileSync(file, 'utf8')
  const projects = fs.readdirSync('docs').filter((name) => !name.startsWith('.'))
  assert(projects.length)
  for (const project of projects) {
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
    ...fs.globSync('skills/official/**/*.md'),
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
