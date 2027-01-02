import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import {
  prepareRuntime,
  preview,
  build,
  deploy,
  edge,
  validateSnapshot,
} from '../../../../tools/sitenera/pipeline.mjs'

import { fixture } from '../../../../tests/fixtures/sitenera.mjs'
const service = 'https://service.example'
test('CMS version covers published payloads, and Pages requires a matching release target', async (t) => {
  const { snapshot, stage } = fixture(t)
  assert.notEqual(validateSnapshot(snapshot).version, snapshot.version)
  snapshot.pages[0].payload.entry.fields.title = 'stale'
  assert.throws(() => validateSnapshot(snapshot), /mismatch/)
  assert.throws(() => edge('http://localhost'))
  const account = 'a'.repeat(32),
    project = 'north',
    branch = 'review'
  const options = { account, project, branch, confirm: account + '/north/review' }
  const previous = process.env.CLOUDFLARE_API_TOKEN
  process.env.CLOUDFLARE_API_TOKEN = 'mock'
  t.after(() => {
    if (previous === undefined) delete process.env.CLOUDFLARE_API_TOKEN
    else process.env.CLOUDFLARE_API_TOKEN = previous
  })
  await assert.rejects(deploy(stage, stage, stage, { ...options, branch: 'main' }))
  assert.equal(
    await deploy(stage, stage, stage, options, async (_, args, { env }) => {
      assert.deepEqual(args.slice(1), [
        'pages',
        'deploy',
        stage,
        '--project-name',
        'north',
        '--branch',
        'review',
      ])
      assert.equal(env.CLOUDFLARE_ACCOUNT_ID, account)
      return { stdout: 'https://demo.north.pages.dev' }
    }),
    'https://demo.north.pages.dev',
  )
})
const webunit = process.env.STUDIO_TEST_WEBUNIT
test('WebUnit SSR, updated Astro template and production SSG', { skip: !webunit }, async (t) => {
  const { stage, snapshot, sources } = fixture(t)
  const cms = validateSnapshot(snapshot)
  const tool = prepareRuntime(webunit, stage)
  const { freePort } = await import('../../../../tools/sitenera/runtime.mjs')
  const port = await freePort()
  sources['assets/pixel.png'] = { base64: 'AP8A' }
  sources['public/old.woff2'] = { base64: 'AQID' }
  const asset = (name) => fetch('http://127.0.0.1:' + port + '/' + name)
  const mock=join(stage,'mock-service.mjs')
  writeFileSync(mock, `
    const original=globalThis.fetch
    globalThis.fetch=async(input,options)=>{
      if(String(input).startsWith('https://service.example/'))return Response.json({
        url:String(input),body:await new Response(options.body).text(),
        auth:options.headers.has('authorization'),cookie:options.headers.has('cookie')
      })
      return original(input,options)
    }
  `)
  tool.env.NODE_OPTIONS='--import='+mock
  const server = preview(stage, tool, 'linen', sources, cms, port, service)
  delete tool.env.NODE_OPTIONS
  async function page(expected) {
    for (let attempt = 0; attempt < 70; attempt++) {
      const response = await fetch('http://127.0.0.1:' + port + '/').catch(() => null)
      if (response && (await response.text()).includes(expected) && response.ok) return
      if (server.child.exitCode !== null) break
      await wait(250)
    }
    assert.fail(expected)
  }
  const key = 'templates/page/render.astro'
  const changed = { ...sources, [key]: sources[key].replace('NORTH WORKS', 'UPDATED TITLE') }
  try {
    // Start the page assertion budget only after Astro has bound the requested port.
    await server.waitForStartup()
    await page('NORTH WORKS')
    const html = await (await asset('')).text()
    const header = sources[key].indexOf('<header')
    assert(html.includes('data-studio-src="' + key + ':' + header + ':'))
    assert(html.includes('sitenera.locate'))
    const bindingOf = (tag, markup = html) => {
      const match = markup.match(new RegExp('<' + tag + ' [^>]*data-studio-src="[^"]+:(\\d+):(\\d+)"'))
      return server.selection(
        { tag, start: Number(match[1]), end: Number(match[2]), path: key, route: '/', instance: 0 },
        'studio://sitenera/tmp/Test.sitenera',
      ).binding
    }
    assert.equal(bindingOf('h1').field, 'title')
    assert.equal(bindingOf('p').field, 'description')
    assert.equal(bindingOf('header').kind, 'theme')
    assert.equal(bindingOf('article').literal, undefined)
    const response=await fetch('http://127.0.0.1:'+port+'/_/public/forms?site=x',{
      method:'POST',body:'demo',headers:{authorization:'Bearer fake',cookie:'mock=value'}
    })
    assert.deepEqual(await response.json(),{url:service+'/_/public/forms?site=x',body:'demo',auth:false,cookie:false})
    assert.equal((await asset('_/public/%252e%252e/private')).status,403)
    assert(server.logs.some(line=>line.includes('SSR start')))

    assert.deepEqual(
      Buffer.from(await (await asset('assets/pixel.png')).arrayBuffer()),
      Buffer.from([0, 255, 0]),
    )
    delete changed['public/old.woff2']
    changed['assets/pixel.png'] = { base64: 'AP8B' }
    server.update(changed)
    await page('UPDATED TITLE')
    assert.deepEqual(
      Buffer.from(await (await asset('assets/pixel.png')).arrayBuffer()),
      Buffer.from([0, 255, 1]),
    )
    assert.equal((await asset('old.woff2')).status, 404)
    const newer = structuredClone(cms)
    newer.version = 'second'
    newer.pages[0].payload.entry.fields.title = 'UPDATED CMS TITLE'
    server.update(changed, newer)
    await page('UPDATED CMS TITLE')
    const extra =
      '<aside>{title} {description}</aside><em>{title.toUpperCase()}</em><img src="/assets/pixel.png" alt={description} /><figure style="background-image:url(/assets/pixel.png)"></figure><footer style={`background-image:url(${description})`}></footer><nav style={{backgroundImage:`url(${title})`}}></nav><section style={{backgroundImage:"url(/assets/pixel.png)"}}></section>'
    server.update(
      { ...changed, [key]: changed[key].replace('</article>', extra + '</article>') },
      newer,
    )
    await page('<aside ')
    const updated = await (await asset('')).text()
    assert.equal(bindingOf('aside', updated).kind, 'ambiguous')
    assert.equal(bindingOf('em', updated).kind, 'ambiguous')
    assert.equal(bindingOf('img', updated).target, 'src')
    assert.equal(bindingOf('img', updated).storage, 'theme')
    assert(bindingOf('img', updated).assetUri.endsWith('/assets/pixel.png'))
    assert.equal(bindingOf('figure', updated).target, 'background-image')
    assert.equal(bindingOf('footer', updated).field, 'description')
    assert.equal(bindingOf('footer', updated).storage, 'cms')
    assert.equal(bindingOf('nav', updated).field, 'title')
    assert.equal(bindingOf('section', updated).storage, 'theme')
    const withAsset = structuredClone(newer)
    withAsset.version = 'typed'
    withAsset.pages[0].payload.entry.fields.hero = { reference: 'asset.image', id: 'photo' }
    withAsset.pages[0].payload.refs.asset.image = [{ id: 'photo', url: '/assets/pixel.png' }]
    const template = changed[key]
      .replace(
        'const { payload }',
        'import {assetUrl,findAsset} from "@sitenera/runtime/theme/refs.ts"\nconst { payload }',
      )
      .replace(
        '<header',
        '<img src={assetUrl(findAsset(payload,payload.entry.fields.hero))} alt="typed" /><header',
      )
    server.update({ ...changed, [key]: template }, withAsset)
    await page('alt="typed"')
    const typed = bindingOf('img', await (await asset('')).text())
    assert.equal(typed.reference, 'asset.image')
    assert.equal(typed.field, 'hero')
  } finally {
    await server.stop()
  }
  const out = mkdtempSync(join(stage, 'result-'))
  const dist = await build(out, prepareRuntime(webunit, out), 'linen', changed, cms, service)
  assert.equal(readFileSync(join(dist, 'assets/pixel.png')).toString('base64'), 'AP8B')
  const output = readFileSync(join(dist, 'index.html'), 'utf8')
  assert.match(output, /UPDATED TITLE/)
  assert.doesNotMatch(output, /data-studio-src|sitenera\.locate/)
})

