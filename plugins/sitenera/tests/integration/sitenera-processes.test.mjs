import { devSource } from '../../../../tests/fixtures/sitenera-dev.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { processSessions } from '../../../../tools/sitenera/processes.mjs'
import { projectModel } from '../../../../tools/sitenera/project.mjs'

const local = { version: 3, name: 'Local', service: { mode: 'local' }, admin: { mode: 'local' } }
function fixture(t, config = local) {
  const root = fs.mkdtempSync(join(tmpdir(), 'sitenera-run-'))
  const project = 'Local.sitenera',
    session = randomUUID()
  const put = devSource(root, project)
  const runner = processSessions()
  const read = (path) => ({
    text: path.endsWith('/project.json')
      ? JSON.stringify(config)
      : fs.readFileSync(resolve(root, path), 'utf8'),
    revision: 'one',
  })
  const ctx = {
    root,
    signal: new AbortController().signal,
    resources: { read, exportTexts: (paths) => paths.map(read), checkWrites() {} },
  }
  t.after(async () => {
    await runner.dispose()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const call = (operation, role = 'web', extra = {}) =>
    runner.call({ session, project, revision: 'one', role, operation, ...extra }, ctx)
  const ready = async (role) => {
    for (let n = 0; n < 100; n++) {
      const row = (await call('status'))[role]
      if (row.state === 'running') return row
      assert.notEqual(row.state, 'failed', JSON.stringify(row))
      await delay(100)
    }
    assert.fail('startup timeout')
  }
  return { ctx, call, ready, put, source: join(root, project, 'source') }
}
test('standalone owns Web + Service together, Admin independently, and releases both', async (t) => {
  assert.equal(projectModel(local).mode, 'static')
  const { call, ready, put } = fixture(t)
  await assert.rejects(call('review', 'admin'), /service/)
  const migration = await call('review', 'database')
  await assert.rejects(call('start', 'web', migration), /stale/)
  put('database/migrations/002.sql', 'SELECT 2;')
  await assert.rejects(call('start', 'database', migration), /stale/)
  await call('start', 'database', await call('review', 'database'))
  for (let i = 0; i < 100 && (await call('status')).database.state === 'starting'; i++)
    await delay(50)
  assert.equal((await call('status')).database.state, 'ready')
  const plan = await call('review')
  put('apps/edit.ts', '// local edit')
  await assert.rejects(call('start', 'web', plan), /stale/)
  const approved = await call('review')
  await call('start', 'web', approved)
  const web = await ready('web')
  assert.equal(web.installation, 'uninstalled')
  assert.equal(web.migrated, true)
  const setup = {
    siteName: 'Fiction',
    account: 'editor',
    name: 'Editor',
    defaultLocale: 'en',
    defaultCurrency: 'USD',
    password: 'Fictional09',
  }
  await assert.rejects(call('install', 'web', { setup: { ...setup, password: 'bad' } }), /setup/)
  await call('install', 'web', { setup })
  assert.equal((await call('refresh')).web.installation, 'installed')
  await assert.rejects(call('install', 'web', { setup }), /service/)
  assert.doesNotMatch(JSON.stringify(await call('status')), /Fictional09/)
  await assert.rejects(call('review', 'database'), /busy/)
  assert.match(web.logs.join(), /EACCES/)
  assert.doesNotMatch(web.logs.join(), /SECRET_TEST/)
  await call('start', 'admin', await call('review', 'admin'))
  const admin = await ready('admin')
  assert.equal(await (await fetch(admin.url)).text(), web.url)
  await call('restart', 'web', approved)
  await ready('web')
  assert.equal((await call('status')).admin.state, 'running')
  await call('stop', 'web')
  const rows = await call('status')
  assert.equal(rows.web.state, 'stopped')
  assert.equal(rows.admin.state, 'stopped')
  await call('close')
  assert.deepEqual(await call('status'), {})
})
test('remote connections never launch standalone and require explicit local Admin', async (t) => {
  const config = { version: 3, service: { url: 'https://cms.example.org', siteId: 'demo' } }
  const { call, ctx, ready } = fixture(t, config)
  for (const role of ['web', 'database', 'admin', 'other'])
    await assert.rejects(call('review', role), /disabled/)
  config.admin = { mode: 'local' }
  const plan = await call('review', 'admin')
  ctx.resources.checkWrites = () => {
    throw Error('denied')
  }
  await assert.rejects(call('start', 'admin', plan), /denied/)
  ctx.resources.checkWrites = () => {}
  await call('start', 'admin', plan)
  await ready('admin')
  assert.equal(await (await fetch((await call('status')).admin.url)).text(), config.service.url)
  ctx.resources.read = () => ({ revision: 'two' })
  await assert.rejects(call('status'), /stale/)
})

test('concurrent standalone projects keep independent ports, data and lifetimes', async (t) => {
  const first = fixture(t),
    second = fixture(t)
  const launch = async (f) => {
    await f.call('start', 'web', await f.call('review'))
    const web = await f.ready('web')
    await f.call('start', 'admin', await f.call('review', 'admin'))
    return [web.url, (await f.ready('admin')).url]
  }
  const [a, b] = await Promise.all([launch(first), launch(second)])
  assert.equal(new Set([...a, ...b]).size, 4)
  for (const [web, admin] of [a, b]) assert.equal(await (await fetch(admin)).text(), web)
  await first.call('install', 'web', {
    setup: {
      siteName: 'Fiction',
      account: 'editor',
      name: 'Editor',
      defaultLocale: 'en',
      defaultCurrency: 'USD',
      password: 'Fictional09',
    },
  })
  assert.equal((await first.call('refresh')).web.installation, 'installed')
  assert.equal((await second.call('refresh')).web.installation, 'uninstalled')
  await second.call('restart', 'web', await second.call('review'))
  await second.ready('web')
  assert.equal((await first.call('refresh')).web.installation, 'installed')
  await second.call('close')
  assert.equal(await (await fetch(a[0])).text(), 'web')
  await assert.rejects(fetch(b[0]))
  await first.call('close')
})

test('changed or missing standalone settings invalidate approval without exposing values', async (t) => {
  const { call, put, source } = fixture(t)
  const plan = await call('review')
  put('.env.standalone.local', 'APP_NAME=fictional')
  await assert.rejects(call('start', 'web', plan), /stale/)
  fs.renameSync(join(source, '.env.standalone'), join(source, 'unused'))
  await assert.rejects(call('review'), /environment/)
  fs.symlinkSync('unused', join(source, '.env.standalone'))
  await assert.rejects(call('review'), /environment/)
})
test('a revoked write grant prevents launch even after a successful review', async (t) => {
  const { ctx, call } = fixture(t)
  const plan = await call('review')
  let count = 0
  ctx.resources.checkWrites = () => {
    if (++count === 2) throw Error('denied')
  }
  await assert.rejects(call('start', 'web', plan), /denied/)
  assert.deepEqual(await call('status'), {})
})
test('service rechecks discard stale installation state and stop orphaned Admin after exit', async (t) => {
  const { put, call, ready } = fixture(t)
  put(
    'apps/web.mjs',
    `
 import fs from 'node:fs'
 import {createServer} from 'node:http'
 createServer((req,res)=>{
 const state=fs.readFileSync('fixture.txt','utf8')
 if(state==='exit')process.exit(1)
 if(state==='offline')return res.writeHead(503).end()
 res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({data:{ops:false,installed:state==='yes'}}))
 }).listen(Number(process.env.PORT),'127.0.0.1')
 `,
  )
  put('fixture.txt', 'yes')
  await call('start', 'web', await call('review'))
  assert.equal((await ready('web')).installation, 'installed')
  await call('start', 'admin', await call('review', 'admin'))
  await ready('admin')
  put('fixture.txt', 'offline')
  assert.equal((await call('refresh')).web.installation, undefined)
  put('fixture.txt', 'no')
  assert.equal((await call('refresh')).web.installation, 'uninstalled')
  put('fixture.txt', 'exit')
  await call('refresh')
  for (let n = 0; n < 100 && (await call('status')).admin.state !== 'stopped'; n++) await delay(50)
  const rows = await call('status')
  assert.equal(rows.admin.state, 'stopped')
  assert.equal(rows.web.state, 'failed')
})
test('concurrent database initialization has one owner', async (t) => {
  const { call, put } = fixture(t)
  put(
    'apps/sitenera/scripts/dev/suite.ts',
    `
 export const loadSuiteEnvFile=()=>({})
 export const buildSuitePlan=()=>({processes:[]})
 export const bootstrapLocalDatabase=()=>new Promise(resolve=>setTimeout(resolve,400))
 `,
  )
  const plan = await call('review', 'database')
  const results = await Promise.allSettled([
    call('start', 'database', plan),
    call('start', 'database', { ...plan, session: randomUUID() }),
  ])
  assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1)
  assert.match(results.find((x) => x.status === 'rejected').reason.message, /busy|occupied/)
})
