import sourcePaths from '../../presets/sources.json' with { type: 'json' }
import {packageMeta} from '../../packages/contracts/package.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { valid } from '../../packages/contracts/index.mjs'

test('Bundled extension and CLI guides have valid examples', () => {
  const read = (file) => readFileSync(file, 'utf8')
  assert.throws(()=>valid({id:'demo',type:'skill',version:'1.0.0',apiVersion:1},'skill'))
  const template = 'packages/cli/guides/templates/command/'
  const pkg = JSON.parse(read(template + 'package.json'))
  const plugin = valid(packageMeta(pkg), 'plugin')
  assert.equal(pkg.version, plugin.version)
  assert(read(template + plugin.host).includes('function execute'))
  const examples = (file) =>
    Array.from(read(file).matchAll(/```json\n([\s\S]*?)\n```/g), (m) => JSON.parse(m[1]))
  for (const locale of ['', '.zh', '.de', '.ja', '.ko']) {
    const [pkg] = examples('packages/cli/guides/skill' + locale + '.md')
    assert(pkg.name && pkg.version)
    assert.equal(pkg.studio.manifest, undefined)
    const guide = valid(packageMeta(pkg), 'plugin')
    assert.equal(guide.skill, 'skill/SKILL.md')
    assert.equal(guide.version, pkg.version)
  }
  const [canvas, board] = examples('plugins/canvas/skill/references/views.md')
  assert.equal(canvas.nodes[0].component, 'File')
  assert.equal(canvas.nodes[0].props.src, './Proposal.mx')
  assert(board.columns.some((c) => c.id === board.cards[0].column))
})

test('Every default plugin resolves a distinct guide for each supported language', async () => {
  const { readGuide } = await import('../../packages/cli/extension-query.mjs')
  const { resolve } = await import('node:path')
  for (const id of JSON.parse(readFileSync('presets/default.json', 'utf8'))) {
    const path = resolve(sourcePaths[id] ?? 'plugins/' + id)
    const meta = valid(packageMeta(JSON.parse(readFileSync(path + '/package.json', 'utf8'))), 'plugin')
    if (!meta.skill && meta.contributes?.slots?.every(r => ['ui.languages','ui.themes'].includes(r.slot))) {
      assert(!meta.entry && !meta.server && !meta.host)
      continue
    }
    const row = { active: true, path, meta }
    const guides = new Set()
    for (const language of ['en', 'zh-CN', 'de', 'ja', 'ko']) {
      const guide = readGuide(row, '', language)
      assert.ok(guide.startsWith('---\nname: ' + id + '\ndescription: '), id)
      assert.match(guide, /^description: [^<>\x60\p{C}]{1,200}$/mu, id)
      assert.ok(!guides.has(guide), id + ' missing ' + language)
      guides.add(guide)
    }
    assert.throws(() => readGuide({ ...row, active: false }), /unavailable/)
  }
})
