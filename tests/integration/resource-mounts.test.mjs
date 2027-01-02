import zh from '../fixtures/languages/zh-CN/resources.json' with { type: 'json' }
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { resourceUri, logicalPath, resolveReference } from '../../packages/contracts/links.mjs'
import { mounts } from '../../packages/services/resource-mounts.mjs'
import { grantServer } from '../../packages/services/server-consent.mjs'
import { prepare } from '../../packages/cli/workspace.mjs'
import { mountProvider } from '../../packages/services/mount-worker.mjs'
import { filesystem } from '../../packages/services/files.mjs'

test('Literal bang, encoded names, mount boundaries and fragments remain distinct', () => {
  const chain = ['/' + zh.language + '!/a.ftp', '/repo.github', '/docs/guide.md']
  const base = resourceUri(chain)
  assert.match(base, /%21/)
  assert.deepEqual(logicalPath(base), chain)
  assert.deepEqual(resolveReference(base, '../aaa.md#Intro'), {
    uri: resourceUri([...chain.slice(0, -1), '/aaa.md']),
    fragment: 'Intro',
  })
  assert.equal(
    resolveReference(base, '/logo.png').uri,
    resourceUri([...chain.slice(0, -1), '/logo.png']),
  )
  assert.throws(() => resolveReference(base, '../../escape'))
  for (const bad of ['../bad', '%2E%2E/x', 'a%2Fb', 'a%5Cb'])
    assert.throws(() => logicalPath('studio://resource/a!/' + bad))
})

function temp(t) {
  const path = mkdtempSync(join(tmpdir(), 'studio-mount-'))
  t.after(() => rmSync(path, { recursive: true, force: true }))
  return path
}

