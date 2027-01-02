import { check } from '../contracts/index.mjs'
import { approvedServer } from './server-consent.mjs'
import { serverWorker } from './server-worker.mjs'

export function mountProvider(source) {
  check(approvedServer(source), 'Server grant required')
  const { row } = source
  const { extension, config, version, required, search } = row.meta.mount
  const write = row.meta.permissions.includes('write')
  return {
    id: row.id,
    row,
    extension,
    config,
    version,
    required,
    write,
    search: search ?? 'self',
    async mount({ signal, ...input }) {
      signal.throwIfAborted()
      const worker = serverWorker(row, input, () => !signal.aborted && approvedServer(source))
      function dispose() {
        signal.removeEventListener('abort', dispose)
        worker.host.close()
      }
      signal.addEventListener('abort', dispose, { once: true })
      async function call(method, ...args) {
        check(worker.running(), 'PROVIDER_UNAVAILABLE')
        try {
          return await worker.invoke(method, ...args)
        } catch (error) {
          if (!worker.running() || error.message === 'Server worker timeout') dispose()
          throw error
        }
      }
      try {
        await worker.host.bind({})
        const { identity, writable, searchable } = await call('describe')
        return {
          identity,
          list: (path) => call('list', path),
          read: (path) => call('read', path),
          search: searchable ? (path, opts) => call('search', path, opts) : undefined,
          write: writable && write ? (...args) => call('write', ...args) : undefined,
          dispose,
        }
      } catch (error) {
        dispose()
        throw error
      }
    },
  }
}
