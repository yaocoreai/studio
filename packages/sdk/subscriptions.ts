import { whileVisible } from './visibility'

type Topic = {
  kind: 'event' | 'context' | 'setting'
  id?: string
  payload?: object
  owner?: string
  key?: string
}
type Listener = { topic: Topic; receive: (stamp: string) => void; fail: (error: unknown) => void }
const listeners = new Set<Listener>()
let controller: AbortController | undefined
let queued = false
function reconnect() {
  if (queued) return
  queued = true
  queueMicrotask(() => {
    queued = false
    controller?.abort()
    if (!listeners.size) return
    controller = new AbortController()
    const rows = [...listeners]
    for (let i = 0; i < rows.length; i += 256)
      void stream(rows.slice(i, i + 256), controller.signal)
  })
}
async function stream(rows: Listener[], signal: AbortSignal) {
  try {
    const response = await fetch('/api', {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Studio': document.querySelector<HTMLMetaElement>('meta[name=studio]')!.content,
      },
      body: JSON.stringify({
        op: 'observeChanges',
        args: { topics: rows.map((row) => row.topic) },
      }),
    })
    if (!response.ok) throw Error((await response.json()).error)
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    let partial = ''
    while (!signal.aborted) {
      const { done, value } = await reader.read()
      if (done) throw Error('PROVIDER_INACTIVE')
      const lines = (partial + value).split('\n')
      partial = lines.pop()!
      for (const line of lines) {
        const message = JSON.parse(line)
        const row = rows[message.index]
        if (signal.aborted || !listeners.has(row)) continue
        if (message.error) row.fail(Error(message.error))
        else row.receive(message.revision)
      }
    }
  } catch (error) {
    if (!signal.aborted) for (const row of rows) if (listeners.has(row)) row.fail(error)
  }
}

// Reconnect with one baseline per topic. Retain the last stamp while hidden.
export function subscribe(
  topic: Topic,
  read: (stamp: string, signal: AbortSignal, first: boolean) => void | Promise<void>,
  error?: (e: unknown) => void,
) {
  let last: string | undefined
  let failed = false
  return whileVisible((signal) => {
    if (failed) return
    let current: AbortController | undefined
    const stop = () => {
      current?.abort()
      if (listeners.delete(row)) reconnect()
    }
    const row: Listener = {
      topic,
      async receive(stamp) {
        if (stamp === last) return
        current?.abort()
        current = new AbortController()
        const request = current.signal
        try {
          await read(stamp, request, last === undefined)
          if (!request.aborted) last = stamp
        } catch (e) {
          if (!request.aborted) row.fail(e)
        }
      },
      fail(e) {
        failed = true
        stop()
        error?.(e)
      },
    }
    signal.addEventListener('abort', stop, { once: true })
    listeners.add(row)
    reconnect()
  })
}
