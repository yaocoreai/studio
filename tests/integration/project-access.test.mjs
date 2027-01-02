import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import {
  projectList,
  exportTexts,
  verifyProjectEntry,
} from '../../packages/services/project-list.mjs'
import { sendBearer } from '../../plugins/privacy/server/bearer.mjs'

test('isolated tree access validates ownership, path segments and listing permissions', () => {
  const base = 'studio://example/tmp/Demo.site'
  const args = {
    base,
    uri: base + '/pages',
    folder: 'pages',
    plugin: { active: true, id: 'example', permissions: ['read'], services: ['list'] },
    projectAt: (path) => ({ hostedTree: path === '/tmp/Demo.site', projectType: 'example:site' }),
    files: {
      list: (path) =>
        path.endsWith('pages')
          ? [
              { name: 'entry', dir: true, hidden: 'other' },
              { name: 'private', guarded: true },
            ]
          : [
              { name: 'pages', dir: true },
              { name: 'link', dir: true, blocked: true },
            ],
    },
  }
  assert.deepEqual(projectList(args), [{ name: 'entry', dir: true }])
  for (const patch of [
    { folder: '../pages' },
    { folder: 'link' },
    { folder: '/pages' },
    { uri: base + 'x' },
    { base: base + '%2f..' },
    { projectAt: () => ({ hostedTree: true, projectType: 'other:site' }) },
    ...[{ active: false }, { services: [] }, { permissions: [] }].map((value) => ({
      plugin: { ...args.plugin, ...value },
    })),
  ])
    assert.throws(() => projectList({ ...args, ...patch }))
})

test('approved JSON transport pins TLS destination and rejects redirects, local addresses and credential echoes', async () => {
  const base = 'https://api.example/v1/'
  const token = 'fictional-test-only'
  const input = { address: base + 'record', method: 'GET', body: '' }
  let calls = 0
  const run = (
    patch = {},
    ip = '93.184.216.34',
    status = 200,
    data = { ok: true },
    validate = () => {},
  ) =>
    sendBearer(base, token, { ...input, ...patch }, validate, {
      lookup: async () => ({ address: ip }),
      request(url, options, respond) {
        calls++
        assert.equal(url.host, 'api.example')
        assert.equal(options.headers.authorization, 'Bearer ' + token)
        if (options.method === 'DELETE')
          assert.equal(options.headers['content-length'], String(Buffer.byteLength(patch.body)))
        options.lookup(null, null, (_, address) => assert.equal(address, ip))
        const req = new EventEmitter()
        req.end = () => {
          const res = new EventEmitter()
          res.statusCode = status
          res.destroy = () => {}
          res.complete = true
          res.headers = {
            'content-type': Buffer.isBuffer(data) ? 'application/octet-stream' : 'application/json',
          }
          respond(res)
          res.emit('data', Buffer.isBuffer(data) ? data : Buffer.from(JSON.stringify(data)))
          res.emit('end')
        }
        return req
      },
    })
  for (const address of [
    'https://other.example/v1/record',
    base + '../x',
    base + '%2fredirect',
    base + 'x#y',
  ])
    await assert.rejects(run({ address }))
  for (const ip of ['127.0.0.1', '169.254.169.254', '192.168.1.1', '100.64.0.1', '::1'])
    await assert.rejects(run({}, ip))
  await assert.rejects(run({ method: 'PUT' }))
  assert.equal(calls, 0)
  assert.deepEqual(await run(), { status: 200, text: '{"ok":true}' })
  assert.equal((await run({ method: 'DELETE', body: JSON.stringify({ name: 'é' }) })).status, 200)
  await assert.rejects(run({}, undefined, 302))
  await assert.rejects(run({}, undefined, 200, { echo: token }))
  const binary = { method: 'GET_BINARY' }
  const image = Buffer.from([0, 255, 128, 1])
  assert.equal((await run(binary, undefined, 200, image)).text, image.toString('base64'))
  await assert.rejects(run(binary))
  await assert.rejects(run(binary, undefined, 200, Buffer.alloc(8 * 1024 * 1024 + 1)))
  let checks = 0
  await assert.rejects(
    run(binary, undefined, 200, image, () => {
      if (++checks > 1) throw Error('revoked')
    }),
  )
  assert.equal(checks, 2)
  await assert.rejects(run(binary, undefined, 200, Buffer.from(token)))
  await assert.rejects(run(binary, undefined, 206, image))
  await assert.rejects(run({ ...binary, body: '{}' }))
  let active = true
  await assert.rejects(
    run({}, undefined, 200, {}, () => {
      assert.ok(active)
      active = false
    }),
  )
})

