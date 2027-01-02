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
  assert.equal(json('extension','deploy','journal','--local','--dry-run').id,'journal')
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
  const address='studio://file'+join(root,'example.txt')
  assert.equal(json('file','read',address,'-p',String(port)).text,'first line\nsecond line')
  const readable=run('file','read',address,'-p',String(port))
  assert.match(readable,/Text\n\s+first line\n\s+second line/)
  assert.equal(json('status','-p',String(port)).port,port)
  lines.close()
})
