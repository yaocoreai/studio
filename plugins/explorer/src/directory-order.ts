import type { Item } from '@studio/sdk/react'

type Entry = Pick<Item, 'name' | 'dir' | 'project'>

export const directoryGroups = ['folder', 'project', 'file'] as const
export const entryType = (item: Entry) => item.project ? 'project' : item.dir ? 'folder' : 'file'

const compareNames = new Intl.Collator('en', { numeric: true }).compare

export function compareEntries(a: Entry, b: Entry) {
  return directoryGroups.indexOf(entryType(a)) - directoryGroups.indexOf(entryType(b)) ||
    compareNames(a.name, b.name)
}
