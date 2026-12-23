import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  fileUri,
  filePath,
  parseResourceRange,
  formatResourceRange,
  readTextRange,
  replaceTextRange,
} from '../../packages/contracts/uri.mjs'
import { filesystem } from '../../packages/services/files.mjs'
import { resourceBridge } from '../../packages/services/resource-bridge.mjs'
import { readFilters } from '../../plugins/privacy/server/read-filters.mjs'

const span = (fragment) => parseResourceRange('#' + fragment)
function setup(t, content, options = {}) {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'range-'))
  t.after(() => fs.rmSync(root, { force: true, recursive: true }))
  const path = join(root, 'sample #1.txt')
  fs.writeFileSync(path, content)
  const uri = fileUri(path)
  const caller = { active: true, services: ['resource'], permissions: ['read', 'write'] }
  const files = filesystem({ root, home: join(root, '.studio'), ...options })
  const dispatch = resourceBridge({ snapshot: () => [caller], root, files, ...options })
  const call = (frag, payload, channel = 'cli') =>
    dispatch({ channel, uri: uri + frag, operation: payload ? 'write' : 'read', payload }, caller)
  return { call, caller, path, uri, root }
}

test('shared provider helpers preserve escaped paths, UTF-16 boundaries and mixed line endings', () => {
  const uri = 'studio://vendor/page%23?a=2'
  assert.equal(formatResourceRange(uri, span('L2C3-L4C1')), uri + '#L2C3-L4C1')
  const text = 'a\r\n\u4f60😀z\rb\n'
  assert.equal(readTextRange(text, span('L2C2-L2C4')), '😀')
  assert.equal(readTextRange(text, span('L2C4-L3C2')), 'z\rb')
  assert.equal(replaceTextRange(text, span('L2C2-L2C4'), '\u597d'), 'a\r\n\u4f60\u597dz\rb\n')
  assert.equal(replaceTextRange(text, span('L2'), ''), 'a\r\nb\n')
  assert.equal(replaceTextRange(text, span('L2'), 'next'), 'a\r\nnext\rb\n')
  for (const f of [
    'L0',
    'L1C1',
    'L1C0-L2C1',
    'L1C1-L2',
    'L2C4-L2C2',
    'L1#L2',
    'L1-L9007199254740992',
  ])
    assert.throws(() => filePath('studio://file/a#' + f))
  for (const f of ['L2C3-L2C4', 'L2C1-L2C9', 'L6'])
    assert.throws(() => readTextRange(text, span(f)))
})

test('CLI, MCP and view share scoped revisions, dirty and permission checks, BOM and exact replacements', async (t) => {
  let dirty = false
  const { call, path, caller } = setup(t, '\ufeffTop\r\n\u4f60😀x\r\nEnd', {
    hasDraft: () => dirty,
  })
  const f = '#L2C2-L2C4'
  const row = await call(f, undefined, 'view')
  assert.equal(row.text, '😀')
  const change = { text: 'NEW', revision: row.revision }
  await assert.rejects(call('', change))
  await assert.rejects(call('#L1', change))
  dirty = true
  await assert.rejects(call(f, change), /UNSAVED/)
  dirty = false
  caller.permissions = ['read']
  await assert.rejects(call(f, change, 'view'), /PERMISSION/)
  await call(f, change, 'mcp')
  assert.equal(fs.readFileSync(path, 'utf8'), '\ufeffTop\r\n\u4f60NEWx\r\nEnd')
  const fresh = await call('#L2')
  fs.writeFileSync(path, 'Other\r\n\u4f60NEWx\r\nEnd')
  await assert.rejects(call('#L2', { revision: fresh.revision, text: 'delete' }), /modified/)
  await assert.rejects(call(f, { text: '' }), /REVISION/)
  await assert.rejects(call('#L1C0-L1C1', change))
  const ro = setup(t, 'x', { readonly: true })
  await assert.rejects(
    ro.call('#L1', { revision: (await ro.call('#L1')).revision, text: '' }),
    /READ_ONLY/,
  )
})

