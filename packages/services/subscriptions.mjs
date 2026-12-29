import { check } from '../contracts/index.mjs'
import { hash } from './files.mjs'

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    )
  return value
}

// One stream per subscribing frame. Never forward inputs, file names or values.
export function subscriptions() {
  const responses = new Set()
  const listeners = new Set()
  const published = new Map()
  let sequence = 0
  const key = ({ kind, id, payload = {} }) => hash(JSON.stringify([kind, id, canonical(payload)]))
  function notify(change) {
    for (const listener of listeners) listener(change)
  }
  function publish(site, args, resolve) {
    check(['event', 'context'].includes(args?.kind) && typeof args.id === 'string', 'INVALID_INPUT')
    const { owner } = resolve(site, args)
    check(owner === site, 'PERMISSION_DENIED')
    const scope = key(args)
    published.delete(scope)
    published.set(scope, ++sequence)
    if (published.size > 4096) published.delete(published.keys().next().value)
    notify({ scope })
    return true
  }
  function observe(topics, res, read, watch) {
    check(Array.isArray(topics) && topics.length && topics.length <= 256, 'INVALID_INPUT')
    const rows = topics.map((topic, index) => {
      check(['event', 'context', 'setting'].includes(topic?.kind), 'INVALID_INPUT')
      return { topic, index, scope: key(topic), pending: true }
    })
    let closed = false,
      busy = false,
      timer,
      unwatch
    function close() {
      closed = true
      responses.delete(res)
      clearTimeout(timer)
      listeners.delete(change)
      unwatch?.()
    }
    function change(signal) {
      for (const row of rows) {
        const { topic } = row
        if (row.failed || (row.explicit && !signal.scope)) continue
        if (signal.scope && row.scope !== signal.scope) continue
        if (
          signal.setting &&
          (topic.kind !== 'setting' || topic.owner !== signal.owner || topic.key !== signal.setting)
        )
          continue
        if (!signal.setting && topic.kind === 'setting') continue
        if (signal.state && (topic.payload?.project || topic.payload?.path)) continue
        if (signal.files) {
          const path = topic.payload?.project || topic.payload?.path
          if (typeof path !== 'string') continue
          if (
            !signal.files.some(
              (e) =>
                e.type === 'reset' ||
                e.path === path ||
                e.path.startsWith(path + '/') ||
                path.startsWith(e.path + '/'),
            )
          )
            continue
        }
        row.pending = true
      }
      if (!busy && !timer && rows.some((r) => r.pending)) timer = setTimeout(flush, 32)
    }
    async function flush() {
      timer = undefined
      busy = true
      for (const row of rows) {
        if (closed) return
        if (!row.pending || row.failed) continue
        row.pending = false
        const stamp = published.get(row.scope)
        let message
        try {
          const result = await read(row.topic, () => {
            row.explicit = true
          })
          if (closed) return
          const revision = hash(JSON.stringify([result, stamp]))
          if (row.last === revision) continue
          row.last = revision
          message = { index: row.index, revision }
        } catch (error) {
          row.failed = true
          row.pending = false
          message = { index: row.index, error: error.message }
        }
        if (closed) return
        if (res.writableNeedDrain) return res.end()
        res.write(JSON.stringify(message) + '\n')
      }
      busy = false
      if (rows.every((row) => row.failed)) return res.end()
      if (
        !unwatch &&
        rows.some(
          ({ topic, failed, explicit }) =>
            !failed && !explicit && topic.kind !== 'setting' && (topic.payload?.project || topic.payload?.path),
        )
      )
        unwatch = watch((files) => change({ files }))
      if (rows.some((row) => row.pending && !row.failed)) timer = setTimeout(flush, 32)
    }
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' })
    res.once('close', close)
    responses.add(res)
    listeners.add(change)
    void flush()
  }
  return {
    observe,
    publish,
    stamp: topic => published.get(key(topic)),
    notify,
    close: () => {
      for (const res of responses) res.end()
    },
  }
}
