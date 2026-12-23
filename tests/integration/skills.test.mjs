import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { valid } from '../../packages/contracts/index.mjs'

test('Bundled extension and CLI guides have valid examples', () => {
  const read = (file) => readFileSync(file, 'utf8')
  assert.throws(()=>valid({id:'demo',type:'skill',version:'1.0.0',apiVersion:1},'skill'))
  const template = 'packages/cli/guides/templates/command/'
  const pkg = JSON.parse(read(template + 'package.json'))
  const plugin = valid(JSON.parse(read(template + pkg.studio.manifest)), 'plugin')
  assert.equal(pkg.version, plugin.version)
  assert(read(template + plugin.host).includes('function execute'))
  const examples = (file) =>
    Array.from(read(file).matchAll(/```json\n([\s\S]*?)\n```/g), (m) => JSON.parse(m[1]))
  const [guide] = examples('packages/cli/guides/skill.md')
  assert.equal(valid(guide, 'plugin').skill, 'skill/SKILL.md')
  const [canvas, board] = examples('plugins/document/skill/references/views.md')
  assert.equal(canvas.nodes[0].component, 'Program')
  assert(board.columns.some((c) => c.id === board.cards[0].column))
})
