import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'

const cli = resolve('packages/cli/index.mjs')

test('CLI defaults to human-readable English and explicit JSON remains machine-readable', async (t) => {
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-output-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const root = join(home, 'work')
  fs.mkdirSync(root)
  fs.mkdirSync(join(home, '.studio'))
  fs.writeFileSync(join(home, '.studio/config.json'), JSON.stringify({ language: 'zh-CN' }))
  const env = { ...process.env, HOME: home, npm_config_cache: join(home, 'npm-cache') }
  const options = { cwd:root, env, encoding:'utf8', stdio:'pipe' }
  const run = (...args) => execFileSync(process.execPath,[cli,...args],options)
  const json = (...args) => JSON.parse(run(...args,'--json'))
  assert.match(run('status'), /^Studio · Workbench status\n/)
  assert.equal(json('status').running,false)
  assert.match(run('extension','list'), /^Studio · Extension list\n/)
  assert(json('extension','list').some(row=>row.id==='canvas'))
  assert.match(run('extension','info','canvas'), /Description:/)
  assert.equal(json('extension','info','canvas').id,'canvas')
  assert.match(run('doctor','--security'), /Requests|Review|Security|Summary/)
  assert(json('doctor','--security').summary)
  assert.match(run('docs','slots'), /^Studio · Developer interfaces/)
  assert(Array.isArray(json('docs','slots')))
  assert.equal(json('extension','skill','studio'),run('extension','skill','studio'))
  assert.equal(json('docs','types'),run('docs','types'))
  assert.equal(json('--version').version,run('--version').trim())
  assert.match(json('--help'), /--json/)
  assert.match(run('extension','create','vendor', '--standalone'), /^Studio · Extension created/)
  const built=json('extension','build','vendor')
  assert.equal(built.id,'vendor')
  assert.equal(json('extension','verify','vendor').hash,built.hash)
  const pkg=json('extension','pack','vendor').file
  assert(fs.existsSync(pkg))
  const created=json('extension','create','journal','--local','--dry-run')
  assert.equal(created.id,'journal')
  assert(!fs.existsSync(created.source))
  run('extension','create','journal','--local')
  assert.match(run('extension','deploy','journal','--local','--dry-run'), /^Studio · Extension deployment/)
  const plan = json('extension','deploy','journal','--local','--dry-run')
  assert.equal(plan.id,'journal')
  assert.equal(plan.missingBuildModules, undefined)
  assert.equal(json('extension','build',created.source).id, 'journal')
  assert(!fs.existsSync(join(created.source,'node_modules')))
  assert.throws(() => run('extension','deploy','journal','--local','--json'), /--yes/)
  const rejected=spawnSync(process.execPath,[cli,'extension','info','missing','--json'],options)
  assert.notEqual(rejected.status,0)
  assert.equal(rejected.stdout,'')
  assert.match(JSON.parse(rejected.stderr).error,/Unknown extension/)
  assert.doesNotMatch(rejected.stderr, /\p{Script=Han}/u)
  if(process.platform==='darwin') {
    assert.match(run('launcher','status'), /^Studio · App status/)
    assert.equal(json('launcher','status').installed,false)
  }
  fs.writeFileSync(join(root,'example.txt'),'first line\nsecond line')
  const server=spawn(process.execPath,[cli,root,'--no-open','-p','0','--json'],{cwd:root,env,stdio:['ignore','pipe','pipe']})
  const exited=once(server,'exit')
  t.after(async()=>{if(server.exitCode===null) server.kill();await exited})
  const lines=createInterface({input:server.stdout})
  const line=await once(lines,'line')
  const {port,url}=JSON.parse(line[0])
  assert.equal(new URL(url).port,String(port))
  const probe = join(home, 'blocked.mjs')
  fs.writeFileSync(probe, "globalThis.fetch = async () => { throw new TypeError('fetch failed', {cause:{code:'EPERM'}}) }")
  const blocked = JSON.parse(execFileSync(process.execPath,
    ['--import',probe,cli,'status','--json'],options))
  assert.equal(blocked.running,null)
  assert.equal(blocked.status,'unverified')
  assert.deepEqual(blocked.candidateUrls,[url])
  assert(!('url' in blocked) && !('key' in blocked))
  const launch = JSON.parse(execFileSync(process.execPath,
    ['--import',probe,cli,'.','--no-open','--json'],options))
  assert.deepEqual(launch,blocked)
  const unrelated = JSON.parse(execFileSync(process.execPath,
    ['--import',probe,cli,'status','--json'],{...options,cwd:home}))
  assert.equal(unrelated.status,'offline')
  const address='studio://file'+join(root,'example.txt')
  assert.equal(json('file','read',address,'-p',String(port)).text,'first line\nsecond line')
  const readable=run('file','read',address,'-p',String(port))
  assert.match(readable,/Text\n\s+first line\n\s+second line/)
  assert.equal(json('status','-p',String(port)).port,port)
  lines.close()
})

test('Workspace URLs open in the system browser only on explicit request', async (t) => {
  const { default: processes } = await import('node:child_process')
  const { syncBuiltinESMExports } = await import('node:module')
  const { main } = await import('../../packages/cli/main.mjs')
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-browser-'))
  const root = join(home, 'workspace')
  fs.mkdirSync(root)
  const previous = process.env.HOME
  process.env.HOME = home
  const urls = []
  const spawnProcess = processes.spawn
  const opener = { darwin: 'open', win32: 'explorer' }[process.platform] ?? 'xdg-open'
  const mock = t.mock.method(processes, 'spawn', (command, args, options) => {
    if (command !== opener) return spawnProcess(command, args, options)
    urls.push(args[0])
    return { on() { return this }, unref() {} }
  })
  syncBuiltinESMExports()
  t.after(() => {
    mock.mock.restore()
    syncBuiltinESMExports()
    if (previous === undefined) delete process.env.HOME
    else process.env.HOME = previous
    fs.rmSync(home, { recursive: true, force: true })
  })
  await assert.rejects(main([root, '--open', '--no-open']), /mutually exclusive/)
  await assert.rejects(main(['status', '--open']), /workspace path/)
  for (const flags of [[], ['--open']]) {
    const app = await main([root, '-p', '0', ...flags])
    try {
      assert.deepEqual(urls.splice(0), flags.length ? [app.url] : [])
      const target = [root, '-p', String(app.server.address().port)]
      assert((await main(target)).live)
      assert((await main([...target, '--no-open'])).live)
      assert.deepEqual(urls, [])
      assert((await main([...target, '--open'])).live)
      assert.deepEqual(urls.splice(0), [app.url])
    } finally {
      const closed = once(app.server, 'close')
      app.server.close()
      app.server.closeAllConnections()
      await closed
    }
  }
})
