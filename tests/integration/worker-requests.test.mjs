import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { compileArtifact, manifest } from '../../packages/cli/artifact.mjs'
import { environment } from '../../packages/services/environment.mjs'
import { grantServer, workerConsent } from '../../packages/services/server-consent.mjs'
import { serverWorker } from '../../packages/services/server-worker.mjs'
import { serve } from '../../packages/server/index.mjs'
import { connect } from '../fixtures/plugin-rpc.mjs'

async function fixture(t) {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'worker-'))
  const before = process.env.HOME
  process.env.HOME = temp
  t.after(() => {
    process.env.HOME = before
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const root = join(temp, 'project'),
    path = join(temp, 'artifact'),
    dir = join(temp, 'package')
  for (const folder of [root, path, dir]) fs.mkdirSync(folder)
  const provides = [
    'read',
    'stage',
    'forbidden',
    'cancel',
    'task',
    'project',
    'lease',
    'deny-lease',
  ].map((command) => ({
    id: command,
    command,
    visibility: 'private',
    effect: ['stage', 'lease'].includes(command) ? 'write' : 'read',
    input: { type: 'object' },
    output: { type: 'string' },
  }))
  const studio = {
    type: 'plugin',
    id: 'sample',
    apiVersion: 1,
    runtime: 'server',
    server: { entry: 'server.mjs' },
    viewBundle: 'view.js',
    entry: 'index.ts',
    adapter: 'dom',
    permissions: ['system.native.run', 'read', 'write'],
    services: ['resource'],
    consumes: [{ contract: 'service.lease', version: 1 }],
    provides,
    contributes: {
      slots: [
        {
          slot: 'resource.views',
          id: 'text',
          render: true,
          match: { dir: false, extensions: ['.sample'] },
        },
      ],
    },
  }
  fs.writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ name: 'studio-sample', version: '1.0.0', studio }),
  )
  fs.writeFileSync(
    join(dir, 'index.ts'),
    "export default [{slot:'resource.views', id:'text', view(){}}]",
  )
  fs.writeFileSync(
    join(dir, 'server.mjs'),
    `
    import { check } from '@studio/sdk/server'
    /** @type {import('@studio/sdk/server').ActivateWorker} */
    export function activate() {
      return { async execute({command}, ctx) {
        check(ctx.root, 'Missing root')
        if(command === 'read') {
          const { read } = ctx.resources
          return (await read('note.sample')).text
        }
        if(command === 'lease' || command === 'deny-lease') {
          const dep = {contract:'service.lease', version:1}
          const session = '7f15d81e-6257-4268-8903-bf1b52942110'
          const routes = [{name:'site', path:'/', port:45001, publicHost:false}]
          try {
            const [origin] = await ctx.services.call(dep, {session, active:[], routes})
            await ctx.services.call(dep, {session, active:[], release:true})
            return origin.url
          } catch(error) { return error.message }
        }
        if(command === 'task') {
          await ctx.tasks.start('example', process.execPath, ['-e','setInterval(()=>{},1000)'])
          return JSON.stringify([process.pid, ctx.tasks.list()])
        }
        if(command === 'project') {
          try { await ctx.project.list('unowned') } catch(e) { return e.message }
        }
        try {
          const [item] = await ctx.resources.savedBytes(['note.sample'], {signal:ctx.signal})
          const entry = {path:'note.sample',revision:item.revision,stamp:item.stamp}
          check(await ctx.resources.verifySaved([entry]), 'changed')
          check(!await ctx.resources.verifySaved([{...entry,revision:'stale'}]), 'accepted stale revision')
          return item.base64
        } catch(e) { return ctx.signal.aborted ? 'cancelled' : e.message }
      }}
    }
  `,
  )
  const { meta, hash } = await compileArtifact(dir, path, manifest(dir))
  const row = {
    meta,
    hash,
    path,
    id: meta.id,
    version: meta.version,
    source: 'npm',
    active: true,
    type: 'plugin',
    packageName: 'studio-sample',
    permissions: meta.permissions,
    runtime: meta.runtime,
  }
  const source = { row }
  fs.writeFileSync(join(root, 'note.sample'), 'hello')
  return { row, source, opts: { root, home: join(temp, '.studio'), workspaceSources: [source] } }
}

