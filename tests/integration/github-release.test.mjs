import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import fs from 'node:fs'
import * as tar from 'tar'
import {
  githubSpec,
  githubRelease,
  downloadRelease,
} from '../../packages/services/github-release.mjs'

test('GitHub selectors only address public releases with version tags', () => {
  for (const spec of [
    'github:Team/Example#v1.0.0',
    'https://github.com/team/example/releases/tag/v1.0.0',
  ]) {
    assert.deepEqual(githubSpec(spec), {
      repository: 'team/example',
      tag: 'v1.0.0',
      asset: undefined,
    })
  }
  for (const spec of [
    'github:team/../x',
    'github:team/example#main',
    'github:team/example#1.0.0?secret',
    'https://github.com/team/example/releases/download/1.0.0/src.zip',
  ])
    assert.throws(() => githubSpec(spec))
  assert.equal(githubSpec('@team/example'), undefined)
})

test('GitHub rejects ambiguous assets, missing digests and off-site redirects', async (t) => {
  const asset = { name: 'demo.tgz', digest: 'sha256:' + '0'.repeat(64) }
  let assets = [asset, asset]
  const spec = 'github:example/demo'
  t.mock.method(globalThis, 'fetch', async (url) =>
    url.startsWith('https://api.github.com/')
      ? Response.json({ tag_name: '1.0.0', assets })
      : Response.redirect('https://example.invalid/archive'),
  )
  await assert.rejects(githubRelease(spec), /one matching/)
  assets = [{ name: asset.name }]
  await assert.rejects(githubRelease(spec), /SHA-256/)
  assets = [asset]
  await assert.rejects(downloadRelease(spec, tmpdir()), /redirect/)
})

test('A rate-limited lookup uses the same repository and GitHub digest', async (t) => {
  const digest = 'sha256:' + '1'.repeat(64)
  const root = 'https://github.com/team/demo/releases/'
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.startsWith('https://api.github.com/')) return new Response('', { status: 429 })
    if (url === root + 'latest') return Response.redirect(root + 'tag/1.2.3')
    assert.equal(url, root + 'expanded_assets/1.2.3')
    return new Response(
      '<li><a href="/team/demo/releases/download/1.2.3/demo.tgz">demo</a>' + digest + '</li>',
    )
  })
  assert.deepEqual(await githubRelease('github:team/demo'), {
    repository: 'team/demo',
    tag: '1.2.3',
    asset: 'demo.tgz',
    digest,
  })
})

test('GitHub installation retains provenance, fails closed, and rolls back without npm', async (t) => {
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-github-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const dir = join(home, 'package')
  fs.mkdirSync(dir)
  const mock = join(home, 'github.mjs')
  fs.writeFileSync(
    mock,
    `
    import fs from 'node:fs'
    globalThis.fetch=async url=>{
      const meta=JSON.parse(fs.readFileSync('release.json'))
      if(url.startsWith('https://api.github.com/repos/'))return Response.json(meta)
      if(!url.startsWith('https://github.com/'))throw Error('Unexpected origin')
      return new Response(fs.readFileSync('demo.tgz'))
    }
  `,
  )
  async function publish(version, tag = version, corrupt = false) {
    fs.writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: 'demo',
        version,
        studio: { type: 'plugin', id: 'demo', apiVersion: 1, host: 'host.js' },
      }),
    )
    fs.writeFileSync(join(dir, 'host.js'), 'function execute(){}')
    const file = join(home, 'demo.tgz')
    await tar.c({ cwd: home, file, gzip: true }, ['package'])
    const digest = 'sha256:' + createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    fs.writeFileSync(
      join(home, 'release.json'),
      JSON.stringify({ tag_name: tag, assets: [{ name: 'demo.tgz', digest }] }),
    )
    if (corrupt) fs.appendFileSync(file, 'changed')
  }
  function run(...args) {
    return JSON.parse(
      execFileSync(
        process.execPath,
        [
          '--import',
          resolve('tests/fixtures/install-terminal.mjs'),
          '--import',
          mock,
          resolve('packages/cli/index.mjs'),
          'extension',
          ...args,
          '--global',
          '--json',
        ],
        {
          cwd: home,
          env: { ...process.env, HOME: home, TMPDIR: home },
          encoding: 'utf8',
          stdio: 'pipe',
        },
      ),
    )
  }
  const info = () => run('info', 'demo')
  await publish('1.0.0')
  const url = 'https://github.com/team/demo/releases/download/1.0.0/demo.tgz'
  assert.equal(run('install', url, '--dry-run').source, 'github')
  assert.equal(run('install', url, '--yes').asset, 'demo.tgz')
  assert.equal(info().repository, 'team/demo')
  assert.throws(() => run('install', 'github:other/demo', '--yes'), /another source/)
  assert.throws(() => run('install', './demo.tgz', '--yes'), /another source/)
  await publish('2.0.0', '2.0.0', true)
  assert.throws(() => run('update', 'demo', '--yes'), /SHA-256 mismatch/)
  await publish('2.0.0', '3.0.0')
  assert.throws(() => run('update', 'demo', '--yes'), /tag does not match/)
  assert.equal(info().version, '1.0.0')
  await publish('2.0.0')
  assert.equal(run('update', '--all', '--yes')[0].version, '2.0.0')
  assert.equal(run('update', 'demo', '--yes').unchanged, true)
  run('rollback', 'demo', '--yes')
  assert.equal(info().tag, '1.0.0')
  run('uninstall', 'demo')
  assert.equal(run('install', './demo.tgz', '--yes').source, 'local')
  assert.deepEqual(run('update', '--all', '--yes'), [])
  assert(!fs.readdirSync(home).some((name) => name.startsWith('studio-pack-')))
})

test('Workbench review verifies the pinned GitHub digest before asking for authorization', async (t) => {
  const { EventEmitter } = await import('node:events')
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-pack-'))
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }))
  const previousHome = process.env.HOME
  process.env.HOME = temp
  t.after(() => {
    if (previousHome === undefined) delete process.env.HOME
    else process.env.HOME = previousHome
  })
  const { projectHost } = await import('../../packages/cli/project-host.mjs')
  const bytes = Buffer.from('modified after preview')
  fs.writeFileSync(join(temp, 'review.tgz'), bytes)
  const host = projectHost(temp, new EventEmitter())
  const request = {
    action: 'install',
    id: 'demo',
    source: 'github',
    packageName: 'demo',
    stage: temp.slice(-6),
    integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64'),
    release: {
      repository: 'team/demo',
      tag: '1.0.0',
      digest: 'sha256:' + createHash('sha256').update(bytes).digest('hex'),
    },
  }
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, 'https://api.github.com/repos/team/demo/releases/tags/1.0.0')
    return Response.json({
      tag_name: '1.0.0',
      assets: [{ name: 'demo.tgz', digest: 'sha256:' + 'a'.repeat(64) }],
    })
  })
  const context = {
    valid() {},
    signal: AbortSignal.timeout(5000),
    ask: () => assert.fail('Unverified package'),
  }
  await assert.rejects(host(request, context), /SHA-256 mismatch/)
})
