import { mockTransfer } from '../../../../tests/fixtures/git-transfer.mjs'
import { readFilters } from '../../../../plugins/privacy/server/read-filters.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { execute } from '../../../../plugins/git/host.mjs'
import { filesystem } from '../../../../packages/services/files.mjs'
import { identifyProject } from '../../../../packages/services/project-types.mjs'
import gitPackage from '../../../../plugins/git/package.json' with { type: 'json' }
const manifest = {...gitPackage.studio,version:gitPackage.version}

function fixture(t) {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'git-project-'))
  const home = process.env.HOME
  process.env.HOME = temp
  t.after(() => {
    if (home) process.env.HOME = home
    else delete process.env.HOME
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const root = join(temp, 'sample')
  fs.mkdirSync(root)
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'Example')
  git('config', 'user.email', 'tester@example.invalid')
  const files = filesystem({ root, home: join(temp, '.studio') })
  const ctx = {
    root,
    resources: {
      savedBytes: files.savedBytes,
      verifySaved: files.verifySaved,
      checkWrites: files.checkWrites,
      previewFile: (path) => files.previewFile(path),
      previewText: files.previewText,
      list: (path) => files.list(path).filter((r) => !r.blocked && !r.guarded),
      read: (path) => {
        const r = files.read(path)
        assert(r.editableText)
        return r
      },
    },
  }
  const call = async (command, payload) =>
    JSON.parse(await execute({ command, payload: { project: '.git', ...payload } }, ctx))
  const inspect = (page = 'changes', detail = '') => call('inspect', { page, detail })
  const change = (action, file, version, message = 'test') =>
    call('change', { action, file, version, message })
  return { root, files, git, inspect, change, ctx, call }
}
test('Git matches a real dot directory without taking over other extensionless projects', (t) => {
  const { files } = fixture(t)
  const item = files.list('').find((r) => r.name === '.git')
  const plugin = {
    ...manifest,
    active: true,
    contributions: manifest.contributes.slots,
  }
  assert.equal(identifyProject([plugin], files, item).projectType, 'git:repository')
  assert.equal(identifyProject([{ ...plugin, active: false }], files, item).projectType, undefined)
  assert.equal(
    identifyProject([plugin], files, { ...item, name: 'ordinary' }).projectType,
    undefined,
  )
  assert.equal(identifyProject([plugin], files, { ...item, blocked: true }).projectState, 'denied')
})
test('Git preserves literal names and worktree edits, detects a stale index and compares removed lines', async (t) => {
  const { root, git, inspect, change } = fixture(t)
  const file = ':(glob) note #1.txt'
  fs.writeFileSync(join(root, file), 'removed content\n')
  const first = await inspect()
  assert.equal(first.files[0].file, file)
  assert.deepEqual(await change('stage', file, first.version), { ok: true })
  assert.equal((await change('commit', '', first.version)).error, 'stale')
  assert.deepEqual(await change('commit', '', (await inspect()).version), {
    ok: true,
  })
  fs.writeFileSync(join(root, file), 'replacement\n')
  const result = await inspect('changes', file)
  assert.deepEqual(result.preview, [
    [1, 0, 'removed content\n'],
    [0, 1, 'replacement\n'],
  ])
  assert(result.revision)
  assert.deepEqual(await change('stage', file, result.version), { ok: true })
  assert.deepEqual(await change('unstage', file, (await inspect()).version), {
    ok: true,
  })
  assert.equal(fs.readFileSync(join(root, file), 'utf8'), 'replacement\n')
  assert.equal(git('diff', '--cached', '--name-only'), '')
  assert.deepEqual((await inspect('history', git('rev-parse', 'HEAD'))).summary, [[file, '1', '0']])
  fs.unlinkSync(join(root, file))
  assert.deepEqual(await change('stage', file, (await inspect()).version), {
    ok: true,
  })
  assert.equal(git('diff', '--cached', '--name-only'), file)
})
test('Git denies protected, filtered, locked, unsupported and malformed requests', async (t) => {
  const { root, git, inspect, change, ctx, call } = fixture(t)
  fs.writeFileSync(join(root, '.env'), 'fictional')
  const { version } = await inspect()
  assert.equal((await change('stage', '.env', version)).error, 'denied')
  assert.equal((await call('inspect', { project: '../.git' })).error, 'denied')
  assert.equal((await change('stage', '../test', version)).error, 'denied')
  assert.equal((await change('push', '.env', version)).error, 'denied')
  fs.writeFileSync(join(root, '.git/index.lock'), '')
  assert.equal((await change('stage', '.env', version)).error, 'busy')
  fs.unlinkSync(join(root, '.git/index.lock'))
  ctx.resources.read = () => {
    throw Error('READ_ONLY')
  }
  assert.equal((await change('stage', '.env', version)).error, 'denied')
  assert.equal(git('ls-files'), '')
  git('config', 'filter.test.clean', 'false')
  assert.equal((await inspect()).error, 'unsafe')
})
test('Git creates a local branch without checkout and lists tags, stashes and conflicts', async (t) => {
  const { root, git, inspect, change } = fixture(t)
  const path = join(root, 'sample.txt')
  fs.writeFileSync(path, 'one\n')
  git('add', 'sample.txt')
  git('commit', '-qm', 'base')
  const { version } = await inspect()
  assert.deepEqual(await change('branch', 'feature/demo', version), {
    ok: true,
  })
  assert.equal(git('branch', '--show-current'), 'main')
  assert.equal((await change('branch', 'feature/demo', version)).error, 'stale')
  assert.equal((await change('branch', '--force', (await inspect()).version)).error, 'denied')
  git('tag', 'v1')
  assert((await inspect('refs')).refs.some(([, ref]) => ref === 'refs/tags/v1'))
  fs.writeFileSync(path, 'two\n')
  git('stash', 'push', '-q')
  assert.equal((await inspect('stash')).stash.length, 1)
  git('switch', '-q', 'feature/demo')
  fs.writeFileSync(path, 'three\n')
  git('commit', '-qam', 'feature')
  git('switch', '-q', 'main')
  fs.writeFileSync(path, 'four\n')
  git('commit', '-qam', 'main')
  assert.throws(() => git('merge', 'feature/demo'))
  const state = await inspect()
  assert.equal(state.files[0].conflict, true)
  assert.equal((await change('stage', 'sample.txt', state.version)).error, 'busy')
})

