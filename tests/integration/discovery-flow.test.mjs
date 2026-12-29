import test from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { promptGuide } from '../../packages/cli/guide-prompt.mjs'
import { filesystem } from '../../packages/services/files.mjs'
import { discoverResource } from '../../packages/services/resource-discovery.mjs'
import { fileUri } from '../../packages/contracts/uri.mjs'
import { guideCatalog } from '../../packages/cli/extension-query.mjs'

function fixture(t) {
  const home = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'discovery-')))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const root = join(home, 'game')
  fs.mkdirSync(root)
  return { home: join(home, '.studio'), root }
}

test('Terminal displays the proposal first and invokes only the chosen action', async () => {
  for (const [input, expected] of [
    ['?\ny\n', 'apply'],
    ['N\n', 'dismiss'],
    ['\n', 'dismiss'],
    ['', ''],
  ]) {
    const stream = new PassThrough()
    const output = new PassThrough()
    let action = ''
    const task = promptGuide(
      () => ({
        text: 'proposal',
        apply() {
          action += 'apply'
        },
        dismiss() {
          action += 'dismiss'
        },
      }),
      stream,
      output,
    )
    assert.match(output.read().toString(), /proposal/)
    stream.end(input)
    await task
    assert.equal(action, expected)
  }
})

test('Independent project declarations resolve paths and selections without reading ordinary file bodies', (t) => {
  const opts = fixture(t)
  const path = join(opts.root, 'A #1.demo')
  fs.mkdirSync(join(path, 'nested'), { recursive: true })
  const target = join(path, 'nested', 'player.md')
  fs.writeFileSync(target, 'hero')
  const row = (id) => ({
    id,
    active: true,
    meta: {
      id,
      skill: 'skill/SKILL.md',
      contributes: {
        slots: [
          { slot: 'project.types', id: 'scene', match: { dir: true, extensions: ['.demo'] } },
        ],
      },
    },
  })
  const plugin = row('game')
  const files = filesystem(opts)
  files.list = files.read = () => assert.fail('unexpected directory or file read')
  const resolve = (s, rows = [plugin]) => discoverResource(s, rows, files, opts)
  assert.equal(resolve('A #1.demo').id, 'game')
  const uri = fileUri(target) + '#L1C1-L1C3'
  assert.deepEqual(resolve(uri), {
    id: 'game',
    skill: 'game',
    projectType: 'game:scene',
    path: target,
    projectPath: path,
    uri,
  })
  assert.equal(resolve(uri, [{ ...plugin, active: false }]).skill, undefined)
  assert.equal(resolve(uri, [{ ...plugin, changed: true }]).skill, undefined)
  assert.throws(() => resolve(uri, [plugin, row('other')]), /NOT_FOUND/)
  assert.throws(() => resolve(uri.replace('nested', '%2e%2e')), /INVALID_URI/)
  fs.symlinkSync(target, join(path, 'alias'))
  assert.throws(() => resolve('A #1.demo/alias'))
  fs.unlinkSync(target)
  assert.throws(() => resolve(uri))
})

test('Summary cache rechecks changes, activation and linked files', (t) => {
  const { root } = fixture(t)
  fs.mkdirSync(join(root, 'skill'))
  const file = join(root, 'skill/SKILL.md')
  const row = {
    id: 'probe',
    type: 'plugin',
    active: true,
    path: root,
    meta: { skill: 'skill/SKILL.md' },
  }
  const query = () => guideCatalog([row], 'en').at(1)
  for (const value of ['Alpha', 'Beta']) {
    fs.writeFileSync(file, '---\ndescription: ' + value + '\n---\n' + 'body'.repeat(8000))
    assert.equal(query().description, value)
  }
  row.pending = true
  assert.equal(query(), undefined)
  row.pending = false
  fs.renameSync(file, file + '.bak')
  fs.symlinkSync(file + '.bak', file)
  assert.equal(query(), undefined)
})

test('Ordinary resolution shares ordered, preferred and fallback viewer selection', (t) => {
  const opts = fixture(t)
  fs.mkdirSync(opts.home)
  fs.writeFileSync(join(opts.root, 'hero.quest'), '{}')
  const slot = 'resource.views'
  const row = (id, view) => ({
    active: true,
    id,
    meta: { id, contributes: { slots: [{ slot, id, render: true, ...view }] } },
  })
  const generic = row('browser', { role: 'fallback', condition: { 'item.dir': false } })
  generic.meta.exposes = {
    slots: [{ id: slot, selectable: true, mapping: { keys: ['item.dir', 'item.ext'] } }],
  }
  const match = { dir: false, extensions: ['.quest'] }
  const editor = row('quest', { match })
  const alternative = row('alternate', { match, role: 'alternative', order: -10 })
  const resolve = () =>
    discoverResource('hero.quest', [generic, alternative, editor], filesystem(opts), opts)
  assert.equal(resolve().id, 'quest')
  fs.writeFileSync(
    join(opts.home, 'config.json'),
    JSON.stringify({
      slotAssociations: {
        [JSON.stringify([slot, false, '.quest'])]: { id: 'alternate', owner: 'alternate' },
      },
    }),
  )
  assert.equal(resolve().id, 'alternate')
  alternative.active = false
  assert.equal(resolve().id, 'quest')
  editor.active = false
  assert.equal(resolve().id, 'browser')
})