test('Two independent provider workers compose with the real local filesystem and document registry', async (t) => {
  const root = temp(t)
  const previous = process.env.HOME
  process.env.HOME = root
  t.after(() => { process.env.HOME = previous })
  const local = join(root, 'remote.mockftp')
  mkdirSync(local)
  writeFileSync(join(local, 'config.json'), JSON.stringify({ version: 1, name: 'ftp' }))
  writeFileSync(join(local, 'aaa.md'), 'local')
  const plugins = Object.values(JSON.parse(readFileSync('dist/catalog.json'))).map((p) => ({
    ...p,
    active: true,
  }))
  const files = filesystem({ root })
  const defs = [
    {
      id: 'ftpfixture',
      extension: '.mockftp',
      data: {
        '/repo.mockgit': null,
        '/repo.mockgit/config.json': '{"version":1,"name":"git"}',
        '/loop.mockftp': null,
        '/loop.mockftp/config.json': '{"version":1,"name":"ftp"}',
      },
    },
    {
      id: 'gitfixture',
      extension: '.mockgit',
      data: {
        '/aaa.md': '[Doc](./book.mx)',
        '/book.mx': null,
        '/book.mx/en.md': '# English',
        '/book.mx/zh-CN.md': '# ' + zh.language,
        '/readonly.md': 'data',
        '/locked': null,
        '/locked/note.md': 'inside',
        '/blocked': null,
        '/blocked/repo.mockgit': null,
        '/blocked/repo.mockgit/config.json': '{"version":1,"name":"hidden"}',
      },
    },
  ]
  const nodes = await Promise.all(defs.map(async ({ id, extension, data }) => {
    const folder = join(root, id)
    mkdirSync(folder)
    const studio = {
      id, type: 'plugin', apiVersion: 1, permissions: ['read', 'write', 'system.native.run'],
      mount: { extension, search:id==='ftpfixture'?'traverse':'delegate', entry: id + '.mjs', version: 1, config: 'config.json' },
    }
    writeFileSync(join(folder, 'package.json'), JSON.stringify({name:id, version:'1.0.0', studio}))
    writeFileSync(join(folder, id + '.mjs'), 'const data=' + JSON.stringify(data) + ';\n' + workerCode)
    const source = await prepare({...studio, root, folder})
    t.after(source.disposeBuild)
    assert.throws(() => mountProvider(source), /Server grant required/)
    grantServer(source)
    return mountProvider(source)
  }))
  const signal = new AbortController().signal
  await assert.rejects(nodes[0].mount({ signal, config: { crash: true }, sourceUri: 'mock' }), /disconnected|Inactive provider/i)
  const controller = new AbortController()
  const isolated = await nodes[0].mount({ signal: controller.signal, config: {name:'abort'}, sourceUri:'mock' })
  controller.abort()
  await assert.rejects(isolated.list('/'), /PROVIDER_UNAVAILABLE/)
  const manager = mounts({ root, files, providers: () => nodes, plugins: () => plugins, idle: 10000 })
  t.after(() => manager.close())
  const entry = await manager.localItem(files.entry(local))
  assert.equal(entry.mountUri, resourceUri([local, '/']))
  const repo = (await manager.call(entry.mountUri, 'list')).find((i) => i.name === 'repo.mockgit')
  assert(repo.mountUri)
  const read = (path) => manager.call(repo.mountUri + path, 'read')
  assert.equal((await read('readonly.md')).editableText, false)
  assert.equal((await read('locked/note.md')).editableText, false)
  assert.equal((await manager.call(repo.mountUri + 'locked', 'list'))[0].readOnly, true)
  await assert.rejects(
    manager.call(repo.mountUri + 'locked/note.md', 'write', { text: 'changed', revision: '1' }),
    /READ_ONLY/,
  )
  await assert.rejects(manager.call(repo.mountUri + 'blocked/repo.mockgit!/', 'list'), /NOT_FOUND/)
  const {searchResources}=await import('../../packages/services/resource-search.mjs')
  const search=(query,options={})=>searchResources({files,root,mounted:manager,identify:i=>i},query,{details:true,...options})
  assert.deepEqual((await search('aaa.md')).items.map(i=>i.path),[repo.mountUri+'aaa.md'])
  assert.equal((await search('Doc',{scope:repo.mountUri,content:true})).items[0].location.column,2)
  assert.equal((await search('escape')).items.length,0)
  const original = await read('aaa.md')
  assert.equal(original.text, '[Doc](./book.mx)')
  assert.equal((await manager.call(repo.mountUri + 'book.mx', 'stat')).projectType, 'multilingual:mx')
  assert.equal((await read('book.mx/en.md')).text, '# English')
  await manager.call(repo.mountUri + 'aaa.md', 'write', { text: 'changed', revision: original.revision })
  assert.equal((await read('aaa.md')).text, 'changed')
  await assert.rejects(
    manager.call(repo.mountUri + 'aaa.md', 'write', { text: 'lost', revision: original.revision }),
    /VERSION_CONFLICT/,
  )
  await assert.rejects(
    manager.call(repo.mountUri + 'readonly.md', 'write', { text: 'lost', revision: '1' }),
    /READ_ONLY/,
  )
  await assert.rejects(manager.call(entry.mountUri + 'loop.mockftp!/', 'list'), /MOUNT_CYCLE/)
  const removed = nodes.pop()
  writeFileSync(join(removed.row.path, removed.row.meta.mount.entry), 'throw Error("altered")')
  await assert.rejects(removed.mount({ signal, config: { name: 'test' }, sourceUri:'mock' }), /Server package changed/)
  await assert.rejects(read('aaa.md'), /PROVIDER_UNAVAILABLE/)
  assert.equal(files.read(join(local, 'aaa.md')).text, 'local')
})
const workerCode = `export async function mount({config}){
 if(process.pid === ${process.pid}) throw Error('Must run out of process')
 if(config.crash) process.exit(1)
 let version=1
 return {identity:config.name,
  search(path,{query}){return query==='escape'?['../secret']:['aaa.md']},
  list(path){const prefix=path==='/'?'/':path+'/'
   return Object.keys(data).filter(k=>k.startsWith(prefix)&&!k.slice(prefix.length).includes('/')).map(k=>({name:k.slice(prefix.length),dir:data[k]===null,readOnly:k==='/readonly.md'||k==='/locked',blocked:k==='/blocked'}))},
  read(path){return {text:data[path],revision:String(version)}},
  write(path,text,{revision}){if(revision!==String(version))throw Error('VERSION_CONFLICT');data[path]=text;version++}
 }
}`

test('An inactive mount is released and local lookalikes remain directories', async (t) => {
  const root = temp(t)
  const path = join(root, 'empty.mock')
  mkdirSync(path)
  const files = filesystem({ root })
  let closed = 0
  const providers = [
    {
      id: 'sample',
      extension: '.mock',
      config: 'connection.json',
      version: 1,
      mount: () => ({
        identity: 'x',
        dispose() {
          closed++
        },
        list: () => [],
      }),
    },
  ]
  const m = mounts({ root, files, plugins: () => [], providers: () => providers, idle: 30 })
  t.after(() => m.close())
  assert(!(await m.localItem(files.entry(path))).mountUri)
  writeFileSync(join(path, 'connection.json'), '{"version":1}')
  const item = await m.localItem(files.entry(path))
  await m.call(item.mountUri, 'list')
  await wait(100)
  assert.equal(closed, 1)
  await m.call(item.mountUri, 'list')
  providers.pop()
  m.reconcile()
  await wait(0)
  assert.equal(closed, 2)
  await assert.rejects(m.call(item.mountUri, 'list'), /PROVIDER_UNAVAILABLE/)
})