test('Pages forwards public form and analytics requests to the fixed Service origin only', async (t) => {
  const { default: worker } = await import(
    'data:text/javascript;base64,' + Buffer.from(edge(service)).toString('base64')
  )
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (request, options) => {
    calls++
    assert.equal(new URL(request.url).origin, service)
    assert.equal(new URL(request.url).search, '?lang=en')
    assert.equal(request.method, 'POST')
    assert.equal(request.headers.get('authorization'), null)
    assert.equal(await request.text(), 'example')
    assert.equal(options.redirect, 'manual')
    return new Response(null, { status: 204 })
  })
  const env = { ASSETS: { fetch: () => new Response('static') } }
  for (const path of ['survey/submit', 'analytics/collect']) {
    const result = await worker.fetch(
      new Request('https://north.example/_/public/' + path + '?lang=en', {
        method: 'POST',
        body: 'example',
        headers: { authorization: 'fictional' },
      }),
      env,
    )
    assert.equal(result.status, 204)
  }
  assert.equal(
    await (
      await worker.fetch(new Request('https://north.example/_/admin/cms-site/read'), env)
    ).text(),
    'static',
  )
  assert.equal(
    (await worker.fetch(new Request('https://north.example/_/public/a%2fb'), env)).status,
    400,
  )
  assert.equal(
    (await worker.fetch(new Request(service + '/_/public/analytics/collect'), env)).status,
    508,
  )
  assert.equal(calls, 2)
})