test('an independent view and worker use scoped resources without bundled project providers', async (t) => {
  const { source, row, opts } = await fixture(t)
  const dir = fs.realpathSync('examples/npm/harbor')
  const path = join(opts.home, 'harbor')
  fs.mkdirSync(path, { recursive: true })
  const { meta, hash } = await compileArtifact(dir, path, manifest(dir))
  const proxy = {
    row: {
      ...row,
      meta,
      path,
      hash,
      id: meta.id,
      version: meta.version,
      permissions: meta.permissions,
      packageName: 'studio-demo-harbor',
    },
  }
  opts.workspaceSources.push(proxy)
  grantServer(proxy)
  const env = environment(opts)
  for (const id of ['git', 'sitenera', 'proxy']) env.toggle('plugin', id, false)
  await assert.rejects(serve(opts, env, 0, true), /Server grant required/)
  grantServer(source)
  await assert.rejects(serve({ ...opts, readonly: true }, env, 0, true), /Server grant required/)
  const app = await serve(opts, env, 0, true)
  t.after(() => {
    app.server.closeAllConnections()
    app.server.close()
  })
  const token = (await (await fetch(app.url)).text()).match(/name="studio" content="([^"]+)"/)[1]
  const {
    value: { plugins },
  } = await (
    await fetch(app.url + '/api', {
      method: 'POST',
      headers: { origin: app.url, 'x-studio': token },
      body: JSON.stringify({ op: 'bootstrap' }),
    })
  ).json()
  const api = await connect(app, plugins, 'sample')
  const call = (name) => api('callService', { id: 'sample.' + name, payload: {}, controlled: true })
  assert.equal(await call('read'), 'hello')
  assert.equal(await call('stage'), Buffer.from('hello').toString('base64'))
  assert.equal(await call('forbidden'), 'PERMISSION_DENIED')
  assert.equal(await call('project'), 'PERMISSION_DENIED')
  assert.equal(await call('deny-lease'), 'PERMISSION_DENIED')
  const origin = await call('lease')
  assert.match(new URL(origin).hostname, /^web-[a-f0-9]{24}\.localhost$/)
  assert.equal(await call('lease'), origin)
  await assert.rejects(api('workerTrust', { id: 'sample', action: 'inspect' }), /PERMISSION_DENIED/)
  const consent = workerConsent(row, opts.root)
  const { binding } = consent.inspect()
  assert.throws(() => consent.change('revoke', 'stale'), /PERMISSION_DENIED/)
  consent.change('revoke', binding)
  await assert.rejects(call('read'), /WORKER_AUTHORIZATION_REQUIRED/)
  assert.equal(workerConsent(row, opts.root).allowed(), false)
  assert.equal(workerConsent(row, opts.root + '-other').allowed(), true)
  const marker = join(process.env.HOME, '.studio', 'trust', 'blocked-workers', binding)
  fs.unlinkSync(marker)
  fs.symlinkSync(import.meta.filename, marker)
  assert.throws(() => consent.change('restore', binding), /PERMISSION_DENIED/)
  assert.equal(consent.allowed(), false)
  consent.change('revoke', binding)
  consent.change('restore', binding)
  assert.equal(await call('read'), 'hello')
})

test('a controlled worker request survives long reads, cancels callbacks and retires with its tasks', async (t) => {
  const { row, opts } = await fixture(t)
  const worker = serverWorker(row, { root: opts.root })
  await worker.host.bind({})
  t.after(() => worker.host.close())
  const [pid, tasks] = JSON.parse(await worker.request({ command: 'task' }))
  assert.notEqual(pid, process.pid)
  assert.deepEqual(tasks, ['example'])
  const controller = new AbortController()
  const started = Promise.withResolvers()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const result = worker.request(
    { command: 'cancel' },
    ({ signal }) => {
      started.resolve()
      return new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(Error('ABORTED')), { once: true }),
      )
    },
    controller.signal,
  )
  await started.promise
  t.mock.timers.tick(3600000)
  controller.abort()
  assert.equal(await result, 'cancelled')
  t.mock.timers.reset()
  worker.host.close()
  for (let i = 0; i < 50; i++) {
    try {
      process.kill(-pid, 0)
    } catch {
      break
    }
    await sleep(30)
  }
  assert.throws(() => process.kill(-pid, 0))
  fs.appendFileSync(join(row.path, 'server.mjs'), ' ')
  await worker.host.bind({})
  await assert.rejects(worker.request({ command: 'read' }), /Server package changed/)
})
