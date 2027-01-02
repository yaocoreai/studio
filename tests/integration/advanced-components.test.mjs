import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'

test('Advanced controls and their prop declarations are available to extension authors', () => {
  const { ui } = JSON.parse(readFileSync('dist/reference.json', 'utf8'))
  const names = new Set(ui.map((entry) => entry.name))
  const button = ui.find((entry) => entry.name === 'Button')
  assert(button.fields.some((field) => field.startsWith('wrap?: boolean')))
  const editor = ui.find((entry) => entry.name === 'CodeEditor')
  assert(
    editor.fields.some((field) => field.startsWith('reveal?') && field.includes('offset: number')),
  )
  assert(editor.fields.some((field) => field.startsWith('onRange?')))
  for (const name of [
    'AppTable',
    'AppForm',
    'AppDataView',
    'DataTable',
    'Form',
    'DataView',
    'AppTableProps',
    'AppFormProps',
    'AppDataViewProps',
    'useAppDataFilterQuery',
    'FormControlLayer',
  ]) {
    assert(names.has(name), name)
  }
})

test('Filter serialization excludes local fields and tolerates invalid query data', async () => {
  const { outputFiles } = await build({
    stdin: {
      contents:
        "export {readDataFilterSearch, writeDataFilterSearch} from './packages/ui/data/data-filter-search';export {mergeFormObjectDraftChanges} from './packages/ui/form/form-draft-merge'",
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    plugins: [
      {
        name: 'messages',
        setup(b) {
          b.onResolve({ filter: /advanced-support$/ }, () => ({
            path: 'messages',
            namespace: 'fixture',
          }))
          b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
            contents: 'export const msg=text=>text',
          }))
        },
      },
    ],
  })
  const {
    readDataFilterSearch: read,
    writeDataFilterSearch: write,
    mergeFormObjectDraftChanges: merge,
  } = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
  )
  const fields = [
    { name: 'name', type: 'input' },
    { name: 'private', type: 'input', queryValue: false },
    { name: 'code', type: 'password' },
  ]
  const defaults = { name: '', private: '', code: '' }
  const search = write({ name: 'Atlas', private: 'local', code: 'fictional' }, defaults, fields)
  assert.deepEqual(JSON.parse(search), { name: 'Atlas' })
  assert.equal(write(defaults, defaults, fields), undefined)
  assert.deepEqual(read('{', defaults, fields), defaults)
  assert.deepEqual(read('{"name":"Atlas","private":"other","code":"other"}', defaults, fields), {
    ...defaults,
    name: 'Atlas',
  })
  assert.deepEqual(
    merge({ name: 'A', count: 4 }, { name: 'A', count: 1 }, { name: 'B', count: 1 }),
    { name: 'B', count: 4 },
  )
})