test('range filtering happens around the full snapshot, never an isolated selection', async (t) => {
  const after = {
    slot: 'file.afterRead',
    match: () => true,
    apply: (_, v) => ({ ...v, text: v.text.replace(/key\nsecret/g, 'key\nmasked') }),
  }
  const before = {
    slot: 'file.beforeWrite',
    match: () => true,
    apply: (_, v) => v.replace(/key\nsecret/g, 'key\nmasked'),
  }
  const a = setup(t, 'key\nsecret', { filters: [after] })
  const res = await a.call('#L2')
  assert.equal(res.text, 'masked')
  await assert.rejects(a.call('#L2', { revision: res.revision, text: 'X' }), /FILTER/)
  const b = setup(t, 'key\nvalue', { filters: [before] })
  await assert.rejects(
    b.call('#L2', { revision: (await b.call('#L2')).revision, text: 'secret' }),
    /Filtering/,
  )
  assert.equal(fs.readFileSync(b.path, 'utf8'), 'key\nvalue')
  const c = setup(t, 'x\n'.repeat(2200000), { filters: [after] })
  await assert.rejects(c.call('#L1'), /RANGE_FILTER_LIMIT/)
})

test('stream read and splice across CRLF and multibyte chunk boundaries, including a changed file tail', async (t) => {
  const prefix = '\ufeff' + 'x'.repeat(65532) + '\r\n' + 'y'.repeat(65533) + '😀\n'
  const tail = 'last line\n'.repeat(430000)
  const { call, path, root } = setup(t, prefix + 'abcdef\n' + tail)
  assert.equal((await call('#L2C65534-L2C65536')).text, '😀')
  const f = '#L3C2-L3C5'
  const row = await call(f)
  assert.equal(row.text, 'bcd')
  await call(f, { revision: row.revision, text: 'Z' })
  assert.equal(fs.readFileSync(path, 'utf8'), prefix + 'aZef\n' + tail)
  const after = await call('#L3')
  fs.appendFileSync(path, 'changed')
  await assert.rejects(call('#L3', { text: 'x', revision: after.revision }), /modified/)
  assert.deepEqual(fs.readdirSync(root), ['sample #1.txt'])
})

test('stream guards see the complete proposed content and deny unsafe boundaries or active custom rules', async (t) => {
  const filters = readFilters(() => ({}))
  const text = 'plain\n'.repeat(720000)
  const { call, path } = setup(t, text, { filters })
  const row = await call('#L700000')
  assert.equal(row.text, 'plain')
  await assert.rejects(
    call('#L700000', { revision: row.revision, text: 'password=fictional' }),
    /FILTER/,
  )
  await call('#L700000', { revision: row.revision, text: 'updated' })
  assert.equal((await call('#L700000')).text, 'updated')
  fs.writeFileSync(path, 'x'.repeat(65526) + '\npassword\n=fictional\n' + text)
  await assert.rejects(call('#L3'), /FILTER/)
  const custom = setup(t, text, { filters: readFilters(() => ({ words: 'custom' })) })
  await assert.rejects(custom.call('#L1'), /FILTER/)
})

test('privacy evaluates a whole record before extracting columns, including custom multiline rules', async (t) => {
  const filters = readFilters(() => ({
    regexRules: [{ label: 'Test', value: 'first\\r?\\nfictional' }],
  }))
  const a = setup(t, 'first\r\nfictional\r\nend', { filters })
  const result = await a.call('#L2C2-L2C4')
  assert.equal(result.text, '██')
  assert.equal(result.editableText, false)
  assert.equal((await a.call('#L3')).text, 'end')
  await assert.rejects(a.call('#L2C2-L2C4', { revision: result.revision, text: 'changed' }))
  const b = setup(t, 'first\nplain', { filters })
  await assert.rejects(
    b.call('#L2', { revision: (await b.call('#L2')).revision, text: 'fictional' }),
    /Filtering/,
  )
  assert.equal(fs.readFileSync(b.path, 'utf8'), 'first\nplain')
})

test('stream rejects a concurrent change, nontext input and linked paths without leaving staging files', async (t) => {
  let race = false
  const filter = {
    slot: 'file.afterRead',
    match: () => true,
    apply: (_, row) => row,
    createRangeGuard: (path) => (_, final) => {
      if (race && final) {
        race = false
        fs.appendFileSync(path, 'external')
      }
      return true
    },
  }
  const { path, call, root } = setup(t, 'line\n'.repeat(900000), { filters: [filter] })
  const { revision } = await call('#L1')
  race = true
  await assert.rejects(call('#L1', { text: 'overwritten', revision }), /modified/)
  assert.equal(fs.readFileSync(path, 'utf8').slice(-8), 'external')
  assert.equal(fs.readdirSync(root).length, 1)
  fs.appendFileSync(path, Buffer.from([0xff]))
  await assert.rejects(call('#L1'))
  const other = join(root, 'other')
  fs.renameSync(path, other)
  fs.symlinkSync(other, path)
  await assert.rejects(call('#L1'), /links/)
})
