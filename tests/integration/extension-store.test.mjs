import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { atomic, hash, json } from '../../packages/services/files.mjs'
import {
  digest,
  extensionStore,
  publishStored,
  withStoreRegistration,
  registerOpenedStore,
} from '../../packages/services/extension-store.mjs'

function fixture(t) {
  const original = process.env.HOME
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'store-test-'))
  process.env.HOME = root
  t.after(() => {
    process.env.HOME = original
    fs.rmSync(root, { recursive: true, force: true })
  })
  const global = join(root, '.studio')
  const index = join(global, 'store-index.json')
  const home = join(root, 'projects', 'one', '.studio')
  const lock = join(home, 'extensions.lock.json')
  const cli = (...args) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        ['packages/cli/index.mjs', 'extension', 'store', ...args, '--json'],
        { encoding: 'utf8', stdio: 'pipe' },
      ),
    )
  function install(version) {
    const src = join(root, 'source', version)
    atomic(join(src, 'package.json'), { studio:{id:'demo',type:'plugin'}, version })
    const hash = digest(src)
    const row = { type: 'plugin', source: 'npm', id: 'demo', version, hash, enabled: false }
    const state = { format: 1, entries: { 'plugin:demo': row } }
    fs.mkdirSync(home, { recursive: true })
    const path = withStoreRegistration({ home }, [{ reviewedHash: hash }], () => {
      const path = publishStored(src, hash)
      atomic(lock, state)
      return path
    })
    return { path, row, state }
  }
  return { cli, root, global, index, home, lock, install }
}

test('Store listing and preview never initialize storage and reject ambiguous destructive flags', (t) => {
  const { cli, global } = fixture(t)
  assert.equal(cli('list').totalBytes, 0)
  assert.equal(cli('prune', '--dry-run').removedBytes, 0)
  for (const flags of [
    ['prune', '--readonly'],
    ['prune', '--local'],
    ['prune', 'unexpected'],
    ['delete'],
  ])
    assert.throws(() => cli(...flags))
  assert(!fs.existsSync(global))
})

test('Store checks disabled, copied, and rollback owners, then prunes only verified unused bytes', (t) => {
  const { cli, root, index, home, install } = fixture(t)
  const first = install('1.0.0')
  const copy = join(root, 'copy', '.studio')
  atomic(join(copy, 'extensions.lock.json'), first.state)
  registerOpenedStore(copy, first.state)
  const listing = extensionStore('list')
  assert.equal(listing.entries[0].references.length, 2)
  assert.equal(listing.entries[0].references[0].enabled, false)
  const second = install('2.0.0')
  const group = join(home, 'backups', 'plugin-demo-123')
  atomic(join(group, 'snapshot.json'), {
    records: [{ k: 'plugin:demo', old: first.row, row: second.row }],
  })
  fs.rmSync(join(root, 'copy'), { recursive: true })
  assert.equal(extensionStore('prune').removedBytes, 0)
  assert(!json(index).data.environments.some((item) => item.home === copy))
  assert.equal(
    extensionStore('list').entries.find((item) => item.digest === first.row.hash).references[0]
      .snapshot,
    'plugin-demo-123',
  )
  fs.renameSync(group, group + '.restored')
  const before = fs.readFileSync(index)
  const plan = cli('prune', '--dry-run')
  assert.equal(plan.entries.length, 1)
  assert.equal(plan.reclaimableBytes, fs.statSync(join(first.path, 'package.json')).size)
  assert.deepEqual(fs.readFileSync(index), before)
  assert(fs.existsSync(first.path))
  assert.equal(cli('prune').removedBytes, plan.reclaimableBytes)
  assert(!fs.existsSync(first.path))
  assert(fs.existsSync(second.path))
  assert.equal(cli('list').entries.length, 1)
  assert.equal(extensionStore('prune').removedBytes, 0)
})

test('Store refuses uncertain references, links, interrupted updates, tampering and corrupt indexes', (t) => {
  const { install, home, index, lock, root } = fixture(t)
  const first = install('1.0.0')
  const second = install('2.0.0')
  const refuse = () => {
    assert.throws(() => extensionStore('prune'))
    assert(fs.existsSync(first.path))
  }
  atomic(lock, { format: 1, entries: { 'plugin:demo': { ...second.row, hash: '../escape' } } })
  refuse()
  atomic(lock, second.state)
  fs.mkdirSync(join(home, '.updating'))
  refuse()
  fs.rmdirSync(join(home, '.updating'))
  fs.renameSync(join(root, 'projects'), join(root, 'offline'))
  refuse()
  fs.renameSync(join(root, 'offline'), join(root, 'projects'))
  fs.renameSync(second.path, join(root, 'away'))
  fs.symlinkSync(join(root, 'away'), second.path)
  refuse()
  fs.unlinkSync(second.path)
  fs.renameSync(join(root, 'away'), second.path)
  fs.writeFileSync(join(second.path, 'extra'), 'changed')
  refuse()
  fs.unlinkSync(join(second.path, 'extra'))
  const record = json(index)
  record.data.environments = []
  atomic(index, record)
  refuse()
  fs.unlinkSync(index)
  assert.equal(extensionStore('prune').removedBytes, 0)
  assert(extensionStore('list').entries.every((row) => row.status === 'untracked'))
})

test('Opening a registered home needs no pruning metadata and preserves the index', (t) => {
  const { install, home, index, root } = fixture(t)
  const { state, path } = install('1.0.0')
  const { data } = json(index)
  delete data.environments[0].device
  delete data.environments[0].digests
  atomic(index, { data, checksum: hash(JSON.stringify(data)) })
  const before = fs.readFileSync(index)
  registerOpenedStore(home, state)
  assert.throws(() => registerOpenedStore(join(root, 'copy'), state), /Invalid extension store/)
  assert.throws(() => extensionStore('prune'), /Invalid extension store/)
  assert.deepEqual(fs.readFileSync(index), before)
  assert(fs.existsSync(path))
  data.environments[0].parent = 'changed'
  atomic(index, { data, checksum: json(index).checksum })
  assert.throws(() => registerOpenedStore(home, state), /Invalid extension store/)
})
