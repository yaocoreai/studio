import { test } from 'node:test'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve, delimiter } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { hash } from '../../packages/services/files.mjs'
import { updateExtensions } from '../../packages/cli/update.mjs'
import * as tar from 'tar'

test('update hands off to the installed release, preserves App mode and leaves local environments alone', async (t) => {
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-update-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const cwd = join(home, 'project'),
    root = join(home, 'modules'),
    pkg = join(root, '@yaocoreai/studio')
  fs.mkdirSync(join(cwd, '.studio'), { recursive: true })
  fs.mkdirSync(pkg, { recursive: true })
  for (const dir of [
    'packages',
    'dist/providers',
    'languages',
    'presets',
    'dist/plugins',
  ]) {
    fs.cpSync(resolve(dir), join(pkg, dir), {
      recursive: true,
      filter: (path) => !path.includes('node_modules'),
    })
  }
  fs.copyFileSync('dist/catalog.json', join(pkg, 'dist/catalog.json'))
  fs.symlinkSync(resolve('node_modules'), join(pkg, 'node_modules'), 'dir')
  const manifest = join(pkg, 'package.json')
  fs.writeFileSync(manifest, JSON.stringify({ version: '1.0.0', type: 'module' }))
  const release = join(home, 'package')
  fs.mkdirSync(release)
  for (const dir of ['presets', 'dist/plugins'])
    fs.cpSync(join(pkg, dir), join(release, dir), { recursive: true })
  const skill = 'dist/plugins/document/skill/SKILL.md'
  fs.writeFileSync(join(release, skill), 'release two')
  await tar.c({ cwd: home, file: join(home, 'release.tgz') }, ['package'])
  for (const version of ['1.0.0', '2.0.0']) {
    const fixture = join(home, version, 'package')
    fs.mkdirSync(fixture, { recursive: true })
    fs.writeFileSync(
      join(fixture, 'package.json'),
      JSON.stringify({
        name: 'demo',
        version,
        studio: { type: 'plugin', manifest: 'plugin.json' },
      }),
    )
    fs.writeFileSync(
      join(fixture, 'plugin.json'),
      JSON.stringify({
        type: 'plugin',
        apiVersion: 1,
        version,
        id: 'demo',
        permissions: version === '2.0.0' ? ['write'] : [],
      }),
    )
    await tar.c({ cwd: join(home, version), file: join(home, version + '.tgz') }, ['package'])
  }
  fs.writeFileSync(
    join(home, 'npm'),
    `#!/bin/sh
case "$1" in
root) echo "$HOME/modules";;
view) echo '"2.0.0"';;
pack) case "$2" in
demo@*) v=1.0.0; [ "$2" != demo@latest ] || v=2.0.0
cp "$HOME/$v.tgz" demo.tgz
echo '[{"name":"demo","unpackedSize":1024,"filename":"demo.tgz"}]';;
*) cp "$HOME/release.tgz" .; echo '[{"name":"@yaocoreai/studio","version":"2.0.0","filename":"release.tgz"}]';;
esac;;
install) [ "$2" = -g ] && [ "$3" = @yaocoreai/studio@2.0.0 ] || exit 77
[ "$4" = --prefix ] || exit 78
dir="$5/lib/node_modules/@yaocoreai/studio"
mkdir -p "$5/lib/node_modules/@yaocoreai"
cp -R "$HOME/modules/@yaocoreai/studio" "$dir"
chmod +x "$dir/packages/cli/index.mjs"
echo '{"name":"@yaocoreai/studio","bin":{"studio":"packages/cli/index.mjs"},"version":"2.0.0","type":"module"}' > "$dir/package.json"
cp "$HOME/package/${skill}" "$dir/${skill}"
echo "release two" > "$dir/dist/plugins/dashboard/release.txt"
if test -e "$HOME/fail-verify"; then
  cat >> "$dir/packages/cli/update-installed.mjs" <<'END'
if(process.argv[2]==='verify') {
  const current = environment({home:userStudioHome()}).load()
  if(version==='2.0.0' && current.entries['plugin:demo'].version==='2.0.0')
    console.error('fixture: failed after switching program and plugin')
  process.exitCode=17
}
END
fi;;
*) exit 78;;
esac
`,
    { mode: 0o755 },
  )
  const cli = (...args) =>
    spawnSync(process.execPath, ['--import', new URL('../fixtures/install-terminal.mjs',import.meta.url).href, join(pkg, 'packages/cli/index.mjs'), ...args], {
      cwd,
      env: { ...process.env, HOME: home, PATH: home + delimiter + process.env.PATH, NODE_OPTIONS:'--import='+new URL('../fixtures/install-terminal.mjs',import.meta.url).href },
      encoding: 'utf8',
    })
  const ok = (...args) => {
    const r = cli(...args)
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  }
  for (const arg of ['--local', '--readonly', '--home=other'])
    assert.notEqual(cli('update', arg).status, 0)
  assert.equal(JSON.parse(ok('update', '--dry-run', '--json')).latest, '2.0.0')
  assert(!fs.existsSync(join(home, '.studio')))
  assert.equal(JSON.parse(fs.readFileSync(manifest)).version, '1.0.0')
  assert.match(ok('update', '--dry-run'), /2.0.0/)
  const script = join(home, 'Applications/Studio.app/Contents/Resources/Studio.sh')
  assert(!fs.existsSync(script))
  if (process.platform === 'darwin') {
    ok('app', 'install', '--window')
    fs.appendFileSync(script, '# old launcher')
  }
  ok('extension', 'install', 'demo@1.0.0', '--global')
  const global = join(home, '.studio')
  fs.mkdirSync(join(global,'storage'),{recursive:true})
  fs.writeFileSync(join(global,'config.json'),'{}')
  fs.writeFileSync(join(global, 'storage/data'), 'fixture user data')
  const guide = join(cwd, 'AGENTS.md')
  fs.writeFileSync(guide, 'fixture\n<!-- studio:begin -->\nold index\n<!-- studio:end -->\n')
  const stored = () => join(global, 'store', JSON.parse(fs.readFileSync(join(global, 'extensions.lock.json'))).entries['plugin:demo'].hash, 'plugin.json')
  const originals = [
    guide,
    manifest,
    join(pkg, skill),
    stored(),
    join(global, 'extensions.lock.json'),
    join(global, 'config.json'),
    join(global, 'storage/data'),
    ...(process.platform === 'darwin' ? [script] : []),
  ].map((path) => [path, fs.readFileSync(path)])
  const backups = fs.readdirSync(join(global, 'backups'))
  const dashboard = join(pkg, 'dist/plugins/dashboard/release.txt')
  function restored() {
    assert(!fs.existsSync(dashboard))
    for (const [path, data] of originals) assert.deepEqual(fs.readFileSync(path), data, path)
    assert.deepEqual(fs.readdirSync(join(global, 'backups')), backups)
    assert(!fs.existsSync(join(global, '.updating')))
    assert.deepEqual(fs.readdirSync(join(root, '@yaocoreai')), ['studio'])
  }
  // Put fault injection only in this isolated CLI process tree. Production code
  // has no test hooks. Handshakes stop at exact filesystem operations.
  const hook = join(home, 'pause.mjs')
  fs.writeFileSync(
    hook,
    `import fs from 'node:fs'
const { HOME: home, FIXTURE_PHASE: phase } = process.env
const pkg = home+'/modules/@yaocoreai/studio'
const rename = fs.renameSync
function pause(point){
  fs.writeFileSync(home+'/'+point, String(process.pid))
  for(let n=0;n<1500;n++){
    if(fs.existsSync(home+'/'+point+'.go'))return
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,20)
  }
  throw Error('fixture timed out at '+point)
}
fs.renameSync=(from,to)=>{
  if(phase==='fault' && to===home+'/.studio/extensions.lock.json' && from.includes('/.updating/previous-'))
    throw Error('simulated restore failure')
  const result=rename(from,to)
  if(phase==='hold' && to===home+'/.studio/.updating')pause('locked')
  if(phase==='swap' && from===pkg && to.endsWith('/previous'))pause('between')
  if(phase==='swap' && to===pkg && from.includes('/lib/node_modules/'))pause('switched')
  if(phase==='recover' && to.includes('/.updating/claim-'))pause('claimed')
  if(phase==='committed' && from.endsWith('/committed.json'))pause('committed')
  return result
}`,
  )
  function launch(phase, ...args) {
    const child = spawn(
      process.execPath,
      [join(pkg, 'packages/cli/index.mjs'), 'update', ...args],
      {
        cwd,
        stdio: 'ignore',
        env: {
          ...process.env,
          HOME: home,
          PATH: home + delimiter + process.env.PATH,
          NODE_OPTIONS: '--import=' + hook + ' --import='+new URL('../fixtures/install-terminal.mjs',import.meta.url).href,
          FIXTURE_PHASE: phase,
        },
      },
    )
    const done = once(child, 'exit')
    t.after(() => {
      if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL')
    })
    return { child, done }
  }
  async function waitFor(predicate) {
    for (let n = 0; n < 1500; n++) {
      if (predicate()) return
      await delay(20)
    }
    assert.fail('timeout waiting for fixture')
  }
  const go = (point) => fs.writeFileSync(join(home, point + '.go'), '')
  const hold = launch('hold')
  await waitFor(() => fs.existsSync(join(home, 'locked')))
  assert.match(cli('update').stderr, /Environment update in progress/)
  assert.notEqual(cli('extension','disable','dashboard').status, 0)
  hold.child.kill('SIGKILL')
  await hold.done
  const denied = cli('update', '--all')
  assert.notEqual(denied.status, 0)
  assert.match(denied.stderr, /ADDED_GRANTS/)
  restored()
  const fail = join(home, 'fail-verify')
  fs.writeFileSync(fail, '')
  const failed = cli('update', '--all', '--yes')
  assert.notEqual(failed.status, 0)
  assert.match(failed.stderr, /fixture: failed after switching program and plugin/)
  restored()
  const partial = launch('fault', '--all', '--yes')
  assert.notEqual((await partial.done)[0], 0)
  assert(fs.existsSync(join(global, '.updating/release.json')))
  assert.equal(JSON.parse(ok('update', '--json')).recovered, true)
  restored()
  fs.unlinkSync(fail)

  const swap = launch('swap', '--all', '--yes')
  await waitFor(() => fs.existsSync(join(home, 'between')))
  assert(!fs.existsSync(pkg))
  swap.child.kill('SIGKILL')
  assert.equal((await swap.done)[1], 'SIGKILL')
  go('between')
  await waitFor(() => fs.existsSync(join(home, 'switched')))
  assert(fs.existsSync(manifest))
  assert.notEqual(cli('update').status, 0)
  const worker = fs.readFileSync(join(home, 'switched'), 'utf8')
  go('switched')
  await waitFor(() => !fs.existsSync(join(global, '.updating', 'worker-' + worker)))
  const rescue = launch('recover')
  await waitFor(() => fs.existsSync(join(home, 'claimed')))
  assert.notEqual(cli('update').status, 0)
  assert.notEqual(cli('extension','disable','dashboard').status, 0)
  go('claimed')
  assert.equal((await rescue.done)[0], 0)
  restored()

  // Simulate a stopped coordinator after one replacement and before commit.
  const mutex = join(global, '.updating')
  const saved = join(mutex, 'previous-0')
  const live = join(global, 'extensions.lock.json')
  const identity = (path) => {
    const { dev, ino } = fs.statSync(path, { bigint: true })
    return dev + '-' + ino
  }
  fs.mkdirSync(join(mutex, 'next'), { recursive: true })
  fs.renameSync(live, saved)
  const partialLock = JSON.stringify({format:1,entries:{}})
  fs.writeFileSync(live, partialLock)
  const interrupted = {
    id: '00000000-0000-4000-a000-000000000001',
    program: pkg,
    install: false,
    committed: false,
    moves: [
      {
        name: 'extensions.lock.json',
        directory: false,
        original: identity(saved),
        replacement: identity(live),
        oldHash: hash(fs.readFileSync(saved)),
        newHash: hash(fs.readFileSync(live)),
      },
    ],
  }
  fs.writeFileSync(join(mutex, 'release.json'), JSON.stringify(interrupted))
  const owner = join(mutex, 'owner.json')
  fs.writeFileSync(owner, JSON.stringify({ pid: process.pid }))
  assert.notEqual(cli('update').status, 0)
  assert(fs.existsSync(saved))
  fs.writeFileSync(owner, JSON.stringify({ pid: 2147483647 }))
  assert.notEqual(cli('update', '--dry-run').status, 0)
  assert.notEqual(cli('extension','disable','dashboard').status, 0)
  assert(fs.existsSync(saved))
  const journalFile = join(mutex, 'release.json')
  const broken = structuredClone(interrupted)
  broken.moves.unshift({ ...broken.moves[0], name: '../unexpected' })
  fs.writeFileSync(journalFile, JSON.stringify(broken))
  assert.notEqual(cli('update').status, 0)
  assert(fs.existsSync(saved))
  fs.writeFileSync(journalFile, JSON.stringify(interrupted))
  fs.appendFileSync(live, ' user edit')
  assert.notEqual(cli('update').status, 0)
  assert.match(fs.readFileSync(live, 'utf8'), /user edit/)
  assert(fs.existsSync(saved))
  fs.writeFileSync(live, partialLock)
  assert.equal(JSON.parse(ok('update', '--json')).recovered, true)
  restored()
  const committed = launch('committed')
  await waitFor(() => fs.existsSync(join(home, 'committed')))
  committed.child.kill('SIGKILL')
  await committed.done
  const indexWorker = fs.readFileSync(join(home, 'committed'), 'utf8')
  go('committed')
  await waitFor(() => !fs.existsSync(join(mutex, 'worker-' + indexWorker)))
  assert.equal(JSON.parse(ok('update', '--json')).recovered, true)
  assert(!fs.existsSync(mutex))
  assert.match(fs.readFileSync(guide, 'utf8'), /old index/)
  assert.equal(fs.readFileSync(dashboard, 'utf8').trim(), 'release two')
  assert.equal(fs.readFileSync(join(pkg,skill),'utf8'), 'release two')
  assert(!fs.existsSync(join(global,skill.slice(5))))
  assert.deepEqual(fs.readdirSync(join(cwd, '.studio')), [])
  if (process.platform === 'darwin') {
    assert.match(fs.readFileSync(script, 'utf8'), /--window/)
    assert.doesNotMatch(fs.readFileSync(script, 'utf8'), /old launcher/)
    ok('app', 'uninstall')
  }
  const plugin = () => JSON.parse(fs.readFileSync(stored()))
  ok('update')
  assert.equal(plugin().version, '1.0.0')
  assert.match(ok('update', '--all', '--dry-run'), /write/)
  assert.equal(plugin().version, '1.0.0')
  assert.notEqual(cli('update', '--all').status, 0)
  assert.equal(plugin().version, '1.0.0')
  const updated = JSON.parse(ok('update', '--all', '--yes', '--json'))
  assert.equal(updated.committed, '2.0.0')
  assert(updated.extensions.some(row=>row.id==='demo' && row.version==='2.0.0'))
  assert.equal(plugin().version, '2.0.0')
  assert(!fs.existsSync(script))

  // Program update can share the user directory with unrelated user state.
  fs.renameSync(global, join(home, 'previous-environment'))
  fs.mkdirSync(join(global, 'keys'), { recursive: true })
  fs.writeFileSync(join(global, 'keys/fixture'), 'untouched')
  ok('update')
  assert.equal(fs.readFileSync(join(global, 'keys/fixture'), 'utf8'), 'untouched')
  assert.equal(fs.readFileSync(dashboard, 'utf8').trim(), 'release two')
  assert(!fs.existsSync(join(global, '.updating')))
})

test('third-party batch skips removed, local and pinned members and continues after failure', async () => {
  const calls = []
  const entries = ['demo', 'deploy', 'removed', 'pinned', 'docs'].map((id) => ({
    type: 'plugin',
    id,
    source: 'npm',
    localBuild: id === 'deploy',
    removed: id === 'removed',
  }))
  entries.push({ type: 'plugin', id: 'layout', source: 'builtin' })
  const env = {
    load: () => ({ entries, toolkits: { kit: { id: 'kit', members: [entries[3]] } } }),
    manage: async (type, action, id, flags) => {
      calls.push([type, action, id, flags['dry-run']])
      if (id === 'demo') throw Error('fixture failure')
    },
  }
  assert.equal(await updateExtensions(env, {}, true), true)
  assert.deepEqual(calls, [
    ['toolkit', 'update', 'kit', true],
    ['plugin', 'update', 'demo', true],
    ['plugin', 'update', 'docs', true],
  ])
})