test('History follows both merge parents and compares filtered snapshots with the first parent', async (t) => {
  const { root, git, call, ctx } = fixture(t)
  const write = (path, text) => fs.writeFileSync(join(root, path), text)
  write('a.txt', 'original\n')
  git('add', '.')
  git('commit', '-qm', 'start')
  git('switch', '-qc', 'topic')
  write('a.txt', 'private-value\n')
  git('commit', '-qam', 'topic')
  git('switch', '-q', 'main')
  write('b.txt', 'second\n')
  git('add', '.')
  git('commit', '-qm', 'main')
  git('merge', '-q', 'topic', '-m', 'Merge topic\n\nprivate-value')
  const detail = git('rev-parse', 'HEAD')
  const filter = filesystem({
    root,
    home: join(root, '.studio'),
    filters: [
      {
        slot: 'file.afterRead',
        match: () => true,
        apply: (_, v) => ({ ...v, text: v.text.replaceAll('private-value', '[masked]') }),
      },
    ],
  })
  ctx.resources.previewText = filter.previewText
  const history = () => call('inspect', { page: 'history', detail, file: 'a.txt' })
  const result = await history()
  assert.equal(result.history[0][2], git('show', '-s', '--format=%P'))
  assert.deepEqual(result.history[0].slice(3), ['Example', 'Merge topic', 'main'])
  assert.equal(result.message, 'Merge topic\n\n[masked]')
  assert.deepEqual(result.summary, [['a.txt', '1', '1']])
  assert.deepEqual(result.preview, [
    [1, 0, 'original\n'],
    [0, 1, '[masked]\n'],
  ])
  assert.doesNotMatch(JSON.stringify(result), /private-value|tester@example/)
  write('a.txt', 'staged\n')
  git('add', 'a.txt')
  write('a.txt', 'working\n')
  const changes = (side) => call('inspect', { page: 'changes', detail: 'a.txt', side })
  assert.deepEqual((await changes('staged')).preview, [
    [1, 0, '[masked]\n'],
    [0, 1, 'staged\n'],
  ])
  assert.deepEqual((await changes('working')).preview, [
    [1, 0, 'staged\n'],
    [0, 1, 'working\n'],
  ])
  ctx.resources.previewText = (path, text) => {
    if (path.endsWith('a.txt')) throw Error('denied')
    return text
  }
  assert.equal((await history()).preview, null)
  assert.throws(() => filter.previewText('a.txt', 'binary\0text'))
})

test('Snapshot previews apply local privacy rules before returning text and reject guarded data', (t) => {
  const { root } = fixture(t)
  const files = filesystem({
    root,
    home: join(root, '.studio'),
    filters: readFilters(() => ({ words: 'fictional' })),
  })
  assert.equal(files.previewText('message.txt', 'Update docs'), 'Update docs')
  assert.doesNotMatch(files.previewText('message.txt', 'Remove fictional data'), /fictional/)
  assert.doesNotMatch(files.previewText('removed.txt', 'password=sample-secret'), /sample-secret/)
  assert.equal(files.previewText('removed.txt', 'x'.repeat(2 ** 21 + 1)).length, 2 ** 21 + 1)
  const guarded = filesystem({
    root,
    home: join(root, '.studio'),
    filters: [
      {
        slot: 'file.guard',
        match: () => true,
        apply: (_, v, { stat, prefix }) => stat?.isFile() && prefix(4).toString() === 'LOCK',
      },
    ],
  })
  assert.throws(() => guarded.previewText('removed.txt', 'LOCK contents'))
})