test('delivery rejects missing approval, changed descriptors and unsafe paths and expires closed sessions', async (t) => {
  const { deliverySessions } = await import('../../../../tools/sitenera/session.mjs')
  const { stage, sources, snapshot } = fixture(t)
  const manager = deliverySessions()
  t.after(() => manager.dispose())
  const session = crypto.randomUUID()
  const ctx = {
    signal: new AbortController().signal,
    resources: {
      read: async (path) => {
        assert.equal(path, 'North.sitenera/project.json')
        return {
          revision: 'one',
          text: JSON.stringify({
            version: 3,
            site: { id: snapshot.siteId, url: 'https://cms.example' },
          }),
        }
      },
    },
  }
  const input = {
    theme: 'linen',
    source: 'themes',
    webunit: webunit ?? stage,
    sources,
    snapshot,
    service,
  }
  const call = async (operation, extra = {}, revision = 'one') =>
    JSON.parse(
      await manager.call(
        {
          project: 'North.sitenera',
          session,
          operation,
          revision,
          data: JSON.stringify({ ...input, ...extra }),
        },
        ctx,
      ),
    )
  assert.equal((await call('build')).error, 'expired')
  assert.equal(
    (await call('review', { sources: { ...sources, '../malicious.ts': 'invalid' } })).error,
    'invalid',
  )
  for (const [name, value] of [
    ['assets/x.png', { base64: '!!!!' }],
    ['assets/x.png', 'text'],
    ['manifest.ts', { base64: 'AQID' }],
  ])
    assert.equal(
      (await call('review', { sources: { ...sources, [name]: value } })).error,
      'invalid',
    )
  const transfer = crypto.randomUUID()
  assert.deepEqual(await call('part', { transfer, offset: 0, chunk: 'abc' }), {})
  assert.equal((await call('part', { transfer, offset: 4, chunk: 'd' })).error, 'stale')
  assert.equal((await call('review', { transfer, length: 4 })).error, 'stale')
  assert.equal((await call('review', { transfer, length: 3 })).error, 'stale')
  assert.equal((await call('review', {}, 'other')).error, 'stale')
  if (webunit) {
    const review = await call('review')
    assert.equal(review.version, snapshot.version)
    const next = await call('review', { snapshot: fixture(t, snapshot.siteId, 2).snapshot })
    assert.equal(next.buildId, review.buildId)
    assert.equal(next.previewId, review.previewId)
    assert.notEqual(next.fingerprint, review.fingerprint)
    assert.equal((await call('refresh', { approval: review.previewId })).error, 'stale')
    const changedAsset = { ...sources, 'assets/body.woff2': { base64: 'AQID' } }
    assert.equal(
      (await call('build', { approval: review.buildId, sources: changedAsset })).error,
      'stale',
    )
    assert.equal((await call('build', { approval: review.previewId })).error, 'stale')
    assert.equal((await call('deploy', { approval: review.buildId })).error, 'stale')
    assert.equal(
      (
        await call('preview', {
          approval: review.previewId,
          sources: { ...sources, 'manifest.ts': 'changed' },
        })
      ).error,
      'stale',
    )
  }
  await call('close')
  assert.equal((await call('pulse')).error, 'expired')
})