test('native text batches stop on protected content or an export transformation', () => {
  const files = {
    read: (path) => ({
      text: path,
      revision: '1',
      editableText: path !== 'locked',
      protectedFields: path === 'masked',
    }),
    filter: (slot, path, bytes) => (path === 'filtered' ? Buffer.from('other') : bytes),
  }
  assert.deepEqual(exportTexts(files, ['ok']), [{ text: 'ok', revision: '1' }])
  for (const invalid of ['locked', 'masked', 'filtered', null])
    assert.throws(() => exportTexts(files, ['ok', invalid]))
  assert.throws(() => exportTexts(files, Array(65).fill('ok')))
  assert.throws(() =>
    exportTexts({ ...files, read: () => ({ editableText: true, text: 'x'.repeat(1048577) }) }, [
      'large',
    ]),
  )
})

test('Transfer grants pin public hosts, join ordered parts and never send bearer credentials', async () => {
  const base = 'https://objects.example/'
  const grant = { transfer: true }
  const sent = []
  const run = (
    patch = {},
    address = base + 'image?signature=demo',
    ip = '93.184.216.34',
    method = 'PUT',
  ) =>
    sendBearer(
      base,
      grant,
      {
        address,
        method,
        body: JSON.stringify({
          upload: 'id',
          offset: 0,
          last: true,
          headers: {},
          chunk: 'YQ==',
          ...patch,
        }),
      },
      () => {},
      {
        lookup: async () => ({ address: ip }),
        request(url, options, respond) {
          assert.equal(options.headers.authorization, undefined)
          assert.equal(options.headers.cookie, undefined)
          const req = new EventEmitter()
          req.end = (data) => {
            sent.push(String(data))
            const res = new EventEmitter()
            res.statusCode = 200
            res.headers = { etag: 'abc' }
            respond(res)
            if (method === 'POST') res.emit('data', Buffer.from('{}'))
            res.emit('end')
          }
          return req
        },
      },
    )
  assert.equal((await run({ last: false })).status, 202)
  await assert.rejects(run({ offset: 2 }))
  await assert.rejects(run({ offset: 1 }, base + 'other'))
  await assert.rejects(run({ offset: 1, upload: 'other' }))
  assert.equal((await run({ offset: 1, chunk: 'Yg==' })).text, '{"etag":"abc"}')
  await assert.rejects(run({ offset: 1 }))
  for (const name of ['authorization', 'cookie', 'host', 'content-length', 'transfer-encoding'])
    await assert.rejects(run({ headers: { [name]: 'x' } }))
  await assert.rejects(run({}, 'https://outside.example/'))
  await assert.rejects(run({}, undefined, '127.0.0.1'))
  await assert.rejects(run({}, undefined, undefined, 'DELETE'))
  assert.deepEqual(sent, ['ab'])
  await run({}, undefined, undefined, 'POST')
  assert.equal(sent.length, 2)
})

test('project verification binds a direct descriptor to its active owner and revision', () => {
  const base = 'studio://example/tmp/Demo.site'
  const plugin = { active: true, id: 'example', permissions: ['read'], services: ['list', 'read'] }
  const name = 'config.json'
  let reads = 0
  const args = {
    base,
    uri: base + '/items',
    name,
    revision: 'v1',
    plugin,
    projectAt: () => ({ hostedTree: true, projectType: 'example:site' }),
    files: {
      list: () => [
        { name },
        { name: 'guarded', guarded: true },
        { name: 'blocked', blocked: true },
      ],
      read(path) {
        reads++
        assert.equal(path, '/tmp/Demo.site/config.json')
        return { editableText: true, revision: 'v1' }
      },
    },
  }
  for (const override of [
    { name: '../config.json' },
    { name: 'blocked' },
    { name: 'guarded' },
    { plugin: { ...plugin, permissions: [] } },
    { plugin: { ...plugin, active: false } },
    { projectAt: () => ({ hostedTree: true, projectType: 'other:site' }) },
  ])
    assert.throws(() => verifyProjectEntry({ ...args, ...override }))
  assert.equal(reads, 0)
  assert.throws(() => verifyProjectEntry({ ...args, revision: 'v0' }), /VERSION_CONFLICT/)
  assert.equal(verifyProjectEntry(args), true)
})

test('nested server invocation requires provider opt-in and a verified resource channel', async () => {
  const { publicAPI } = await import('../../packages/services/public-api.mjs')
  const caller = { id: 'example', active: true, consumes: ['provider.send'] }
  const owner = {
    id: 'provider',
    active: true,
    provides: [{ id: 'send', runtime: 'server', command: 'send', effect: 'read' }],
  }
  let calls = 0
  function invoke(channel, resource = true, readonly = false) {
    const provider = {
      active: true,
      execute: (_, payload, context) => context.invoke(resource ? { resource: true } : undefined),
    }
    const api = publicAPI({
      files: {},
      snapshot: () => ({ plugins: [caller, owner], config: {}, state: {} }),
      modules: new Map([['provider', provider]]),
      verify() {},
      readonly,
      invoke: () => ++calls,
    })
    return api.call(caller, { id: 'provider.send' }, undefined, true, channel)
  }
  await assert.rejects(invoke(undefined), /UNAVAILABLE/)
  await assert.rejects(invoke('other'), /UNAVAILABLE/)
  await assert.rejects(invoke('cli', false), /UNAVAILABLE/)
  await assert.rejects(invoke('mcp', true, true), /UNAVAILABLE/)
  assert.equal(await invoke('cli'), 1)
})

