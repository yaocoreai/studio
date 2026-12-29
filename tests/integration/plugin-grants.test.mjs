import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { vault } from '../../plugins/privacy/server/vault.mjs'
import { validateDescriptors } from '../../packages/contracts/descriptors.mjs'

test('Installation grants expire, cannot cross domains, and protect private entries across rotation', (t) => {
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-grants-'))
  const root = join(home, 'work')
  fs.mkdirSync(root)
  let time = Date.now()
  let service = vault({ keyBase: home, root, now: () => time })
  t.after(() => {
    service.lock()
    fs.rmSync(home, { recursive: true, force: true })
  })
  const password = 'fictional-vault-test'
  let { token } = service.run({ action: 'create', password, local: true })
  const a = {
    id: 'test',
    namespace: 'global-test',
    generation: '1',
    authorizations: [],
    permissions: [
      'privacy.authorize.run',
      'privacy.encrypt.run',
      'privacy.decrypt.run',
      'privacy.secrets.read',
      'privacy.secrets.write',
    ],
    consumes: [
      'prepare-grant',
      'approve-grant',
      'encrypt',
      'decrypt',
      'secret-set',
      'secret-has',
      'secret-remove',
    ].map((k) => 'privacy.' + k),
  }
  const b = { ...a, namespace: 'local-test' }
  const call = (id, args, owner = a) => service.access.invoke(id, args, owner)
  const prepare = (scope, owner = a, mode = 'once') =>
    call('prepare-grant', { scope, mode, minutes: mode === 'timed' ? 1 : 0 }, owner)
  const approve = (scope, owner = a, mode = 'once') =>
    service.access.manage({
      action: 'grantDecision',
      ticket: prepare(scope, owner, mode),
      token,
      confirmed: true,
    })
  const data = Buffer.from('fictional-private-data').toString('base64')
  assert.throws(() => call('encrypt', { data }), /DENIED/)
  assert.throws(() => prepare('encrypt', { ...a, permissions: [] }), /DENIED/)
  assert.throws(() => prepare('decrypt', { ...a, consumes: [] }), /DENIED/)
  assert.throws(() => prepare('undeclared'), /DENIED/)
  const ticket = prepare('encrypt')
  assert.throws(() =>
    service.access.manage({ action: 'grantDecision', ticket, confirmed: true, token: 'bad' }),
  )
  assert.throws(() =>
    service.access.manage({ action: 'grantDecision', ticket, confirmed: true, token }),
  )
  approve('encrypt')
  assert.throws(() => call('encrypt', { data }, b), /DENIED/)
  assert.throws(
    () => call('encrypt', { data }, { ...a, permissions: ['privacy.authorize.run'] }),
    /DENIED/,
  )
  assert.throws(() => call('encrypt', { data }, { ...a, consumes: [] }), /DENIED/)
  const sealed = call('encrypt', { data })
  assert.throws(() => call('encrypt', { data }), /DENIED/)
  approve('encrypt', b)
  call('encrypt', { data }, b)
  approve('decrypt', b)
  assert.throws(() => call('decrypt', { data: sealed }, b))
  approve('decrypt', a, 'timed')
  assert.equal(call('decrypt', { data: sealed }), data)
  const damaged = Buffer.from(sealed, 'base64')
  damaged[13] ^= 1
  assert.throws(() => call('decrypt', { data: damaged.toString('base64') }))
  time += 60000
  assert.throws(() => call('decrypt', { data: sealed }), /DENIED/)
  approve('secret-set', a, 'session')
  const key = 'api-key',
    value = 'fictional-credential-only'
  const revision = call('secret-set', { key, value, revision: '' })
  assert.throws(() => call('secret-set', { key, value, revision: '' }), /CONFLICT/)
  approve('secret-has', b)
  assert.deepEqual(call('secret-has', { key }, b), { exists: false, revision: '' })
  approve('secret-remove', b)
  assert.throws(() => call('secret-remove', { key, revision }, b), /CONFLICT/)
  assert(!JSON.stringify(service.access.manage({ action: 'grantList', token })).includes(value))
  assert(!fs.readFileSync(join(home, '.studio/privacy/vault/vault.sqlite')).includes(value))
  assert.deepEqual(fs.readdirSync(root), [])
  service.access.reconcile([{ id: a.id, generation: '2' }])
  assert(!call('grant-status', { scope: 'secret-set' }))
  approve('decrypt', a, 'session')
  service.lock()
  assert.throws(() => call('decrypt', { data: sealed }), /DENIED/)
  const destination = join(home, '.studio/privacy/rotated')
  const keys = fs
    .readdirSync(join(home, '.studio/keys'))
    .map((file) => JSON.parse(fs.readFileSync(join(home, '.studio/keys', file))))
  const daily = keys.find((k) => k.kind === 'home')
  const recovery = keys.find((k) => k.kind === 'recovery')
  service.rotate({
    destination,
    password,
    next: password + '-new',
    daily,
    recovery,
    factor: recovery,
  })
  const next = join(home, 'next')
  fs.cpSync(destination, join(next, '.studio/privacy/vault'), { recursive: true })
  service = vault({ keyBase: next, root })
  token = service.run({ action: 'unlock', password: password + '-new', factor: daily }).token
  approve('decrypt')
  assert.equal(call('decrypt', { data: sealed }), data)
  approve('secret-has')
  assert.deepEqual(call('secret-has', { key }), { exists: true, revision })
  approve('secret-remove')
  const [{ handle }] = service.access.manage({ action: 'grantList', token }).grants
  const renewal = prepare('secret-remove')
  assert(service.access.manage({ action: 'grantRevoke', token, handle }))
  assert.throws(
    () =>
      service.access.manage({ action: 'grantDecision', ticket: renewal, token, confirmed: true }),
    /DENIED/,
  )
  approve('secret-remove')
  assert(!service.access.manage({ action: 'grantRevoke', token, handle }))
  assert(call('grant-status', { scope: 'secret-remove' }))
  service.access.manage({ action: 'grantClear', token })
  service.lock()
  const waiting = prepare('decrypt')
  service.lock()
  assert.throws(() => service.access.manage({ action: 'grantPreview', ticket: waiting }), /DENIED/)
  assert.throws(() => call('secret-remove', { key, revision }), /DENIED/)
})

