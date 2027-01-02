import { startSession } from './sdk.mjs'
import { createClient } from './mac-app.mjs'
if (!process.send) throw Error('Missing parent')
try {
  const target = process.argv[2]
  const opts =
    target === 'empty'
      ? {}
      : target?.startsWith('studio://')
        ? { resource: target }
        : { root: target ?? process.cwd() }
  const { port } = await startSession(createClient(), opts)
  process.send({ port })
} catch (error) {
  process.send({ error: error.message }, () => process.exit(1))
}
