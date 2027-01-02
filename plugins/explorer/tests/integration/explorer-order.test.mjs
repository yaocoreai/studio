import assert from 'node:assert/strict'
import test from 'node:test'
import { compareEntries, directoryGroups, entryType } from '../../../../plugins/explorer/src/directory-order.ts'

test('Explorer lists folders, projects and files in natural name order', () => {
  const entries = [
    { name: 'a10', dir: false },
    { name: 'b10', dir: true, project: true },
    { name: 'z10', dir: true },
    { name: 'a2', dir: false },
    { name: 'z2', dir: true, project: false },
    { name: 'b2', dir: true, project: true },
  ]
  assert.deepEqual(entries.sort(compareEntries).map(item => item.name),
    ['z2', 'z10', 'b2', 'b10', 'a2', 'a10'])
  assert.deepEqual(directoryGroups.map(group => entries.filter(item => entryType(item) === group).length),
    [2, 2, 2])
})
