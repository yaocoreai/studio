import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { valid } from '../../packages/contracts/index.mjs'

test('Official skills match metadata and examples parse', () => {
  const read = (file) => readFileSync('skills/official/' + file, 'utf8')
  for (const id of [
    'studio-document',
    'studio-workbench',
    'studio-plugin-dev',
    'studio-skill-dev',
  ]) {
    const meta = valid(JSON.parse(read(id + '/skill.json')), 'skill')
    assert.equal(meta.id, id)
    assert(
      read(id + '/SKILL.md').startsWith(
        `---\nname: ${id}\ndescription: ${meta.description}\n---\n`,
      ),
    )
  }
  const template = 'studio-plugin-dev/templates/command/'
  const pkg = JSON.parse(read(template + 'package.json'))
  const plugin = valid(JSON.parse(read(template + pkg.studio.manifest)), 'plugin')
  assert.equal(pkg.version, plugin.version)
  assert(read(template + plugin.host).includes('function execute'))
  const examples = (file) =>
    Array.from(read(file).matchAll(/```json\n([\s\S]*?)\n```/g), (m) => JSON.parse(m[1]))
  const [skillPackage, skill] = examples('studio-skill-dev/SKILL.md')
  assert.equal(valid(skill, 'skill').version, skillPackage.version)
  const [canvas, board] = examples('studio-document/references/views.md')
  assert.equal(canvas.nodes[0].component, 'Program')
  assert(board.columns.some((c) => c.id === board.cards[0].column))
})
