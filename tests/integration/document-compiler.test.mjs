import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { filesystem } from '../../packages/services/files.mjs'
import { activate } from '../../dist/providers/document.mjs'

function fixture(t, options = {}) {
  const tmp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-modules-'))
  const root = join(tmp, 'project')
  const save = (name, source) => {
    const file = join(root, name)
    fs.mkdirSync(dirname(file), { recursive: true })
    fs.writeFileSync(file, source)
  }
  save('doc.ai/main.mdx', '# Test')
  const settings = {
    base: process.cwd(),
    root,
    home: join(tmp, 'home'),
    readonly: true,
    ...options,
  }
  const files = filesystem(settings)
  const service = activate(settings)
  const call = (path = 'doc.ai/main.mdx', close = false) =>
    service.handle(files, Buffer.from(JSON.stringify({ path, close })))
  t.after(() => {
    service.dispose()
    fs.rmSync(tmp, { recursive: true, force: true })
  })
  return { root, save, call }
}

test('Document compiler uses browser exports, nearest modules, TS paths and filtered static resources', async (t) => {
  const { save, call } = fixture(t, {
    filters: [
      {
        slot: 'file.afterRead',
        match: (p) => p.endsWith('model.ts'),
        apply: (_, value) => ({
          ...value,
          text: value.text.replace('original-name', 'filtered-name'),
        }),
      },
      {
        slot: 'file.beforeExport',
        match: (p) => p.endsWith('.glb'),
        apply: () => Buffer.from([9, 8, 7, 6]),
      },
    ],
  })
  save(
    'tsconfig.json',
    JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['src/*'] } } }),
  )
  save('node_modules/demo/index.js', 'module.exports="parent"')
  save(
    'doc.ai/node_modules/demo/package.json',
    JSON.stringify({ exports: { './run': { browser: './client.js', default: './server.js' } } }),
  )
  save('doc.ai/node_modules/demo/client.js', 'export default "selected-browser"')
  save(
    'src/model.ts',
    "export const model: string = 'original-name'; export const address = new URL('./car.glb',import.meta.url)",
  )
  save('src/car.glb', Buffer.from([0, 1, 2, 3]))
  save('doc.ai/style.css', '.fixture {color: blue}')
  save('doc.ai/input.json', '{"n":47}')
  save(
    'doc.ai/main.mdx',
    `import demo from 'demo/run'
import {model,address} from '@/model'
import './style.css'
import stats from './input.json'

# {demo} {model} {address.href} {stats.n}`,
  )
  const result = await call()
  assert.equal(result.error, undefined)
  assert.match(result.code, /selected-browser/)
  assert.match(result.code, /filtered-name/)
  assert.doesNotMatch(result.code, /original-name/)
  assert.match(result.code, /CQgHBg==|%09%08%07%06/)
  assert.match(result.css, /fixture/)
  assert(result.dependencies.includes('src/car.glb'))
  save(
    'src/model.ts',
    'export const model="updated-model"; export const address=new URL("data:text/plain,test")',
  )
  assert.match((await call()).code, /updated-model/)
  assert.deepEqual(await call('doc.ai/main.mdx', true), {})
})

test('Only MDX entries compile, failed imports and guarded content cannot leak into bundles', async (t) => {
  const { call, save, root } = fixture(t, {
    filters: [{ slot: 'file.guard', match: (p) => p.endsWith('secret.js'), apply: () => true }],
  })
  await assert.rejects(call('doc.ai/App.tsx'), /MDX/)
  await assert.rejects(call('Demo.ai'), /MDX/)
  assert((await call('../bad.mdx')).error)
  save('../node_modules/external-only/index.js', 'export default "outside-value"')
  save('doc.ai/secret.js', 'export default "guarded-value"')
  save('doc.ai/.env.js', 'export default "secret-value"')
  save('doc.ai/private.key', 'secret-value')
  fs.symlinkSync(
    join(root, '../node_modules/external-only/index.js'),
    join(root, 'doc.ai/linked.js'),
  )
  for (const name of [
    'external-only',
    './linked.js',
    './secret.js',
    './.env.js',
    './private.key',
    'node:fs',
    'nonexistent-test-package',
  ]) {
    save('doc.ai/main.mdx', "import value from '" + name + "'\n\n# {value}")
    const result = await call()
    assert(result.error, name)
    if (name === './secret.js') assert.equal(result.keepPreview, false)
    if (name === 'nonexistent-test-package')
      assert.match(result.error, /npm install nonexistent-test-package/)
    assert.equal(result.code, undefined)
    assert.doesNotMatch(result.error, /outside-value|guarded-value|secret-value/)
  }
  save('doc.ai/main.mdx', '# Back')
  assert.match((await call()).code, /Back/)
})

test('Detached MDX files render with the embedded React runtime with local imports', async (t) => {
  const { call, save } = fixture(t, { singleFile: 'doc.ai/main.mdx', detached: true })
  const res = await call()
  assert.equal(res.error, undefined)
  assert.match(res.code, /studioReact/)
  save('doc.ai/other.js', 'export default "sibling"')
  save('doc.ai/main.mdx', "import value from './other'\n\n{value}")
  assert.match((await call()).code,/sibling/)
})
