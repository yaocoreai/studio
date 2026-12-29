import { currentText, readStream, writeStream, type API, type Item } from '@studio/sdk'
import { parsePage, pageText, isPage, requiredFile, pageReferences } from './page'
import { saveIndex, readIndex } from './model'

export async function uploadAsset(s: API, root: string, file: File, name = file.name) {
  const dir = root + '/asset'
  const rows: Item[] = await s.api('list', { path: root })
  const folder = rows.find((i) => i.name === 'asset')
  if (!folder) await s.api('save', { path: dir, text: '', directory: true })
  else if (!folder.dir || folder.readOnly || folder.guarded || folder.blocked)
    throw Error('Folder is not writable')
  const { revision } = await writeStream(dir + '/' + name, file)
  return { image: 'asset/' + name, revision }
}

export async function importVersion(s: API, root: string, path: string, file: File) {
  if (s.state['dirty:' + path]) throw Error(currentText('Save project files first'))
  const ext = file.name.split('.').pop()?.toLowerCase()
  if (!ext || !['png', 'jpeg', 'jpg', 'webp'].includes(ext)) throw Error('Cannot read image')
  const original = await s.api('read', { path })
  if (!original.editableText || original.protectedFields || !original.revision)
    throw Error('Read-only')
  const page = parsePage(original.text)
  const bitmap = await createImageBitmap(file)
  bitmap.close()
  let n = page.versions.length + 1
  while (page.versions.some((v) => v.id === 'v' + n)) n++
  const { image, revision } = await uploadAsset(
    s,
    root,
    file,
    page.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) +
      '-v' +
      n +
      '-' +
      crypto.randomUUID() +
      '.' +
      ext,
  )
  page.versions.push({ id: 'v' + n, image, prompt: '', description: file.name, hotspots: [] })
  try {
    await saveIndex(s, path, original.revision, pageText(original.text, page))
  } catch (error) {
    // A lost response can also mean a successful save. Keep any referenced upload.
    const asset = root + '/' + image
    try {
      if (!revision || (await references(s, root, [asset])).length) throw Error()
      const current = await readStream(asset, { end: 0 })
      await current.stream?.cancel()
      if (current.revision !== revision) throw Error()
      await s.api('remove', { path: asset, directory: false })
    } catch {
      s.notice(image + ' · ' + currentText('Image retained after failed import'), 'warning')
    }
    throw error
  }
}

// Prepare updates before renaming. A stale reference must never overwrite a concurrent edit.
export async function renamePage(s: API, root: string, source: string, name: string) {
  const entries: Item[] = await s.api('list', { path: root })
  const oldPath = root + '/' + source
  if (requiredFile(root, oldPath) || !isPage(name) || requiredFile(root, root + '/' + name))
    throw Error('Invalid filename')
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
    if (f.dir || (f.name !== 'index.json' && !isPage(f.name))) continue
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
    } else {
      const page = parsePage(r.text)
      let changed = false
      for (const version of page.versions)
        for (const spot of version.hotspots) {
          if (spot.target === source) {
            spot.target = name
            changed = true
          }
        }
      if (changed) text = pageText(r.text, page)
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

export async function references(s: API, root: string, paths: string[]) {
  const entries: Item[] = await s.api('list', { path: root })
  const matches = (name: string) => {
    const path = root + '/' + name.replace(/^\.\//, '')
    return paths.some((p) => path === p || path.startsWith(p + '/'))
  }
  const refs = new Set<string>()
  for (const file of entries) {
    if (
      file.dir ||
      matches(file.name) ||
      (!/\.mdx$/i.test(file.name) && file.name !== 'index.json')
    )
      continue
    if (file.blocked || file.guarded || file.sourceBlob) throw Error('Cannot open project file')
    const r = await s.api('read', { path: file.path })
    if (r.protectedFields || !r.revision) throw Error('Cannot open project file')
    if (file.name === 'index.json') {
      const index = readIndex(r.text)
      for (const n of index.canvas.nodes)
        if (typeof n.props?.src === 'string' && matches(n.props.src))
          refs.add('index.json · canvas')
      for (const card of index.board.cards ?? [])
        if (card.files?.some(matches)) refs.add('index.json · board')
    } else if (isPage(file.name)) {
      for (const version of pageReferences(parsePage(r.text), matches))
        refs.add(file.name + ' · ' + version)
    } else {
      for (const link of r.text.matchAll(/\]\(([^)#?]+)[^)]*\)/g))
        if (matches(link[1])) refs.add(file.name)
    }
  }
  return [...refs]
}
