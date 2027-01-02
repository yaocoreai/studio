import test from 'node:test'
import assert from 'node:assert/strict'
import { packageMeta } from '../../packages/contracts/package.mjs'
import { matchesResourceViewer } from '../../packages/contracts/mappings.mjs'
import { searchResources } from '../../packages/services/resource-search.mjs'
import { filesystem } from '../../packages/services/files.mjs'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

test('Capability declarations reuse existing contracts and slots', () => {
  const meta = packageMeta({
    studio: {
      capabilities: {
        methods: [{ id: 'read' }, { id: 'open', runtime: 'view' }],
        states: [{ id: 'status' }],
        events: [{ id: 'ready' }],
        contributions: [{ slot: 'layout.actions' }],
      },
    },
  })
  assert.deepEqual(
    meta.provides.map((r) => r.kind),
    ['service', 'action', 'context', 'event'],
  )
  assert.equal(meta.contributes.slots[0].slot, 'layout.actions')
  assert.throws(() => packageMeta({ studio: { capabilities: { unknown: [] } } }))
})

test('Intent routing rejects unsupported viewers and read-only editing', () => {
  const accepts = (intent, readOnly = false) =>
    matchesResourceViewer(
      { intents: ['preview', 'edit'] },
      { item: { intent, readOnly, dir: false } },
      [],
    )
  assert.ok(accepts('preview') && accepts('edit'))
  assert.ok(!accepts('compare') && !accepts('browse') && !accepts('edit', true))
})

test('Policy, scope, cancellation and ordinary lookalike directories', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'search-policy-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const files = filesystem({ root })
  for (const name of ['deny', 'self', 'delegate', 'ordinary.github']) {
    mkdirSync(join(root, name))
    for (const file of ['a.md', 'b.md']) writeFileSync(join(root, name, file), 'Line\nneedle')
  }
  const search = (options = {}, signal) =>
    searchResources(
      {
        files,
        root,
        signal,
        mounted: { localItem: (i) => i },
        identify: (i) =>
          ['deny', 'self', 'delegate'].includes(i.name) ? { ...i, searchMode: i.name } : i,
        projectSearch: () => ['a.md'],
      },
      'needle',
      { content: true, ...options },
    )
  const hits = await search()
  assert.deepEqual(hits.map((i) => i.path).sort(), [
    'delegate/a.md',
    'ordinary.github/a.md',
    'ordinary.github/b.md',
  ])
  assert.ok(hits.every((i) => i.location.line === 2))
  assert.deepEqual(
    (await search({ scope: 'studio://file' + root + '/ordinary.github' })).map((i) => i.path).sort(),
    ['ordinary.github/a.md', 'ordinary.github/b.md'],
  )
  await assert.rejects(search({ scope: '../outside' }), /OUTSIDE_ROOT/)
  for (const scope of ['deny', 'self']) await assert.rejects(search({ scope }), /SEARCH_DENIED/)
  await assert.rejects(search({}, AbortSignal.abort()), { name: 'AbortError' })
})

test('Third-party project limits indexed extensions without a native server', async (t) => {
  const { identifyProject } = await import('../../packages/services/project-types.mjs')
  const root = mkdtempSync(join(tmpdir(), 'search-extension-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'unit.custom'))
  for (const name of ['allowed.MD', 'hidden.txt'])
    writeFileSync(join(root, 'unit.custom', name), 'needle')
  const files = filesystem({ root })
  const plugin = {
    active: true,
    id: 'third',
    contributions: [
      {
        slot: 'project.types',
        id: 'unit',
        match: { dir: true, extensions: ['.custom'] },
        search: { files: ['.md'] },
      },
    ],
  }
  const run = () =>
    searchResources(
      {
        root,
        files,
        mounted: { localItem: (i) => i },
        identify: (i) => identifyProject([plugin], files, i),
      },
      'needle',
      { content: true },
    )
  assert.deepEqual(
    (await run()).map((r) => r.name),
    ['allowed.MD'],
  )
  plugin.active = false
  assert.equal((await run()).length, 2)
})

test('Resource action contracts work with the default provider absent', async () => {
  const { resolveAll } = await import('../../packages/contracts/registry.mjs')
  const { readFileSync } = await import('node:fs')
  const catalog = JSON.parse(readFileSync('dist/catalog.json'))
  const publisher = catalog['resource-contract']
  const original = { ...catalog.explorer, active: false }
  const replacement = {
    id: 'third',
    active: true,
    provides: publisher.contracts.map((d) => ({ ...d, implements: d.id, id: d.id.split('.')[1] })),
  }
  for (const d of publisher.contracts) {
    const dep = { contract: d.id, version: d.version }
    assert.equal(resolveAll([publisher, original, replacement], dep).rows[0].owner.id, 'third')
    assert.equal(
      resolveAll([publisher, { ...original, active: true }], dep).rows[0].owner.id,
      'explorer',
    )
  }
})
