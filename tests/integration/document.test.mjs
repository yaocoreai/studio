import test from 'node:test'
import assert from 'node:assert/strict'
import { parseBoard, packBoard, template } from '../../plugins/canvas/src/model.ts'
test('Stable column IDs take precedence over conflicting labels and completion flags', () => {
  const ids = ['todo', 'in-progress', 'done']
  const input = {
    version: 1,
    columns: ids.map((id) => ({ id, name: 'in-progress', color: '#333333', done: id !== 'done' })),
    cards: ids.map((id) => ({ id, title: id, notes: '', files: [], column: id })),
  }
  const result = JSON.parse(packBoard(input))
  assert.deepEqual(result.cards, input.cards)
  assert.deepEqual(result.columns, template['index.json'].board.columns)
})

test('Fixed board columns preserve attachments and custom metadata', () => {
  const board = {
    version: 1,
    workflow: 1,
    status: 'Review',
    columns: [{ id: 'review', name: 'Review', done: false, color: '#229988' }],
    cards: [
      {
        id: '1',
        column: 'review',
        title: 'Proofread',
        notes: 'Keep',
        files: ['draft.md'],
        extensions: { custom: { label: 'v1' } },
      },
    ],
  }
  const fixed = JSON.parse(packBoard(parseBoard(board)))
  for (const key of ['workflow', 'status']) {
    assert(!Object.hasOwn(fixed, key))
    assert(!Object.hasOwn(template['index.json'].board, key))
  }
  assert.deepEqual(
    fixed.columns.map((c) => c.name),
    ['todo', 'in-progress', 'done'],
  )
  assert.deepEqual(fixed.cards, [{ ...board.cards[0], column: 'todo' }])
  assert.equal(board.cards[0].column, 'review')
  board.columns[0].done = true
  assert.equal(parseBoard(board).cards[0].column, 'done')
  assert.throws(() => parseBoard({ ...board, columns: [] }))
  assert.throws(() => parseBoard([{ title: 'Tasks', stage: 2 }]), /invalid board/i)
  assert.deepEqual(template['index.json'].canvas.nodes, [])
})

import { mxEntries, isMx } from '../../plugins/multilingual/src/mx-entry.ts'
import { filesystem } from '../../packages/services/files.mjs'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('CX stores only layout and board metadata without an implicit document', () => {
  assert.deepEqual(Object.keys(template),['index.json'])
  assert(!('entry' in template['index.json'].project))
  assert.equal(template['index.json'].project.type,'canvas')
})

test('MX selects only direct readable language files with stable fallback', () => {
  const files = ['zh-TW.md','zh-CN.mdx','en-US.md','README.txt'].map(name=>({name}))
  files.push({name:'de.md',blocked:true},{name:'fr.md',guarded:true},{name:'ja.md',dir:true})
  const get = (language,choice) => mxEntries(files,language,choice).current.file.name
  assert.equal(get('zh_HK'),'zh-TW.md')
  assert.equal(get('zh'),'zh-CN.mdx')
  assert.equal(get('de'),'en-US.md')
  assert.equal(get('zh','en-US.md'),'en-US.md')
  assert.equal(get('zh','fr.md'),'zh-CN.mdx')
  const locked = mxEntries([{ name: 'fr.md', guarded: true }], 'fr')
  assert.equal(locked.current, undefined)
  assert.deepEqual(locked.rows, [])
  assert.deepEqual(locked.versions.map(row => row.tag.name), ['fr'])
  assert.equal(mxEntries([], 'zh').current, undefined)
  assert.equal(isMx({name:'x.mx',dir:false}),false)
})

test('CX rejects direct, renamed and transferred nested directories without blocking MX or plain files', t => {
  const root = mkdtempSync(join(tmpdir(),'canvas-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const files = filesystem({root,projectBoundaries:()=>['.cx']})
  const add = path=>files.save({path,directory:true,text:''})
  for (const path of ['A.cx','A.cx/docs','A.cx/docs/Notes.mx','dir','dir/B.cx']) add(path)
  assert.throws(()=>add('A.cx/docs/B.CX'),/Nested/)
  assert.throws(()=>files.rename({path:'A.cx/docs',name:'new.cx'}),/Nested/)
  for (const move of [true,false]) assert.throws(()=>files.transfer({path:'dir',target:'A.cx/sub',move}),/Nested/)
  files.save({path:'A.cx/ordinary.cx',text:'ordinary'})
  assert.equal(files.read('A.cx/ordinary.cx').text,'ordinary')
})
