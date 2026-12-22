import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { strToU8, unzipSync, zipSync } from 'fflate'

const result = await build({
  entryPoints: ['plugins/files/src/mindmap/formats.ts'],
  platform: 'neutral',
  mainFields: ['module', 'main'],
  bundle: true,
  write: false,
  format: 'esm',
})
const { decode, encode } = await import(
  'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
)
const topic = (title, ...children) => ({ title, children })
const tree = topic('Camp & Lake', topic('A * B', topic('  [x] <tag>  ')), topic('1. 🔥'))

test('Markdown headings and lists keep order and ignore code blocks', async () => {
  assert.deepEqual(
    decode('.md', '# Trip\n## Plan\n- A\n  - **B**\n\n~~~\n# Hidden\n~~~', 'file'),
    topic('Trip', topic('Plan', topic('A', topic('B')))),
  )
  const text = await encode(tree, 'md').text()
  assert.deepEqual(decode('.markdown', text, 'copy'), tree)
  assert.throws(() => decode('.md', '- leaf\n'.repeat(501), 'large'), /Invalid/)
})

test('XMind round trip, multiple sheets and invalid input', async () => {
  const bytes = new Uint8Array(await encode(tree, 'xmind').arrayBuffer())
  assert.deepEqual(decode('.xmind', bytes, 'sample'), tree)
  const entries = unzipSync(bytes)
  assert(entries['manifest.json'] && entries['metadata.json'])
  const sheet = JSON.parse(new TextDecoder().decode(entries['content.json']))[0]
  const zip = (value) => zipSync({ 'content.json': strToU8(JSON.stringify(value)) })
  assert.deepEqual(decode('.xmind', zip([sheet, sheet]), 'book'), topic('book', tree, tree))
  for (const bad of [
    zip([]),
    zip([{}]),
    zip([{ rootTopic: { children: [] } }]),
    zipSync({ 'nested/content.json': entries['content.json'] }),
  ])
    assert.throws(() => decode('.xmind', bad, 'bad'), /Invalid/)
  assert.throws(() => decode('.mm', '<!DOCTYPE map><map/>', 'bad'), /Invalid/)
})

test('The default Files plugin owns project, exchange and Markdown mind map views', async () => {
  const { readFileSync } = await import('node:fs')
  const { identifyProject } = await import('../../packages/services/project-types.mjs')
  const catalog = JSON.parse(readFileSync('dist/official.json'))
  assert.equal(catalog.mindmap, undefined)
  const files = catalog.files
  const rows = files.contributions
  const template = rows.find((r) => r.slot === 'project.templates' && r.id === 'mindmap')
  assert.equal(template.suffix, '.mindmap')
  const item = { dir: true, path: 'Trip.mindmap', ext: template.suffix }
  const resolve = (entries) =>
    identifyProject([{ ...files, active: true }], { list: () => entries }, item)
  assert.equal(resolve([]).projectState, 'directory')
  const project = resolve([{ name: 'map.json', dir: false }])
  assert.equal(project.projectType, 'files:mindmap')
  const views = rows.filter((r) => r.slot === 'resource.views' && r.id.startsWith('mindmap'))
  assert.equal(views.length, 3)
  assert.equal(views.find((r) => r.match.dir).projectType, project.projectType)
  assert.equal(views.find((r) => r.match.dir).viewerCapabilities.edit, true)
  for (const ext of ['.mm', '.opml', '.xmind', '.md', '.markdown']) {
    const view = views.find((r) => !r.match.dir && r.match.extensions.includes(ext))
    assert.equal(view.role, ['.md', '.markdown'].includes(ext) ? 'alternative' : 'primary')
    assert.equal(view.viewerCapabilities.edit, false)
    assert.equal(view.viewerCapabilities.convert, view.role === 'primary')
  }
  assert(rows.some((r) => r.slot === 'file.toolbar' && r.condition?.kind === 'mindmap' && r.render))
  for (const service of ['read', 'save', 'list', 'download', 'upload'])
    assert(files.services.includes(service))
})

test('Published mind map examples reference the registered owner, actions and viewer IDs', async () => {
  const { readFileSync } = await import('node:fs')
  const { valid } = await import('../../packages/contracts/index.mjs')
  const read = (path) => readFileSync(path, 'utf8')
  const catalog = JSON.parse(read('dist/official.json'))
  const ids = catalog.files.contributions
    .filter((row) => row.slot === 'resource.views' && row.id.startsWith('mindmap'))
    .map((row) => row.id)
  const paths = [
    'docs/runtime.ai/index.mdx',
    'docs/runtime.ai/index-zh.mdx',
    ...['', '.zh', '.ja', '.ko', '.de'].map(
      (lang) => 'skills/official/studio-plugin-dev/SKILL' + lang + '.md',
    ),
  ]
  for (const path of paths) {
    const text = read(path)
    for (const key of [
      'files:mindmap',
      'files.list-viewers',
      'files.list-formats',
      'files.viewers-changed',
      'workspace.list-projects',
      ...ids,
    ])
      assert(text.includes(key), path + ' ' + key)
    const sample = [...text.matchAll(/```json\n([\s\S]*?)\n```/g)].find((m) =>
      m[1].includes('files.detect-format'),
    )
    assert(sample, path)
    const declaration = JSON.parse(sample[1])
    valid(
      { id: 'reader', apiVersion: 1, version: '1.0.0', type: 'plugin', ...declaration },
      'plugin',
    )
    for (const key of declaration.consumes) {
      const [owner, name] = key.split('.')
      const row = catalog[owner].provides.find((r) => r.id === name)
      assert(row, path + ' ' + key)
      assert(
        row.permissions.every((p) => declaration.permissions.includes(p)),
        path + ' ' + key,
      )
    }
    assert(text.includes("owner: 'files', id: 'mindmap.markdown'"), path)
  }
})
