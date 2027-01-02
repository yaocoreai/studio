import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
test('core and DOM adapters have no React graph and clean up exactly once', async (t) => {
  const bundle = await build({
    entryPoints: ['packages/sdk/core.ts', 'packages/sdk/dom.ts'],
    bundle: true,
    format: 'esm',
    outdir: 'out',
    write: false,
    metafile: true,
  })
  for (const file of Object.keys(bundle.metafile.inputs)) assert.doesNotMatch(file, /react|\.tsx$/i)
  globalThis.document = new EventTarget()
  globalThis.window = new EventTarget()
  t.after(() => {
    delete globalThis.window
    delete globalThis.document
  })
  const { mountView, openPreviewChannel } = await import('../../dist/plugin-sdk/dom.js')
  const frame = Object.assign(new EventTarget(), {
    src: 'https://app.invalid/document',
    hasAttribute: () => false,
    contentWindow: {
      postMessage(topic, origin, [port]) {
        assert.equal(origin, 'https://app.invalid')
        const pair = new MessageChannel()
        pair.port1.onmessage = e => {
          assert.equal(e.data, 'image')
          pair.port1.postMessage('open')
          pair.port1.close()
        }
        port.postMessage('ready', [pair.port2])
        port.close()
      },
    },
  })
  for (const origin of [undefined, '*', 'null', 'https://app.invalid/path'])
    assert.throws(() => openPreviewChannel(frame, () => {}, {origin}), /INVALID_ORIGIN/)
  const {promise,resolve} = Promise.withResolvers()
  const channel = openPreviewChannel(frame, (event, signal, response) => {
    assert.equal(event.data, 'ready')
    response.send('image', value => resolve({value, signal}))
  }, {origin:'https://app.invalid'})
  const reply = await promise
  assert.equal(reply.value, 'open')
  assert(!reply.signal.aborted)
  frame.dispatchEvent(new Event('load'))
  assert(reply.signal.aborted)
  channel.close()
  const log = []
  let context
  const view = mountView(
    {
      replaceChildren() {
        log.push('clear')
      },
    },
    {
      mount(el, c) {
        context = c
        return {
          resume() {
            log.push('resume')
          },
          suspend() {
            log.push('suspend')
          },
          update(p) {
            log.push(p.value)
          },
          dispose() {
            log.push('dispose')
          },
        }
      },
    },
    {},
    {},
  )
  view.update({ value: 2 }, {})
  window.dispatchEvent(new Event('pagehide'))
  window.dispatchEvent(new Event('pageshow'))
  view.dispose()
  view.dispose()
  view.update({ value: 3 }, {})
  assert.equal(context.signal.aborted, true)
  assert.equal(context.props.value, 2)
  assert.deepEqual(log, ['resume', 2, 'suspend', 'resume', 'suspend', 'dispose', 'clear'])
})

test('server workers require explicit execution approval metadata and owned routes', async () => {
  const { valid } = await import('../../packages/contracts/index.mjs')
  const { packageMeta } = await import('../../packages/contracts/package.mjs')
  const { readFileSync } = await import('node:fs')
  const meta = packageMeta(JSON.parse(readFileSync('examples/npm/harbor/package.json')))
  assert.doesNotThrow(() => valid(meta, 'plugin'))
  for (const patch of [
    { permissions: ['read'] },
    { host: 'other.js' },
    { mount: {} },
    { cli: {} },
    ...[
      { entry: '../bad.mjs' },
      { endpoint: '/api' },
      { endpoint: '/harbor', uploadHeader: 'x-studio', uploadLimit: 42 },
      { endpoint: '/harbor', requestLimit: -1 },
      { exports: ['service.list', 'service.list'] },
      { cli: [{ usage: 'bad --help' }] },
    ].map((server) => ({ server: { ...meta.server, ...server } })),
  ]) {
    assert.throws(() => valid({ ...meta, ...patch }, 'plugin'))
  }
  const sdk = JSON.parse(readFileSync('dist/reference.json')).sdk
  for (const [name, path] of [
    ['call', '@studio/sdk'],
    ['mountView', '@studio/sdk/dom'],
    ['WorkerRequestContext', '@studio/sdk/server'],
    ['ActivateWorker', '@studio/sdk/server'],
    ['useStudio', '@studio/sdk/react'],
    ['embedRuntimeScript', '@studio/sdk/server'],
    ['useEmbedRuntime', '@studio/sdk/react'],
    ['installEmbedRuntime', '@studio/sdk/react'],
    ['getEmbedRuntime', '@studio/sdk/react'],
  ])
    assert.equal(sdk.find((r) => r.name === name)?.module, path)
})

