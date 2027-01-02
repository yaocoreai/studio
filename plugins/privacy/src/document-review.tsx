import { Shadcn as UiKit, LoadingState, ErrorState, Button, Input } from '@studio/ui'
import { AiReview } from './ai'
import { useState } from 'react'
import { useData } from '@studio/sdk/react'

export function DocumentReview({
  token,
  blob,
  name,
  save,
}: {
  token: string
  blob: Blob
  name: string
  save: (blob: Blob, name: string) => void
}) {
  const [query, search] = useState(''),
    [replacement, replace] = useState('***')
  const [changes, set] = useState<Record<string, string>>({})
  const { data, error } = useData(async () => {
    const { unzipSync, zipSync, strFromU8, strToU8 } = await import('fflate')
    let count = 0,
      total = 0
    const archive = unzipSync(new Uint8Array(await blob.arrayBuffer()), {
      filter(row) {
        total += row.originalSize
        if (
          total > 64 * 1024 * 1024 ||
          ++count > 4096 ||
          /(^|\/)(?:\.\.|__proto__)(\/|$)|^\/|\\|vbaProject|embeddings\//i.test(row.name)
        )
          throw Error("Embedded objects, invalid paths or oversized content")
        return true
      },
    })
    const paragraphs: { key: string; path: string; original: string; nodes: Element[] }[] = []
    const docs = new Map<string, Document>()
    for (const [path, part] of Object.entries(archive)) {
      if (!/^(word|ppt|xl)\/.+\.xml$/i.test(path)) continue
      const xml = strFromU8(part)
      if (/<!DOCTYPE/i.test(xml)) throw Error("Unsupported document format")
      const doc = new DOMParser().parseFromString(xml, 'application/xml')
      if (doc.querySelector('parsererror')) throw Error("Cannot read document XML")
      const roots = ['p', 'si', 'is'].flatMap((key) =>
        Array.from(doc.getElementsByTagNameNS('*', key)),
      )
      for (const root of roots) {
        const nodes = Array.from(root.getElementsByTagNameNS('*', 't'))
        const original = nodes.map((node) => node.textContent).join('')
        if (original.trim())
          paragraphs.push({ path, key: path + '#' + paragraphs.length, original, nodes })
      }
      docs.set(path, doc)
    }
    return {
      paragraphs,
      export(updated: Record<string, string>) {
        const touched = new Set<string>()
        const files = { ...archive }
        const backups = new Map<Element, string>()
        try {
          for (const { path, key, original, nodes } of paragraphs) {
            const value = updated[key] ?? original
            if (value === original) continue
            touched.add(path)
            let offset = 0
            const lengths = nodes.map((node) => node.textContent?.length || 0)
            nodes.forEach((node, i) => {
              backups.set(node, node.textContent || '')
              node.textContent = value.slice(
                offset,
                i === nodes.length - 1 ? undefined : offset + lengths[i],
              )
              offset += lengths[i]
            })
          }
          for (const path of touched)
            files[path] = strToU8(new XMLSerializer().serializeToString(docs.get(path)!))
          return new Blob([new Uint8Array(zipSync(files))])
        } finally {
          for (const [node, text] of backups) node.textContent = text
        }
      },
    }
  }, [blob])
  if (!data || error)
    return error ? <ErrorState>{error}</ErrorState> : <LoadingState>Reading…</LoadingState>
  const filtered = data.paragraphs.filter(
    (row) => !query || (changes[row.key] ?? row.original).includes(query),
  )
  return (
    <div className="grid gap-2">
      <b>{name}</b>
      <p>
        Only recognized body text is modified. Check numbers, formulas, comments, images, attachments and metadata separately. Review each exported page.
      </p>
      <Input value={query} onChange={(e) => search(e.target.value)} placeholder={"Find source text"} />
      <small>Redact all matching paragraphs ({filtered.length} ). Narrow the scope with Find.</small>
      <AiReview
        scope="document"
        token={token}
        source={filtered.map((r) => changes[r.key] ?? r.original).join('\n')}
        apply={(replaceText) => {
          const next = { ...changes }
          for (const row of filtered) next[row.key] = replaceText(changes[row.key] ?? row.original)
          set(next)
          search('')
        }}
      />
      <Input value={replacement} onChange={(e) => replace(e.target.value)} placeholder={"Replace with"} />
      <Button
        variant="outline"
        disabled={!query || !filtered.length}
        onClick={() => {
          const next = { ...changes }
          for (const row of filtered)
            next[row.key] = (changes[row.key] ?? row.original).split(query).join(replacement)
          set(next)
          search('')
        }}
      >
        Replace matches ({filtered.length}  paragraphs)
      </Button>
      <div className="max-h-64 overflow-auto">
        {filtered.slice(0, 200).map((row) => (
          <label key={row.key} className="block">
            <small>{row.key}</small>
            <UiKit.Textarea
              className="w-full p-2 border"
              value={changes[row.key] ?? row.original}
              onChange={(e) => set({ ...changes, [row.key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      {filtered.length > 200 && <small>Showing the first 200 paragraphs. Refine your search.</small>}
      <Button
        variant="outline"
        disabled={!Object.keys(changes).length}
        onClick={() => save(data.export(changes), 'review-' + name)}
      >
        Export copy for layout review
      </Button>
    </div>
  )
}