test('Bundled workers must match the build catalog before use', async (t) => {
  const { root } = fixture(t)
  const base = join(root, 'distribution')
  for (const item of [
    'packages',
    'languages/en',
    'presets',
    'dist/plugins/git',
    'dist/catalog.json',
    'package.json',
  ]) {
    fs.cpSync(item, join(base, item), { recursive: true })
  }
  fs.symlinkSync(join(process.cwd(), 'node_modules'), join(base, 'node_modules'), 'dir')
  const { environment } = await import(join(base, 'packages/services/environment.mjs'))
  const env = environment({ home: join(root, '.studio') })
  const inspect = () => env.inspect((row) => row.id === 'git')[0]
  assert.equal(inspect().active, true)
  const host = join(base, 'dist/plugins/git', inspect().meta.server.entry)
  const extra = join(base, 'dist/plugins/git', 'unexpected.mjs')
  fs.writeFileSync(extra, 'export default 1')
  assert.equal(inspect().active, false)
  fs.unlinkSync(extra)
  assert.equal(inspect().active, true)
  fs.appendFileSync(host, '\n// Altered after build\n')
  assert.equal(inspect().active, false)
  assert.equal(inspect().changed, true)
})

test('Publish, fetch, pull, switch and merge with a disposable remote', async (t) => {
  const { root, git, inspect, change, ctx } = fixture(t)
  const action = async (name, ref = '') => change(name, ref, (await inspect()).version)
  const commit = (file, value) => {
    fs.writeFileSync(join(root, file), value)
    git('add', file)
    git('commit', '-qm', value)
  }
  commit('a.txt', 'base')
  assert.equal((await action('push')).error, 'noRemote')
  const remote = join(root, '..', 'origin.git')
  git('init', '--bare', '-q', '-b', 'main', remote)
  git('remote', 'add', 'origin', remote)
  assert.deepEqual(await action('push'), { ok: true })
  assert.equal(git('rev-parse', '--abbrev-ref', '@{u}'), 'origin/main')
  const peer = join(root, '..', 'peer')
  git('clone', '-q', remote, peer)
  const other = (...args) => git('-C', peer, ...args)
  other('config', 'user.name', 'Peer')
  other('config', 'user.email', 'peer@example.invalid')
  function send(file, value) {
    fs.writeFileSync(join(peer, file), value)
    other('add', file)
    other('commit', '-qm', value)
    other('push', '-qu', 'origin', 'HEAD')
  }
  send('b.txt', 'incoming')
  assert.deepEqual(await action('fetch'), { ok: true })
  const incoming = (await inspect('history')).decorations[git('rev-parse', 'origin/main')]
  assert.equal(incoming.direction, 'incoming')
  assert(incoming.refs.includes('refs/remotes/origin/main'))
  assert(!fs.existsSync(join(root, 'b.txt')))
  assert.deepEqual(await action('pull'), { ok: true })
  assert.equal(fs.readFileSync(join(root, 'b.txt'), 'utf8'), 'incoming')
  other('switch', '-qc', 'topic')
  send('topic.txt', 'topic')
  git('fetch', '-q', 'origin')
  const check = ctx.resources.checkWrites
  ctx.resources.checkWrites = () => {
    throw Error('protected')
  }
  assert.equal((await action('switch', 'refs/remotes/origin/topic')).error, 'denied')
  ctx.resources.checkWrites = check
  assert.deepEqual(await action('switch', 'refs/remotes/origin/topic'), { ok: true })
  assert.equal(git('branch', '--show-current'), 'topic')
  fs.writeFileSync(join(root, 'topic.txt'), 'local')
  assert.equal((await action('switch', 'refs/heads/main')).error, 'dirty')
  commit('topic.txt', 'more')
  assert.deepEqual(await action('switch', 'refs/heads/main'), { ok: true })
  commit('c.txt', 'local')
  const outgoing = (await inspect('history')).decorations[git('rev-parse', 'HEAD')]
  assert.equal(outgoing.direction, 'outgoing')
  assert(outgoing.refs.includes('refs/heads/main'))
  assert.deepEqual(await action('merge', 'refs/heads/topic'), { ok: true })
  assert.equal(git('show', '-s', '--format=%P').split(' ').length, 2)
  other('switch', '-q', 'main')
  send('c.txt', 'conflicting')
  assert.equal((await action('push')).error, 'pushFailed')
  assert.equal((await action('pull')).error, 'diverged')
  assert.equal((await action('merge', 'refs/remotes/origin/main')).error, 'mergeConflict')
  assert.equal(git('status', '--porcelain'), '')
  assert.equal(fs.readFileSync(join(root, 'c.txt'), 'utf8'), 'local')
  assert.equal((await action('merge', '--abort')).error, 'denied')
})