test('DOM scaffold typechecks and builds with no installed UI peers', async (t) => {
  const fs = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join, resolve } = await import('node:path')
  const { execFileSync } = await import('node:child_process')
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'sdk-dom-'))
  t.after(() => fs.rmSync(home, { force: true, recursive: true }))
  const options = { cwd: home, env: { ...process.env, HOME: home }, encoding: 'utf8' }
  const cli = (...args) =>
    execFileSync(
      process.execPath,
      [resolve('packages/cli/index.mjs'), 'extension', ...args],
      options,
    )
  const created = JSON.parse(cli('create','daily','--tab','--json'))
  assert.equal(created.source,join(home,'daily'))
  const tab = JSON.parse(fs.readFileSync(join(created.source,'package.json'))).studio
  assert.deepEqual(tab.contributes.slots.map(row=>row.slot),['layout.navigation','layout.content'])
  assert.deepEqual(tab.permissions ?? [],[])
  assert.throws(()=>cli('create','conflict','--tab','--project'))
  assert(!fs.existsSync(join(home,'conflict')))
  execFileSync(process.execPath,[resolve('node_modules/typescript/bin/tsc'),'--noEmit','-p',created.source],options)
  cli('build','daily')
  assert(!fs.existsSync(join(created.source,'node_modules')))
  cli('create', 'sample', '--dom')
  const root = join(home, 'sample')
  const pkg = JSON.parse(fs.readFileSync(join(root, 'package.json')))
  assert.deepEqual(Object.keys(pkg.devDependencies), ['typescript'])
  const types = execFileSync(
    process.execPath,
    [resolve('node_modules/typescript/bin/tsc'), '--noEmit', '--listFiles', '-p', root],
    options,
  )
  assert.doesNotMatch(types, /react|index\.tsx/i)
  cli('build', 'sample')
  assert(!fs.existsSync(join(root, 'node_modules')))
  assert.doesNotMatch(
    fs.readFileSync(join(root, 'build/view.js'), 'utf8'),
    /ReactDOM|react\.element|jsx-runtime/,
  )
})

test('worker preserves caller identity, upload limits and endpoint callback lifetime', async (t) => {
  const fs = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { serverWorker } = await import('../../packages/services/server-worker.mjs')
  const { digest } = await import('../../packages/services/extension-store.mjs')
  const path = fs.mkdtempSync(join(tmpdir(), 'sdk-worker-'))
  fs.writeFileSync(
    join(path, 'worker.mjs'),
    `
 export function activate(){
   let saved,owners
   return {
    reconcile(rows){owners=rows.map(r=>r.id)},
    invoke(cmd,payload,caller){return cmd==='late'?saved('example.echo',{},1):{caller,owners}},
    handle(files,body,upload,call){saved=call;return call('example.echo',{upload,body:body.toString()},1)}
   }
 }`,
  )
  const server = {
    entry: 'worker.mjs',
    endpoint: '/demo',
    requestLimit: 8192,
    uploadHeader: 'x-demo',
    uploadLimit: 65536,
  }
  const provider = serverWorker(
    { path, id: 'demo', hash: digest(path), meta: { server, provides: [{ runtime: 'server' }] } },
    { root: path },
  )
  t.after(() => {
    provider.host.close()
    fs.rmSync(path, { force: true, recursive: true })
  })
  provider.reconcile([{ id: 'alpha', generation: '1' }])
  await provider.host.bind({})
  assert.equal(provider.requestLimit, 8192)
  assert.equal(provider.uploadHeader, 'x-demo')
  assert.equal(provider.uploadLimit, 65536)
  assert.deepEqual(await provider.invoke('check', {}, { id: 'viewer' }), {
    caller: { id: 'viewer' },
    owners: ['alpha'],
  })
  const result = await provider.handle({}, Buffer.from('payload'), 'asset', (...args) => args)
  assert.deepEqual(result, ['example.echo', { upload: 'asset', body: 'payload' }, 1])
  await assert.rejects(provider.invoke('late'), /Expired endpoint request/)
})
