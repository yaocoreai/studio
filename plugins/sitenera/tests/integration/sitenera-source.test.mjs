import test from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { prepareSource, runTool } from '../../../../tools/sitenera/source.mjs'
import { officialSource, validateSource } from '../../../../tools/sitenera/project.mjs'

function put(path, text) {
  fs.mkdirSync(dirname(path), { recursive: true })
  fs.writeFileSync(path, text)
}
function fixture(t, descriptor = { version: 3 }) {
  const root = fs.mkdtempSync(join(tmpdir(), 'sit-source-'))
  const project = 'Site.sitenera',
    folder = join(root, project),
    source = join(folder, 'source')
  put(join(folder, 'project.json'), JSON.stringify(descriptor))
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })
  const abort = new AbortController()
  const read = (path) => ({ text: fs.readFileSync(path, 'utf8'), revision: 'a' })
  const ctx = {
    root,
    signal: abort.signal,
    resources: {
      read,
      exportTexts: (paths) => paths.map(read),
      checkWrites() {},
      list: (path) =>
        fs
          .readdirSync(path, { withFileTypes: true })
          .map((x) => ({ name: x.name, dir: x.isDirectory() })),
    },
  }
  const inspect = (options = {}) =>
    prepareSource({ project, revision: 'a', operation: 'inspect', ...options }, ctx)
  const prepare = ({ approval }, run, options = {}) =>
    prepareSource({ project, revision: 'a', operation: 'prepare', approval, ...options }, ctx, run)
  return { ctx, abort, folder, root, source, inspect, prepare }
}
test('review an HTTPS branch, clone from a disposable Git fixture, install offline and reuse local edits', async (t) => {
  const repository = 'https://git.example.org/customer/site.git'
  const { root, source, inspect, prepare } = fixture(t, {
    version: 3,
    name: 'Demo',
    source: { repository, ref: 'release' },
  })
  const remote = join(root, 'mock')
  put(
    join(remote, 'package.json'),
    JSON.stringify({ name: 'demo', version: '1.0.0', scripts: { postinstall: 'exit 1' } }),
  )
  const git = (args) =>
    execFileSync('git', args, {
      cwd: remote,
      env: { HOME: root, PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1' },
    })
  git(['init', '-q', '-b', 'release'])
  git(['add', 'package.json'])
  git(['-c', 'user.name=Demo', '-c', 'user.email=demo@example.org', 'commit', '-qm', 'sample'])
  const calls = []
  const run = async (file, args, cwd, home, signal) => {
    calls.push(file)
    if (file === 'git') {
      assert.equal(args.at(-2), repository)
      assert.equal(args.at(-4), 'release')
      git([...args.slice(0, -2), remote, args.at(-1)])
    } else {
      assert(args.includes('--ignore-scripts'))
      await runTool(file, [...args, '--offline'], cwd, home, signal)
    }
  }
  const plan = await inspect()
  assert.equal(plan.repository, repository)
  await assert.rejects(prepare(plan, run, { repository: officialSource }), /stale/)
  assert.equal((await prepare(plan, run)).state, 'ready')
  put(join(source, 'local.ts'), 'mine')
  await prepare(await inspect(), run)
  assert.deepEqual(calls, ['git', 'npm'])
  assert.equal(fs.readFileSync(join(source, 'local.ts'), 'utf8'), 'mine')
  put(join(source, 'package.json'), '{}')
  assert.equal((await inspect()).state, 'changed')
})
test('locked workspace installs in staging, without copying or rewriting customer files', async (t) => {
  const { source, inspect, prepare } = fixture(t)
  put(join(source, 'package.json'), '{"workspaces":["apps/*"],"dependencies":{"demo":"~1.0.0"}}')
  put(join(source, 'apps/web/package.json'), '{}')
  put(join(source, 'package-lock.json'), '{"packages":{}}')
  put(join(source, 'local.ts'), 'draft')
  assert.equal((await inspect()).state, 'install')
  await prepare(await inspect(), async (file, args, cwd) => {
    assert.equal(file, 'npm')
    assert.equal(args[0], 'ci')
    assert(fs.existsSync(join(cwd, 'apps/web/package.json')))
    assert(!fs.existsSync(join(cwd, 'local.ts')))
    put(join(cwd, 'node_modules/demo/package.json'), '{}')
    put(join(source, 'local.ts'), 'edited')
  })
  assert.equal((await inspect()).state, 'ready')
  assert.equal(fs.readFileSync(join(source, 'local.ts'), 'utf8'), 'edited')
})
test('denial, failure, cancellation and competing checkout clean staging and preserve local source', async (t) => {
  for (const scenario of ['denied', 'npm', 'abort', 'race', 'edit']) {
    const { ctx, abort, folder, source, inspect, prepare } = fixture(t)
    if (scenario === 'edit') put(join(source, 'package.json'), '{}')
    const plan = await inspect()
    if (scenario !== 'edit') assert.equal(plan.repository, officialSource)
    if (scenario === 'denied')
      ctx.resources.checkWrites = () => {
        throw Error('denied')
      }
    await assert.rejects(
      prepare(plan, async (file, args) => {
        if (file === 'git') return put(join(args.at(-1), 'package.json'), '{}')
        if (scenario === 'npm') throw Error('npm')
        if (scenario === 'abort') abort.abort()
        if (scenario === 'race' || scenario === 'edit')
          put(join(source, 'package.json'), '{"name":"mine"}')
      }),
      /denied|npm|aborted|stale/i,
    )
    assert(!fs.readdirSync(folder).some((x) => x.startsWith('sitenera-stage-')))
    if (['race', 'edit'].includes(scenario))
      assert.equal(fs.readFileSync(join(source, 'package.json'), 'utf8'), '{"name":"mine"}')
    else assert(!fs.existsSync(source))
  }
})
test('reject unsafe URLs, flags, linked source and incomplete modules', async (t) => {
  for (const repository of [
    'ssh://example.org/x',
    'https://user:pw@example.org/x',
    'https://example.org/x?token=x',
  ])
    assert.throws(() => validateSource({ repository }))
  assert.throws(() => validateSource({ repository: officialSource, ref: '--config' }))
  const f = fixture(t)
  fs.symlinkSync(f.root, f.source)
  await assert.rejects(f.inspect(), /unsafe/)
  const g = fixture(t)
  put(join(g.source, 'package.json'), '{"dependencies":{"missing":"1"}}')
  put(join(g.source, 'node_modules/local.txt'), 'mine')
  assert.equal((await g.inspect()).state, 'incomplete')
  await assert.rejects(g.prepare(await g.inspect()), /incomplete/)
})