test('Batch write preflight respects read-only, deletion and guarded path rules without writing', (t) => {
  const { root } = fixture(t)
  const opts = {
    root,
    home: join(root, '.studio'),
    fileRules: () => ({ files: 'locked.txt', deletionFiles: 'keep.txt' }),
  }
  const files = filesystem(opts)
  const entry = (file, remove = false) => ({ path: join(root, file), remove })
  const ok = entry('new.txt')
  assert.equal(files.checkWrites([ok, entry('keep.txt')]), true)
  assert.throws(() => files.checkWrites([ok, entry('locked.txt')]))
  assert.throws(() => files.checkWrites([entry('keep.txt', true)]))
  assert.throws(() => files.checkWrites([entry('.env')]))
  assert.throws(() => filesystem({ ...opts, readonly: true }).checkWrites([ok]))
  assert(!fs.existsSync(ok.path))
})

test('Staging .gitignore distinguishes read-only Git metadata from deletion protection', async (t) => {
  const { root, git, ctx, inspect, change } = fixture(t)
  const file = '.gitignore'
  fs.writeFileSync(join(root, file), 'old/\n')
  git('add', file)
  git('commit', '-qm', 'Initial ignore rules')
  fs.writeFileSync(join(root, file), 'new/\n')
  let rules = { directories: '.git', deletionDirectories: '' }
  const files = filesystem({ root, home: join(root, '.studio'), fileRules: () => rules })
  ctx.resources.checkWrites = files.checkWrites
  ctx.resources.read = (path) => {
    const value = files.read(path)
    assert(value.editableText)
    return value
  }
  const { version } = await inspect()
  assert.equal((await change('stage', file, version)).error, 'indexProtected')
  assert.equal(git('show', ':.gitignore'), 'old/')
  rules = { directories: '', deletionDirectories: '.git' }
  assert.deepEqual(await change('stage', file, version), { ok: true })
  assert.equal(git('show', ':.gitignore'), 'new/')
  const staged = await inspect()
  rules = { files: 'index' }
  assert.equal((await change('unstage', file, staged.version)).error, 'indexProtected')
  rules = { deletionDirectories: '.git' }
  assert.deepEqual(await change('unstage', file, staged.version), { ok: true })
  assert.equal(git('show', ':.gitignore'), 'old/')
  assert.equal(fs.readFileSync(join(root, file), 'utf8'), 'new/\n')
})

test('Batch staging uses one index transaction for 360 paths including binary, BOM, deletion and literal names', async (t) => {
  const { root, call, inspect, git, ctx } = fixture(t)
  const write = (file, text) => fs.writeFileSync(join(root, file), text)
  write('removed.txt', 'remove')
  write('edit.txt', 'initial')
  git('add', '.')
  git('commit', '-qm', 'base')
  fs.unlinkSync(join(root, 'removed.txt'))
  write('edit.txt', 'changed')
  write('archive.tgz', Buffer.from([31, 139, 8, 0, 255]))
  write(':(glob)*\n.txt', '\ufeffBOM\r\n')
  for (let i = 0; i < 356; i++) write('file-' + i, 'sample')
  const state = await inspect()
  const paths = state.files.map((r) => r.file)
  const batch = async (action, paths, version) =>
    call('change', { action, paths, version, file: '', message: '' })
  assert.equal(paths.length, 360)
  assert.deepEqual(await batch('stage', paths, state.version), { ok: true })
  assert.equal(
    git('diff', '--cached', '--no-renames', '--name-only', '-z').split('\0').filter(Boolean).length,
    360,
  )
  for (const file of ['archive.tgz', ':(glob)*\n.txt'])
    assert.deepEqual(
      execFileSync('git', ['show', ':' + file], { cwd: root }),
      fs.readFileSync(join(root, file)),
    )
  assert.equal((await batch('unstage', paths, state.version)).error, 'stale')
  assert.deepEqual(await batch('unstage', paths, (await inspect()).version), { ok: true })
  assert.equal(git('diff', '--cached', '--name-only'), '')
  assert.equal(fs.readFileSync(join(root, 'edit.txt'), 'utf8'), 'changed')
  write('.env', 'private')
  const current = await inspect()
  const rejected = await batch('stage', ['edit.txt', '.env'], current.version)
  assert.equal(rejected.error, 'batchBlocked')
  assert.equal(rejected.file, '.env')
  assert.equal(git('diff', '--cached', '--name-only'), '')
  ctx.resources.verifySaved = () => false
  assert.equal((await batch('stage', ['edit.txt', 'removed.txt'], current.version)).error, 'stale')
  assert.equal(git('diff', '--cached', '--name-only'), '')
})

