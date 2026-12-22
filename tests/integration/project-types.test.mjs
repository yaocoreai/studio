import test from 'node:test'
import assert from 'node:assert/strict'
import { identifyProject } from '../../packages/services/project-types.mjs'
import { validateContributions } from '../../packages/contracts/contributions.mjs'
const item = { dir: true, ext: '.demo', path: 'Example.demo' }
const row = {
  slot: 'project.types',
  id: 'doc',
  match: { extensions: ['.demo'], dir: true },
  identify: { anyFiles: ['index.txt', 'index.md'], allDirectories: ['assets'] },
}
const plugin = { id: 'a', active: true, contributions: [row] }
const other = { ...plugin, id: 'b' }
const files = {
  list: () => [
    { name: 'index.md', dir: false },
    { name: 'assets', dir: true },
  ],
}
test('Project selection is structural, scoped to owner and independent of plugin order', () => {
  const pick = (plugins, saved) => identifyProject(plugins, files, item, saved)
  assert.equal(identifyProject([plugin], files, { ...item, dir: false }).projectType, undefined)
  assert.equal(identifyProject([plugin], { list: () => [] }, item).projectState, 'directory')
  assert.equal(pick([plugin]).projectType, 'a:doc')
  assert.deepEqual(pick([other, plugin]).projectCandidates, ['a:doc', 'b:doc'])
  assert.equal(pick([plugin, other]).projectState, 'conflict')
  assert.equal(pick([plugin, other], 'b:doc').projectType, 'b:doc')
  assert.equal(pick([plugin, { ...other, active: false }], 'b:doc').projectState, 'unavailable')
  assert.equal(pick([plugin], 'b:doc').projectState, 'unavailable')
  assert.equal(pick([plugin, other], 'b:doc').projectReason, 'preference')
})
test('Manifest validation, missing entry and access failures fail closed', () => {
  const p = {
    ...plugin,
    permissions: ['read'],
    portable: {
      extension: '.demo',
      entry: 'index.md',
      metadata: { file: 'meta.json', entryField: 'entry', required: { version: 1 } },
    },
  }
  const pick = (version, entry, rows = files.list()) =>
    identifyProject(
      [p, other],
      {
        list: () => [...rows, { name: 'meta.json', dir: false }],
        read: () => ({ text: JSON.stringify({ version, entry }) }),
      },
      item,
    )
  assert.equal(pick(1, 'index.md').projectReason, 'manifest')
  assert.equal(pick(2, 'index.md').projectState, 'unsupported')
  assert.equal(pick(1, '../index.md').projectState, 'unsupported')
  assert.equal(pick(1, 'index.md', []).projectState, 'incomplete')
  for (const flag of ['guarded', 'blocked'])
    assert.equal(
      pick(1, 'index.md', [{ name: 'index.md', dir: false, [flag]: true }]).projectState,
      'denied',
    )
  assert.equal(
    identifyProject(
      [plugin],
      {
        list() {
          throw Error()
        },
      },
      item,
    ).projectState,
    'denied',
  )
})
test('Declarative checks reject traversal and invalid viewer capabilities', () => {
  const validate = (r) => validateContributions({ id: 'demo', contributes: { slots: [r] } })
  validate(row)
  for (const name of ['..', 'foo/bar', '../secret', ''])
    assert.throws(() => validate({ ...row, identify: { allFiles: [name] } }))
  assert.throws(() =>
    validate({ slot: 'resource.views', id: 'test', viewerCapabilities: { edit: 'yes' } }),
  )
})

test('A shared manifest is checked once against every supported version, independent of order', () => {
  const provider = (id, version) => ({
    ...plugin,
    id,
    permissions: ['read'],
    portable: {
      extension: '.demo',
      entry: 'index.md',
      metadata: { file: 'meta.json', entryField: 'entry', required: { version } },
    },
  })
  const a = provider('a', 1),
    b = provider('b', 2)
  for (const plugins of [
    [a, b],
    [b, a],
  ]) {
    let reads = 0
    const source = {
      list: () => [...files.list(), { name: 'meta.json', dir: false }],
      read: () => {
        reads++
        return { text: JSON.stringify({ version: 2, entry: './index.md' }) }
      },
    }
    assert.equal(identifyProject(plugins, source, item).projectType, 'b:doc')
    assert.equal(reads, 1)
    assert.equal(identifyProject([a], source, item).projectState, 'unsupported')
    assert.equal(identifyProject([b, provider('c', 2)], source, item).projectState, 'conflict')
    assert.equal(identifyProject([b, provider('c', 2)], source, item, 'c:doc').projectType, 'c:doc')
    const off = identifyProject([b, { ...provider('c', 2), active: false }], source, item, 'c:doc')
    assert.equal(off.projectState, 'unavailable')
    assert.equal(off.projectPreference, 'c:doc')
    assert.equal(identifyProject([b], source, item).projectType, 'b:doc')
  }
})
test('Project declarations cannot target physical files', () => {
  for (const slot of ['project.types', 'resource.views']) {
    const invalid = {
      slot,
      id: 'doc',
      match: { dir: false, extensions: ['.demo'] },
      projectType: 'a:doc',
    }
    assert.throws(() => validateContributions({ id: 'a', contributes: { slots: [invalid] } }))
  }
})

test('Only the resolved project determines whether its contents are browsable', () => {
  const folder = { ...other, contributions: [{ ...row, presentation: 'folder' }] }
  const pick = (saved) => identifyProject([plugin, folder], files, item, saved)
  assert.equal(pick().presentation, undefined)
  assert.equal(pick('b:doc').presentation, 'folder')
  assert.equal(pick('a:doc').presentation, 'package')
  assert.equal(identifyProject([], files, item).presentation, undefined)
  const validate = (r) => validateContributions({ id: 'sample', contributes: { slots: [r] } })
  assert.throws(() => validate({ ...row, presentation: 'other' }))
  assert.throws(() => validate({ slot: 'resource.views', id: 'view', presentation: 'folder' }))
  assert.doesNotThrow(() => validate(folder.contributions[0]))
})
