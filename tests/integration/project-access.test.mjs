import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { projectList, exportTexts } from '../../packages/services/project-list.mjs'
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
        if (options.method === 'DELETE') assert.equal(options.headers['content-length'], String(Buffer.byteLength(patch.body)))
        options.lookup(null, null, (_, address) => assert.equal(address, ip))
        const req = new EventEmitter()
        req.end = () => {
          const res = new EventEmitter()
          res.statusCode = status
          respond(res)
          res.emit('data', Buffer.from(JSON.stringify(data)))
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
  assert.equal((await run({method:'DELETE',body:JSON.stringify({name:'é'})})).status,200)
  await assert.rejects(run({}, undefined, 302))
  await assert.rejects(run({}, undefined, 200, { echo: token }))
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
  const grant = {transfer:true}
  const sent = []
  const run = (patch={},address=base+'image?signature=demo',ip='93.184.216.34',method='PUT') =>
    sendBearer(base,grant,{address,method,body:JSON.stringify({upload:'id',offset:0,last:true,headers:{},chunk:'YQ==',...patch})},()=>{},{
      lookup:async()=>({address:ip}),
      request(url,options,respond){
        assert.equal(options.headers.authorization,undefined)
        assert.equal(options.headers.cookie,undefined)
        const req=new EventEmitter()
        req.end=data=>{
          sent.push(String(data))
          const res=new EventEmitter()
          res.statusCode=200
          res.headers={etag:'abc'}
          respond(res)
          if(method==='POST')res.emit('data',Buffer.from('{}'))
          res.emit('end')
        }
        return req
      }
    })
  assert.equal((await run({last:false})).status,202)
  await assert.rejects(run({offset:2}))
  await assert.rejects(run({offset:1},base+'other'))
  await assert.rejects(run({offset:1,upload:'other'}))
  assert.equal((await run({offset:1,chunk:'Yg=='})).text,'{"etag":"abc"}')
  await assert.rejects(run({offset:1}))
  for(const name of ['authorization','cookie','host','content-length','transfer-encoding'])
    await assert.rejects(run({headers:{[name]:'x'}}))
  await assert.rejects(run({},'https://outside.example/'))
  await assert.rejects(run({},undefined,'127.0.0.1'))
  await assert.rejects(run({},undefined,undefined,'DELETE'))
  assert.deepEqual(sent,['ab'])
  await run({},undefined,undefined,'POST')
  assert.equal(sent.length,2)
})