test('Local branches and tags support historical targets, rename and guarded deletion', async (t) => {
  const { root, git, call, inspect } = fixture(t)
  const action = async (action, file, target) =>
    call('change', { action, file, target, version: (await inspect()).version, message: '' })
  fs.writeFileSync(join(root, 'one.txt'), 'first')
  git('add', '.')
  git('commit', '-qm', 'first')
  const first = git('rev-parse', 'HEAD')
  git('commit', '--allow-empty', '-qm', 'second')
  assert.deepEqual(await action('branch', 'topic', first), { ok: true })
  assert.deepEqual(await action('tag', 'v1', first), { ok: true })
  assert.equal(git('rev-parse', 'v1'), first)
  assert.deepEqual(await action('rename', 'renamed', 'refs/heads/topic'), { ok: true })
  assert.equal(git('rev-parse', 'renamed'), first)
  assert.equal((await action('deleteRef', 'refs/tags/v1', git('rev-parse', 'HEAD'))).error, 'stale')
  assert.deepEqual(await action('deleteRef', 'refs/tags/v1', first), { ok: true })
  assert.deepEqual(await action('deleteRef', 'refs/heads/renamed', first), { ok: true })
  assert.equal(
    (await action('deleteRef', 'refs/heads/main', git('rev-parse', 'HEAD'))).error,
    'denied',
  )
  assert.equal((await action('tag', 'invalid', 'HEAD~1')).error, 'denied')
  git('switch', '-qc', 'unfinished')
  git('commit', '--allow-empty', '-qm', 'unfinished')
  const tip = git('rev-parse', 'HEAD')
  git('switch', '-q', 'main')
  assert.equal((await action('deleteRef', 'refs/heads/unfinished', tip)).error, 'notMerged')
  assert.equal(git('rev-parse', 'unfinished'), tip)
})

test('Saved snapshots deny transformed, protected and read-only data and recheck revisions', async (t) => {
  const { root } = fixture(t)
  const opts = { root, home: join(root, '.studio') }
  const path = join(root, 'file.txt')
  fs.writeFileSync(path, 'example')
  const files = filesystem(opts)
  const [entry] = await files.savedBytes([path])
  assert.equal(await files.verifySaved([{ path, revision: entry.revision }]), true)
  fs.writeFileSync(path, 'different')
  assert.equal(await files.verifySaved([{ path, revision: entry.revision }]), false)
  for (const extra of [
    { readonly: true },
    { filters: [{ slot: 'file.guard', match: () => true, apply: () => true }] },
    {
      filters: [
        {
          slot: 'file.afterRead',
          match: () => true,
          apply: (_, row) => ({ ...row, text: 'changed' }),
        },
      ],
    },
    {
      filters: [
        { slot: 'file.beforeExport', match: () => true, apply: () => Buffer.from('changed') },
      ],
    },
  ])
    assert.deepEqual(await filesystem({ ...opts, ...extra }).savedBytes([path]), [null])
  await assert.rejects(() => files.savedBytes(Array(129).fill(path)))
})

test('Regression / Stage saved files beyond the preview and IPC limits singly and in mixed batches', async (t) => {
  const { root, git, ctx, inspect, change, call } = fixture(t)
  const large = '-large #1.bin'
  const source = join(root, large)
  fs.writeFileSync(source, Buffer.from([0, 255, 128, 1]))
  fs.truncateSync(source, 64 * 1024 * 1024 + 19)
  const text = 'large.json'
  fs.writeFileSync(join(root, text), '["' + 'x'.repeat(9 * 1024 * 1024) + '"]\n')
  const service = filesystem({
    root,
    home: join(root, '.studio'),
    filters: readFilters(() => ({})),
  })
  ctx.resources.savedBytes = service.savedBytes
  ctx.resources.verifySaved = service.verifySaved
  const [entry] = await service.savedBytes([source])
  assert(entry.streamed && !('base64' in entry))
  const initial = await inspect()
  assert.deepEqual(await change('stage', large, initial.version), { ok: true })
  assert.equal(git('rev-parse', ':' + large), git('hash-object', '--', large))
  assert.equal(git('cat-file', '-s', ':' + large), String(fs.statSync(source).size))
  assert.deepEqual(await change('unstage', large, (await inspect()).version), { ok: true })
  fs.writeFileSync(join(root, 'small.txt'), 'small')
  const paths = [text, large, 'small.txt']
  const batch = async (action) =>
    call('change', { action, file: '', paths, version: (await inspect()).version, message: '' })
  assert.deepEqual(await batch('stage'), { ok: true })
  for (const file of paths)
    assert.equal(git('rev-parse', ':' + file), git('hash-object', '--', file))
  assert.deepEqual(await batch('unstage'), { ok: true })
  fs.appendFileSync(source, 'different')
  assert.equal(
    await service.verifySaved([{ path: source, revision: entry.revision, stamp: entry.stamp }]),
    false,
  )
  assert.equal(git('diff', '--cached', '--name-only'), '')
})