test('asset batches stop on changed bytes even after advancing the draft', async () => {
  const { assetBatch } = await import('../../../../tools/sitenera/pipeline.mjs')
  const root = 'studio://sitenera/tmp/Demo.sitenera/themes/draft/assets'
  const targets = ['a.png', 'b.png', 'c.png'].map((name) => root + '/' + name)
  let writes = 0
  const call = async (op, uri) => {
    if (op === 'write') return { state: 'online', revision: ++writes + '-next' }
    return {
      state: 'not-uploaded',
      size: 3,
      canUpload: true,
      replace: true,
      revision: writes + '-old',
      contentRevision: (writes && uri === targets[1] ? 'b' : 'a').repeat(64),
    }
  }
  const plan = await assetBatch('upload', targets, undefined, call)
  assert.equal(writes, 0)
  const result = await assetBatch('upload', targets, plan.approval, call)
  assert.deepEqual(result.completed, [targets[0]])
  assert.equal(result.failed, targets[1])
  assert.equal(writes, 1)
  await assert.rejects(assetBatch('upload', targets, plan.approval, call))
  await assert.rejects(assetBatch('status', [root + '/../file.png'], undefined, call))
})

test('theme merge follows clean remote files and preserves local edits across revisions', async () => {
  const { mergeTheme } = await import('../../../../tools/sitenera/sync.mjs')
  for (const file of [(s) => s, (base64) => ({ base64 })]) {
    const local = { page: file('a'), edit: file('mine'), only: file('local') }
    const site = { page: file('a'), edit: file('other'), missing: file('remote') }
    const first = mergeTheme(local, site)
    assert.deepEqual(
      { ...first.states },
      { page: 'online', edit: 'not-uploaded', only: 'not-uploaded', missing: 'not-downloaded' },
    )
    const changed = mergeTheme(local, { ...site, page: file('b') }, first.baseline)
    assert.deepEqual(changed.sources.page, file('b'))
    assert.deepEqual(changed.sources.edit, file('mine'))
    assert.deepEqual(local.page, file('a'))
    const conflict = mergeTheme(
      { ...local, page: file('c') },
      { ...site, page: file('d') },
      changed.baseline,
    )
    assert.deepEqual(conflict.sources.page, file('c'))
    assert.deepEqual(mergeTheme(local, {}, changed.baseline).sources.edit, file('mine'))
    assert.equal(mergeTheme(local, {}, changed.baseline).sources.page, undefined)
  }
})