test('Custom authorization declarations require unique identifiers and safe titles', () => {
  const validate = (...authorizations) => validateDescriptors({ contributes: { authorizations } })
  const item = { id: 'export', title: 'Export' }
  validate(item)
  assert.throws(() => validate(item, item))
  assert.throws(() => validate({ ...item, title: 'Export\nOther' }))
})

test('HTTPS credentials stay inside the approved installation and expire on vault lock', async t => {
  const home=fs.mkdtempSync(join(fs.realpathSync(tmpdir()),'studio-bearer-'))
  const root=join(home,'work')
  fs.mkdirSync(root)
  let time=Date.now()
  const service=vault({keyBase:home,root,now:()=>time})
  t.after(()=>{service.lock();fs.rmSync(home,{recursive:true,force:true})})
  const {token}=service.run({action:'create',password:'fictional-authorization',local:true})
  const owner={id:'tester',namespace:'local-test',generation:1,source:'Project',
    permissions:['write','privacy.authorize.run','privacy.bearer.run'],
    consumes:['privacy.prepare-bearer','privacy.approve-grant','privacy.request-bearer']}
  const base='https://api.example/v1/'
  const issue=()=>service.access.invoke('prepare-bearer',{base},owner)
  const credential='fictional-only-credential'
  const read=(caller=owner,address=base)=>service.access.invoke('request-bearer',{base:address,method:'GET',address:'https://other.example/',body:''},caller)
  assert.throws(()=>read(),/DENIED/)
  const approve=()=>{
    const ticket=issue()
    assert.equal(service.access.manage({action:'grantPreview',ticket}).title,base)
    service.access.manage({action:'grantDecision',ticket,confirmed:true,token,credential})
  }
  approve()
  assert.ok(!JSON.stringify(service.access.manage({action:'grantList',token})).includes(credential))
  await assert.rejects(read(),/INVALID_INPUT/)
  assert.throws(()=>read({...owner,generation:2}),/DENIED/)
  assert.throws(()=>read({...owner,namespace:'other'}),/DENIED/)
  assert.throws(()=>read(owner,'https://other.example/'),/DENIED/)
  const upload={...owner,consumes:['privacy.prepare-transfer','privacy.request-transfer','privacy.approve-grant']}
  const send=()=>service.access.invoke('request-transfer',{base,address:base,method:'PUT',body:JSON.stringify({upload:'file',chunk:'YQ==',last:false,offset:0})},upload)
  assert.throws(()=>send(),/DENIED/)
  assert.throws(()=>service.access.invoke('prepare-transfer',{base},owner),/DENIED/)
  const ticket=service.access.invoke('prepare-transfer',{base},upload)
  service.access.manage({action:'grantDecision',ticket,confirmed:true,token})
  assert.equal((await send()).status,202)
  time+=16*60000
  assert.throws(()=>read(),/DENIED/)
  assert.throws(()=>send(),/DENIED/)
  service.lock()
  assert.throws(()=>read())
})