test('Large snapshots flush all guards, reject changed exports and protect cross-chunk markers', async (t) => {
  const { root } = fixture(t)
  const path = join(root, 'large.txt')
  const opts = { root, home: join(root, '.studio') }
  const bytes = Buffer.alloc(5 * 1024 * 1024, 97)
  bytes.write('⟦privacy:', 256 * 1024 - 4)
  fs.writeFileSync(path, bytes)
  const filters = readFilters(() => ({}))
  assert.deepEqual(await filesystem({ ...opts, filters }).savedBytes([path]), [null])
  const reader = { slot: 'file.afterRead', match: () => true, apply: (_, v) => v }
  let flushed = false
  for (const hook of [
    reader,
    {
      ...reader,
      createRangeGuard: () => (_, final) => {
        if (final) flushed = true
        return !final
      },
    },
    {
      slot: 'file.beforeExport',
      match: () => true,
      chunkSafe: true,
      apply: (_, b) => {
        b[0] = 0
        return b
      },
    },
  ]) {
    assert.deepEqual(await filesystem({ ...opts, filters: [hook] }).savedBytes([path]), [null])
  }
  assert(flushed)
})

test('Staging reports streamed progress and cancels before publishing the batch', async (t) => {
  const { root, git, inspect, call, ctx, files } = fixture(t)
  fs.writeFileSync(join(root, 'keep'), 'already staged')
  git('add', 'keep')
  const before = git('ls-files', '--stage')
  fs.writeFileSync(join(root, 'small'), 'sample')
  fs.writeFileSync(join(root, 'large'), Buffer.alloc(6 * 1024 * 1024))
  const operation = crypto.randomUUID()
  const request = {
    action: 'stage',
    paths: ['small', 'large'],
    operation,
    version: (await inspect()).version,
  }
  for (const method of ['savedBytes', 'verifySaved']) {
    let seen
    ctx.resources[method] = (items, options) =>
      files[method](items, {
        ...options,
        onProgress(value) {
          options.onProgress(value)
          if (!seen && value.bytes > 0 && value.bytes < value.size) {
            seen = call('control', { operation, cancel: true })
          }
        },
      })
    assert.deepEqual(await call('change', request), { error: 'cancelled' })
    const status = await seen
    assert.equal(status.phase, method === 'savedBytes' ? 'reading' : 'verifying')
    assert.equal(status.file, 'large')
    assert.equal(status.total, 2)
    assert(status.bytes > 0 && status.bytes < status.size)
    assert.equal(await call('control', { operation }), null)
    assert.equal(git('ls-files', '--stage'), before)
    assert(!fs.existsSync(join(root, '.git/index.lock')))
    ctx.resources[method] = files[method]
  }
  const controller = new AbortController()
  ctx.signal = controller.signal
  ctx.resources.verifySaved = async () => {
    controller.abort()
    return true
  }
  assert.deepEqual(await call('change', request), { error: 'cancelled' })
  assert.equal(git('ls-files', '--stage'), before)
  delete ctx.signal
  ctx.resources.verifySaved = files.verifySaved
  assert.deepEqual(await call('change', request), { ok: true })
  assert.equal(git('ls-files'), 'keep\nlarge\nsmall')
})