test('minimal project, independent connection and local source definitions', async () => {
  const { projectModel, connectionDescriptor } = await import('../../../../tools/sitenera/project.mjs')
  assert.equal(projectModel({ version: 3 }).mode, 'setup')
  assert.equal(projectModel({ version: 3, name: 'New site' }).theme, 'linen')
  const descriptor = connectionDescriptor({ version: 3 }, 'https://cms.example', 'north')
  const original = {
    ...descriptor,
    site: { id: 'north', url: 'https://north.example' },
    theme: 'linen',
    source: { repository: 'https://git.example/team/site.git', ref: 'main' },
  }
  assert.equal(projectModel(original).url, 'https://cms.example')
  assert.equal(projectModel(original).ssgTheme, 'linen')
  assert.equal(projectModel({ ...original, content: 'local' }).mode, 'static')
  assert.deepEqual(connectionDescriptor(original, 'https://cms.example', 'north'), original)
  assert.equal(projectModel({ version: 2, mode: 'static', theme: 'linen' }).mode, 'static')
  for (const invalid of [
    { version: 4 },
    { version: 3, theme: '../outside' },
    { version: 3, service: { url: 'http://example.org' } },
    { version: 3, source: { repository: 'https://user:pass@example.org' } },
    { version: 3, token: 'private' },
  ])
    assert.throws(() => projectModel(invalid))
})

test('reopened sync ledger distinguishes upstream edits, conflicts and different sites', async () => {
  const { openSync, mergeTheme, syncScope, parseSync } =
    await import('../../../../tools/sitenera/sync.mjs')
  const local = {
    'templates/home.astro': 'original title',
    'assets/banner.png': { base64: 'AQID' },
  }
  const scope = await syncScope('https://cms.example/_/admin/', 'north', 'linen')
  const initial = await openSync(undefined, scope, local)
  const text = await initial.serialize(mergeTheme(local, local).baseline)
  assert.doesNotMatch(text, /templates|original title|banner|AQID|north|linen/)
  const remote = {
    'templates/home.astro': 'upstream title',
    'assets/banner.png': { base64: 'BAUG' },
  }
  const reopened = await openSync(text, scope, local)
  const result = mergeTheme(local, remote, reopened.baseline)
  assert.deepEqual({ ...result.sources }, remote)
  assert.equal(await reopened.serialize(result.baseline), undefined)
  const dirty = { ...local, 'templates/home.astro': 'customer edit' }
  const conflict = mergeTheme(dirty, remote, (await openSync(text, scope, dirty)).baseline)
  assert.equal(conflict.sources['templates/home.astro'], 'customer edit')
  assert.equal(conflict.states['templates/home.astro'], 'not-uploaded')
  assert.deepEqual(conflict.sources['assets/banner.png'], remote['assets/banner.png'])
  const other = await openSync(
    text,
    await syncScope('https://cms.example', 'other', 'linen'),
    local,
  )
  assert.equal(other.baseline.size, 0)
  assert.throws(() => parseSync('{"version":1,"themes":{"bad":{}}}'))
})

test('preview selection resolves one rendered page, normalized source and safe coordinates only', async (t) => {
  const {previewSelection}=await import('../../../../tools/sitenera/selection.mjs')
  const {snapshot}=fixture(t)
  const path='templates/page/render.astro'
  const code='<main>😀\n  <h1>{title}</h1>\n</main>'
  const sources={[path]:code.replaceAll('\n','\r\n')}
  const pick={path,start:code.indexOf('<h1>'),end:code.indexOf('\n</main>'),tag:'h1',instance:0,route:'/',remote:true,value:'unsubmitted'}
  const root='studio://sitenera/tmp/North.sitenera'
  const lookup=patch=>previewSelection({...pick,...patch},'linen',sources,snapshot,root)
  const result=lookup({})
  assert.equal(result.source.line,2)
  assert.equal(result.source.column,3)
  assert.equal(result.source.uri,root+'/remote-themes/linen/'+path)
  assert.equal(result.cms.fieldsUri,root+'/content/page/home/fields.json')
  assert.equal(result.cms.fields.title,'North Works')
  assert(!JSON.stringify(result).includes('unsubmitted'))
  for(const patch of [{route:'/missing'},{route:'/?private'},{path:'../secret.astro'},{tag:'input'},{start:-1},{end:9000},{instance:-1}])
    assert.equal(lookup(patch),undefined)
})
