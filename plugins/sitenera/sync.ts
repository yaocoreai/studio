import type { projectFiles } from '@studio/sdk/react'
import type { Connection } from './remote'
import type { Sources } from './theme-source'
import { openSync, syncScope } from '@sitenera/studio-runtime/sync'

export async function projectSync(
  files: ReturnType<typeof projectFiles>,
  config: Connection,
  theme: string,
  local: Sources,
  signal: AbortSignal,
  partial = false,
) {
  const name = 'sync.json'
  const entry = (await files.list('', signal)).find((row) => row.name === name)
  if (entry && (entry.guarded || entry.blocked || entry.dir)) throw Error('invalid')
  const doc = entry ? await files.read(name, signal) : undefined
  if (doc && (!doc.editableText || ('protectedFields' in doc && doc.protectedFields)))
    throw Error('invalid')
  const current = await openSync(
    doc?.text,
    await syncScope(config.url, config.siteId, theme),
    local,
    partial,
  )
  return {
    baseline: current.baseline,
    async save(next: Map<string, string>, verify: (s: AbortSignal) => Promise<void>) {
      const text = await current.serialize(next)
      if (!text) return
      await verify(signal)
      signal.throwIfAborted()
      const result = await files.save(name, text, doc?.revision)
      if (result.protectedFields || (result.text !== undefined && result.text !== text))
        throw Error('invalid')
    },
  }
}