test('Regression / Remote transfers report only Git counters and can be cancelled and retried', async (t) => {
  const { root, git, inspect, call } = fixture(t)
  git('commit', '--allow-empty', '-qm', 'base')
  const remote = join(root, '..', 'origin.git')
  git('init', '--bare', '-q', '-b', 'main', remote)
  git('remote', 'add', 'origin', remote)
  git('push', '-qu', 'origin', 'main')
  const head = git('rev-parse', 'HEAD')
  const transfer = mockTransfer(t, join(root, '..'))
  for (const action of ['fetch', 'pull', 'push']) {
    const operation = crypto.randomUUID()
    const payload = { action, file: '', version: (await inspect()).version, operation }
    transfer.pause()
    const result = call('change', payload)
    let status
    try {
      for (let i = 0; i < 250; i++) {
        status = await call('control', { operation })
        if (status?.phase === 'receiving') break
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      assert.deepEqual(status, {
        phase: 'receiving',
        done: 2,
        total: 8,
        amount: '1.50 MiB',
        rate: '2.00 MiB/s',
      })
      assert.equal(await call('control', { operation: crypto.randomUUID(), cancel: true }), null)
    } finally {
      await call('control', { operation, cancel: true })
      transfer.resume()
    }
    assert.deepEqual(await result, { error: action === 'push' ? 'pushCancelled' : 'cancelled' })
    assert.equal(await call('control', { operation }), null)
    assert.equal(git('rev-parse', 'HEAD'), head)
    assert.deepEqual(await call('change', payload), { ok: true })
  }
})

test('Cancelling switch or merge during file checks preserves HEAD, index and working tree', async (t) => {
  const { git, root, ctx, call, inspect } = fixture(t)
  git('commit', '--allow-empty', '-qm', 'base')
  git('switch', '-qc', 'topic')
  fs.writeFileSync(join(root, 'topic.txt'), 'sample')
  git('add', 'topic.txt')
  git('commit', '-qm', 'topic')
  git('switch', '-q', 'main')
  const before = git('rev-parse', 'HEAD')
  const check = ctx.resources.checkWrites
  for (const action of ['switch', 'merge']) {
    const operation = crypto.randomUUID()
    const request = {
      action,
      operation,
      file: 'refs/heads/topic',
      version: (await inspect()).version,
    }
    let phase
    ctx.resources.checkWrites = async (paths) => {
      await check(paths)
      phase = (await call('control', { operation, cancel: true })).phase
    }
    assert.deepEqual(await call('change', request), { error: 'cancelled' })
    assert.equal(phase, 'checkingFiles')
    assert.equal(git('branch', '--show-current'), 'main')
    assert.equal(git('rev-parse', 'HEAD'), before)
    assert.equal(git('ls-files'), '')
    assert(!fs.existsSync(join(root, 'topic.txt')))
    assert.equal(await call('control', { operation }), null)
    ctx.resources.checkWrites = check
    assert.deepEqual(await call('change', request), { ok: true })
    assert.equal(fs.readFileSync(join(root, 'topic.txt'), 'utf8'), 'sample')
    if (action === 'switch') git('switch', '-q', 'main')
  }
})

test('Read progress is isolated, cancellable and independent of the repository write lock', async (t) => {
  const { root, git, call, ctx, inspect } = fixture(t)
  fs.writeFileSync(join(root, 'file.txt'), 'old')
  git('add', 'file.txt')
  git('commit', '-qm', 'initial')
  fs.writeFileSync(join(root, 'file.txt'), 'new')
  const transfer = mockTransfer(t, join(root, '..'))
  for (const [page, command, phase, detail] of [
    ['changes', 'diff --no-ext-diff', 'loadingChanges'],
    ['history', 'log --max-count=61', 'loadingHistory'],
    ['refs', 'for-each-ref --format=%(objectname)', 'loadingRefs'],
    ['stash', 'stash list', 'loadingStash'],
    ['changes', 'cat-file blob', 'loadingDiff', 'file.txt'],
  ]) {
    transfer.pauseRead(command)
    const operation = crypto.randomUUID()
    const controller = new AbortController()
    ctx.signal = controller.signal
    const result = call('inspect', { page, operation, detail: detail ?? '' })
    delete ctx.signal
    try {
      let state
      for (let i = 0; i < 250; i++) {
        state = await call('query-progress', { operation })
        if (state?.phase === phase) break
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      assert.equal(state?.phase, phase)
      assert(state.total > state.done && state.done > 0)
      assert.equal(await call('control', { operation, cancel: true }), null)
      assert.equal(await call('query-progress', { operation: crypto.randomUUID() }), null)
      assert.equal((await call('query-progress', { operation })).phase, phase)
    } finally {
      controller.abort()
      transfer.resumeRead()
    }
    assert.deepEqual(await result, { error: 'cancelled' })
    assert.equal(await call('query-progress', { operation }), null)
    assert((await inspect(page, detail)).version)
  }
})

test('Regression / Paged history, search and refs include old targets and long messages', async (t) => {
  const { git, call, root, inspect } = fixture(t)
  const message = 'oldest subject\n\n' + 'x'.repeat(15983) + '😀' + 'y'.repeat(17777) + 'end'
  fs.writeFileSync(join(root, 'base'), 'base')
  git('add', 'base')
  git('commit', '-qm', message)
  const first = git('rev-parse', 'HEAD')
  for (let i = 0; i < 62; i++) git('commit', '-qm', 'row ' + i, '--allow-empty')
  const tip = git('rev-parse', 'HEAD')
  const refs = Array.from(
    { length: 515 },
    (_, i) => 'create refs/tags/entry-' + String(i).padStart(4, '0') + ' ' + tip + '\n',
  )
  execFileSync('git', ['update-ref', '--stdin'], { cwd: root, input: refs.join('') })
  const a = await inspect('history')
  assert.equal(a.listInfo.more, true)
  const b = await call('inspect', { page: 'history', detail: first, listPage: 1 })
  assert.equal(b.listInfo.more, false)
  assert.equal(new Set([...a.history, ...b.history].map((r) => r[0])).size, 63)
  let full = b.message
  for (let i = 1; i < b.messageInfo.total; i++)
    full += (await call('inspect', { page: 'history', detail: first, listPage: 1, messagePage: i }))
      .message
  assert.equal(full, message)
  const found = await call('inspect', { page: 'history', search: 'oldest subject' })
  assert.deepEqual(
    found.history.map((r) => r[0]),
    [first],
  )
  assert.deepEqual(
    await call('change', {
      action: 'branch',
      file: 'old-branch',
      target: first,
      version: b.version,
    }),
    { ok: true },
  )
  assert.equal(git('rev-parse', 'old-branch'), first)
  const names = []
  for (let i = 0; i < 10; i++) {
    const chunk = await call('inspect', { page: 'refs', listPage: i })
    names.push(...chunk.refs.map(([, name]) => name))
    if (!chunk.listInfo.more) break
  }
  assert.equal(names.length, 517)
  assert.equal(new Set(names).size, 517)
  assert.deepEqual((await call('inspect', { page: 'refs', search: 'entry-0514' })).refs, [
    [tip, 'refs/tags/entry-0514'],
  ])
  assert.equal((await call('inspect', { page: 'history', listPage: -1 })).error, 'denied')
})

test('Paged comparisons use full filtered text and keep line numbers across long lines and large edits', async (t) => {
  const { git, call, root, inspect, ctx } = fixture(t)
  const file = 'wide.txt'
  const middle = 'm'.repeat(5 * 1024 * 1024) + '\n'
  fs.writeFileSync(join(root, file), 'previous\n' + middle + 'old tail\n')
  git('add', file)
  git('commit', '-qm', 'base')
  fs.writeFileSync(join(root, file), 'next\n' + middle + 'new tail\n')
  const change = await inspect('changes', file)
  assert(change.diffInfo.more)
  assert.equal(change.preview[0][2], 'previous\n')
  assert(change.revision)
  fs.writeFileSync(
    join(root, file),
    Array.from({ length: 2200 }, (_, i) => 'new ' + i + '\n').join(''),
  )
  git('add', file)
  const page = (diffPage) =>
    call('inspect', { page: 'changes', detail: file, side: 'staged', diffPage })
  const rows = []
  for (let i = 0; i < 100; i++) {
    const result = await page(i)
    assert(result.preview.length <= 400)
    rows.push(...result.preview)
    if (!result.diffInfo.more) break
  }
  assert.equal(
    rows
      .filter(([a]) => a)
      .map((row) => row[2])
      .join(''),
    'previous\n' + middle + 'old tail\n',
  )
  assert.equal(rows.filter(([a]) => !a).length, 2200)
  assert.deepEqual(rows.at(-1), [0, 2200, 'new 2199\n'])
  ctx.resources.previewText = () => {
    throw Error('denied')
  }
  assert.equal((await page(1)).preview, null)
})

test('Regression / Stage all covers unloaded pages beyond 20,000 paths without expanding the view response', async (t) => {
  const { root, git, call, inspect } = fixture(t)
  const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], {
    cwd: root,
    input: 'sample',
    encoding: 'utf8',
  }).trim()
  const names = Array.from(
    { length: 20001 },
    (_, i) =>
      'folder/' + String(i).padStart(5, '0') + '-sample-file-for-paging-and-long-index-records.txt',
  )
  execFileSync('git', ['update-index', '-z', '--index-info'], {
    cwd: root,
    input: names.map((name) => '100644 ' + blob + '\t' + name + '\0').join(''),
  })
  git('commit', '-qm', 'base')
  const initial = await inspect()
  assert.equal(initial.fileCount, names.length)
  assert.equal(initial.files.length, 500)
  assert.equal(
    (await call('inspect', { page: 'changes', listPage: 40 })).files[0].file,
    names.at(-1),
  )
  assert.deepEqual(
    await call('change', { action: 'stage', all: true, file: '', version: initial.version }),
    { ok: true },
  )
  assert.equal(git('ls-files'), '')
  const staged = await inspect()
  assert.equal(staged.stagedCount, names.length)
  assert.deepEqual(
    await call('change', { action: 'unstage', all: true, file: '', version: staged.version }),
    { ok: true },
  )
  assert.equal(git('write-tree'), git('rev-parse', 'HEAD^{tree}'))
})

test('Cached history survives working edits but not changes to HEAD, refs or filters', async t => {
  const { root, git, call } = fixture(t)
  git('commit', '--allow-empty', '-qm', 'first')
  const history = (knownList, search = '') => call('inspect', {page:'history', detail:'', search, knownList})
  const first = await history()
  assert(first.history.length)
  fs.writeFileSync(join(root,'note.md'), 'new')
  const next = await history(first.listToken)
  assert.equal(next.unchanged, true)
  assert.equal(next.fileCount, 1)
  assert.notEqual(next.version, first.version)
  assert.equal((await history(first.listToken, 'second')).history.length, 0)
  git('tag', 'label')
  assert.notEqual((await history(first.listToken)).listToken, first.listToken)
  git('commit', '--allow-empty', '-qm', 'second')
  assert.equal((await history(first.listToken)).history.length, 2)
})
