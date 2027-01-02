import test from 'node:test'
import assert from 'node:assert/strict'
import { resourceExtensions } from '../../../../packages/contracts/registry.mjs'
import { validateContributions } from '../../../../packages/contracts/contributions.mjs'
import { identifyProject } from '../../../../packages/services/project-types.mjs'
import { validPolicy, checkProjectAction, projectTargets } from '../../../../plugins/privacy/server/project.mjs'

import { readFileSync } from 'node:fs'
const privacy = JSON.parse(readFileSync('dist/plugins/privacy-contract/package.json')).studio
const options = policy => ({ resourceCapabilities: { 'privacy.resource': { version: 1, options: policy } } })
const rule = { names: ['a.md'], operations: ['redact'] }
const row = { slot: 'project.types', id: 'book', match: { dir: true, extensions: ['.book'] } }

test('Project privacy is opt-in and rejects unknown operations, paths and versions', () => {
  const validate = value => {
    if (value) {
      const { version, ...policy } = value
      const valid = resourceExtensions([privacy], { 'privacy.resource': { version, options: policy } })
      if (!validPolicy(valid['privacy.resource']?.options)) throw Error('Invalid privacy policy')
      validateContributions({ id: 'demo', contributes: { slots: [{ ...row, ...options(policy) }] } })
    } else validateContributions({ id: 'demo', contributes: { slots: [row] } })
  }
  validate(undefined)
  validate({ version: 1, rules: [rule] })
  for (const invalid of [{ ...rule, names: ['../a.md'] }, { ...rule, operations: ['read'] },
    { ...rule, extensions: ['.md'] }, { ...rule, operations: [] }, { ...rule, handler: 'custom' }])
    assert.throws(() => validate({ version: 1, rules: [invalid] }), /privacy/)
  assert.throws(() => validate({ version: 2, rules: [rule] }), /privacy/)
})

test('Project actions re-resolve the active policy and fail closed on changes', () => {
  const entry = { path: 'Book.book', ext: '.book', dir: true }
  const file = { name: 'a.md', path: 'Book.book/a.md', ext: '.md', dir: false }
  const files = { entry: () => entry, list: () => [file, { ...file, name: 'b.md', path: 'Book.book/b.md' }] }
  const plugin = { id: 'demo', active: true, contributions: [row] }
  const identify = item => identifyProject([plugin, { id: privacy.id, contracts: privacy.contracts }], files, item)
  const project = { path: entry.path, type: 'demo:book', owner: 'demo:book' }
  const args = { project, path: file.path, action: 'protectFields' }
  const drafts = new Set()
  const check = (changes = {}, readonly = false) =>
    checkProjectAction(files, identify, { ...args, ...changes }, readonly, path => drafts.has(path))
  assert.throws(() => check())
  plugin.contributions = [{ ...row, ...options({ rules: [rule] }) }]
  assert.deepEqual(projectTargets(files, identify, project, false).map(r => r.operations), [['redact']])
  check({ action: 'previewFields' })
  drafts.add(file.path)
  assert.throws(() => check(), /Save the file first/)
  drafts.clear()
  check()
  for (const change of [{ path: 'Book.book/b.md' }, { action: 'encryptFile' }, { action: 'decryptFile' },
    { path: '../a.md' }, { project: { ...project, owner: 'other:book' } }, { reveal: true }])
    assert.throws(() => check(change))
  assert.throws(() => check({}, true))
  file.blocked = true
  assert.throws(() => check())
  file.blocked = false
  plugin.active = false
  assert.throws(() => check())
})

test('Confirmation only visits the selected branch and checks current delegation', () => {
  const root = { name: 'Root', path: 'Root', dir: true, project: true, projectType: 'demo:root',
    ...options({ rules: [], children: ['demo:book'] }) }
  const child = { name: 'A', path: 'Root/A', dir: true, project: true, projectType: 'demo:book',
    ...options({ rules: [rule] }) }
  const file = { name: 'a.md', path: 'Root/A/a.md', ext: '.md', dir: false }
  const files = {
    entry: () => root,
    list(path, skip) {
      if (path === root.path) {
        assert.equal(skip('Archive', true), true)
        assert.equal(skip('A', true), false)
        return [child]
      }
      assert.equal(path, child.path)
      assert.equal(skip('a.md', false), false)
      assert.equal(skip('b.md', false), true)
      return [file]
    },
  }
  const project = { path: root.path, type: root.projectType, owner: child.projectType }
  const check = () => checkProjectAction(files, item => item,
    { project, path: file.path, action: 'protectFields' }, false, () => false)
  check()
  Object.assign(root, options({ rules: [], includeOptedInChildren: true }))
  assert.throws(check, /Access denied/)
  Object.assign(child, options({ rules: [rule], allowInParent: true }))
  check()
  root.resourceCapabilities['privacy.resource'].options.includeOptedInChildren = false
  assert.throws(check, /Access denied/)
  root.resourceCapabilities['privacy.resource'].options.includeOptedInChildren = true
  child.resourceCapabilities['privacy.resource'].options.rules = [{ ...rule, operations: ['encrypt'] }]
  assert.throws(check, /Access denied/)
  child.resourceCapabilities['privacy.resource'].options.rules = [rule]
  root.resourceCapabilities['privacy.resource'].options.children = ['demo:other']
  assert.throws(check, /Access denied/)
})

test('File and ordinary folder policies are optional and independent from project format', () => {
  for (const dir of [false, true]) {
    const file = {name:'a.md', path:dir?'Notes.notes/a.md':'a.md', ext:'.md', dir:false}
    const entry = dir ? {path:'Notes.notes', name:'Notes.notes', ext:'.notes', dir:true} : file
    const type = dir ? 'directory' : 'file'
    const target = {type, owner:type, path:entry.path}
    const files = {entry:()=>entry,list:()=>[file]}
    const plugin = {id:'note',active:true,contributions:[
      {slot:'resource.types',id:'notes',match:{dir,extensions:[entry.ext]},...options({rules:[rule]})}
    ]}
    const identify = item=>identifyProject([plugin,privacy],files,item)
    assert.deepEqual(projectTargets(files,identify,target,false).map(x=>x.operations),[['redact']])
    const run = action=>checkProjectAction(files,identify,{action,path:file.path,project:target},false,()=>false)
    run('protectFields')
    assert.throws(()=>run('encryptFile'))
    plugin.active=false
    assert.throws(()=>run('protectFields'))
  }
})