test('project text aliases use the requested path, filtered saves and live draft guards', async () => {
  const { projectText } = await import('../../packages/services/project-list.mjs')
  const base = 'studio://example/tmp/Demo.site'
  let writes = 0
  const args = {
    base,
    uri: base + '/folder/source.ts',
    operation: 'write',
    plugin: {
      active: true,
      id: 'example',
      permissions: ['read', 'write'],
      services: ['list', 'read', 'save'],
    },
    projectAt: () => ({ hostedTree: true, projectType: 'example:site' }),
    payload: { revision: 'v1', text: 'next' },
    hasDraft: () => false,
    files: {
      list: (path) =>
        path.endsWith('/folder')
          ? [{ name: 'source.ts' }, { name: 'hidden', guarded: true }]
          : [{ name: 'folder', dir: true }],
      read: () => ({ text: 'initial', revision: 'v1', editableText: true }),
      save(value, options) {
        writes++
        assert.deepEqual(value, {
          path: '/tmp/Demo.site/folder/source.ts',
          revision: 'v1',
          text: 'next',
        })
        assert.equal(options.requireUnchangedText, true)
        return { revision: 'v2' }
      },
    },
  }
  for (const patch of [
    { readonly: true },
    { hasDraft: () => true },
    { payload: { revision: 'old' } },
    { uri: base + '/folder/hidden' },
    { uri: base + '/folder/%2e%2e/source.ts' },
    { plugin: { ...args.plugin, permissions: ['read'] } },
  ])
    assert.throws(() => projectText({ ...args, ...patch }))
  assert.equal(writes, 0)
  assert.equal(projectText({ ...args, operation: 'read' }).text, 'initial')
  assert.equal(projectText(args).revision, 'v2')
  const missing = { ...args, uri: base + '/folder/new.json', create: true,
    payload: { revision: 'new', text: '{}' }, files: { ...args.files,
      save(value, options) {
        assert.deepEqual(value, { path: '/tmp/Demo.site/folder/new.json', text: '{}' })
        assert.equal(options.requireUnchangedText, true)
        return { revision: 'created' }
      },
    },
  }
  assert.equal(projectText({ ...missing, operation: 'read' }), null)
  assert.equal(projectText(missing).revision, 'created')
  for (const patch of [{ create: false }, { readonly: true }, { hasDraft: () => true },
    { uri: args.uri }, { uri: base + '/folder/hidden' }, { payload: args.payload }])
    assert.throws(() => projectText({ ...missing, ...patch }))

})

test('project binary aliases bind the exact file, permissions, filters and revision', async () => {
  const { projectBinary } = await import('../../packages/services/project-list.mjs')
  const base = 'studio://example/tmp/Demo.site'
  let saved = Buffer.from([0, 255])
  const files = {
    list: () => [{ name: 'image.png', dir: false }],
    snapshot(path) {
      assert.equal(path, '/tmp/Demo.site/image.png')
      return {
        bytes: saved,
        revision: 'one',
        replace(value) {
          saved = value
        },
      }
    },
    filter: (_, path, value) => value,
  }
  const args = {
    base,
    uri: base + '/image.png',
    files,
    operation: 'write',
    plugin: {
      id: 'example',
      active: true,
      services: ['read', 'save', 'download', 'upload', 'list'],
      permissions: ['read', 'write'],
    },
    projectAt: () => ({ hostedTree: true, projectType: 'example:test' }),
    payload: { text: 'AQID', encoding: 'base64' },
    save: { expected: 'one' },
    hasDraft: () => false,
  }
  assert.equal(projectBinary({ ...args, operation: 'read', save: undefined }).base64, 'AP8=')
  for (const patch of [
    { readonly: true },
    { hasDraft: () => true },
    { operation: 'read' },
    { uri: base + '/../image.png' },
    { save: { expected: 'other' } },
    { payload: { encoding: 'base64', text: '!!' } },
    { plugin: { ...args.plugin, services: ['list', 'read', 'save'] } },
    { files: { ...files, list: () => [{ name: 'image.png', guarded: true }] } },
    ...['file.beforeExport', 'file.beforeWrite', 'file.afterRead'].map((slot) => ({
      files: { ...files, filter: (op, path, value) => (op === slot ? Buffer.alloc(0) : value) },
    })),
  ])
    assert.throws(() => projectBinary({ ...args, ...patch }))
  assert.deepEqual(saved, Buffer.from([0, 255]))
  projectBinary(args)
  assert.deepEqual(saved, Buffer.from([1, 2, 3]))
})
