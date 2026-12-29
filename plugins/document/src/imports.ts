import { saveIndex, readIndex } from './model'
import { writeStream, type API, type Item } from '@studio/sdk'
export async function uploadAsset(s: API, root: string, file: File, name = file.name) {
  const dir = root + '/asset'
  const rows: Item[] = await s.api('list', { path: root })
  const folder = rows.find((i) => i.name === 'asset')
  if (!folder) await s.api('save', { path: dir, text: '', directory: true })
  else if (!folder.dir || folder.readOnly || folder.guarded || folder.blocked)
    throw Error('Folder is not writable')
  await writeStream(dir + '/' + name, file)
  return 'asset/' + name
}

// Prepare updates before renaming. A stale reference must never overwrite a concurrent edit.
export async function renamePage(s: API, root: string, source: string, name: string) {
  const entries: Item[] = await s.api('list', { path: root })
  const oldPath = root + '/' + source
  const newPath = root + '/' + name
  if (entries.some((f) => f.name === name)) throw Error('Destination already exists')
  const pending: {
    path: string
    before: string
    revision: string
    text: string
    written?: string
  }[] = []
  for (const f of entries) {
    if (f.dir || f.name !== 'index.json') continue
    if (f.blocked || f.guarded) throw Error('Read-only')
    const r = await s.api('read', { path: f.path })
    if (r.protectedFields) throw Error('Read-only')
    let text = r.text
    if (f.name === 'index.json') {
      const index = readIndex(r.text)
      let changed = false
      const replace = (path: string) =>
        path === source || path === './' + source ? ((changed = true), './' + name) : path
      for (const node of index.canvas.nodes) {
        if (node.props?.src) {
          node.props.src = replace(node.props.src)
          if (node.title === source) node.title = name
        }
      }
      if (index.project.entry) index.project.entry = replace(index.project.entry)
      for (const card of index.board.cards ?? []) {
        if (Array.isArray(card.files))
          card.files = card.files.map((file: string) =>
            file === source ? ((changed = true), name) : file,
          )
      }
      if (changed) text = JSON.stringify(index, null, 2)
    }
    if (text === r.text) continue
    if (f.readOnly || !r.editableText || !r.revision) throw Error('Read-only')
    pending.push({
      path: f.path === oldPath ? newPath : f.path,
      before: r.text,
      revision: r.revision,
      text,
    })
  }
  await s.api('rename', { path: oldPath, name })
  try {
    for (const edit of pending)
      edit.written = await saveIndex(s, edit.path, edit.revision, edit.text)
  } catch (error) {
    for (const edit of pending.reverse())
      if (edit.written) await saveIndex(s, edit.path, edit.written, edit.before)
    await s.api('rename', { path: newPath, name: source })
    throw error
  }
}
