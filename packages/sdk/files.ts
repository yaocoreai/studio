export type Change = {
  path: string
  type: 'create' | 'change' | 'delete' | 'reset'
}
async function request(url: string, options: RequestInit) {
  const headers = new Headers(options.headers)
  headers.set('X-Studio', document.querySelector<HTMLMetaElement>('meta[name=studio]')!.content)
  const res = await fetch(url, {
    ...options,
    headers,
    method: 'POST',
    redirect: 'error',
  })
  if (!res.ok) throw Error((await res.json()).error)
  return res
}
export function requestProvider(endpoint: string, options: RequestInit) {
  if (!/^\/[a-z][a-z0-9-]*$/.test(endpoint)) throw Error("Invalid service path")
  return request(endpoint, options)
}

export async function previewAsset(name: string) {
  if (!/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.m?js$/.test(name)) throw Error("Invalid resource path")
  const nonce = document.querySelector<HTMLMetaElement>('meta[name=frame]')!.content
  const response = await fetch('/' + name, { redirect: 'error' })
  if (!response.ok) throw Error("Preview runtime unavailable")
  return { nonce, source: await response.text() }
}

/** Requires download and read permission. Protected content remains filtered or encrypted. */
export async function readStream(
  path: string,
  { start = 0, end, signal, guarded = false }: {
    start?: number
    end?: number
    signal?: AbortSignal
    guarded?: boolean
  } = {},
) {
  const q = new URLSearchParams({ path, start: String(start) })
  if (guarded) q.set('guarded', '1')
  if (end != null) q.set('end', String(end))
  const r = await request('/download?' + q, { signal })
  return {
    stream: r.body!,
    revision: r.headers.get('X-Revision')!,
    size: Number(r.headers.get('X-Size')),
  }
}
/** Requires upload and write permission. Handle read-only and version conflicts. */
export async function writeStream(
  path: string,
  body: Blob | ReadableStream<Uint8Array>,
  revision = '',
  signal?: AbortSignal,
): Promise<{ revision: string; sha256: string }> {
  // HTTP/1 loopback requires a known length. Never stage unfiltered bytes in OPFS.
  let payload: Blob | ArrayBuffer
  if (body instanceof Blob) payload = body
  else {
    signal?.throwIfAborted()
    const stream = signal ? body.pipeThrough(new TransformStream(), { signal }) : body
    payload = await new Response(stream).arrayBuffer()
    signal?.throwIfAborted()
  }
  return (
    await request('/upload?' + new URLSearchParams({ path }), {
      body: payload,
      signal,
      headers: { 'X-Revision': revision },
    })
  ).json()
}
const listeners = new Set<(events: Change[]) => void>()
let current: AbortController | undefined
function deliver(batch: Change[]) {
  for (const fn of listeners) {
    try {
      fn(batch)
    } catch (e) {
      console.error(e)
    }
  }
}
async function listen(signal: AbortSignal, channel?: BroadcastChannel) {
  while (!signal.aborted) {
    try {
      const reader = (await request('/watch', { signal }))
        .body!.pipeThrough(new TextDecoderStream())
        .getReader()
      let partial = ''
      while (!signal.aborted) {
        const { done, value } = await reader.read()
        if (done) break
        const lines = (partial + value).split('\n')
        partial = lines.pop()!
        for (const line of lines) {
          if (signal.aborted) return
          const batch: Change[] = JSON.parse(line)
          channel?.postMessage(batch)
          deliver(batch)
        }
      }
    } catch {}
    if (!signal.aborted)
      await new Promise<void>((resolve) => {
        function finish() {
          clearTimeout(timer)
          signal.removeEventListener('abort', finish)
          resolve()
        }
        const timer = setTimeout(finish, 1200)
        signal.addEventListener('abort', finish)
      })
  }
}
// Each plugin has its own random origin. Only one document in that origin
// holds the HTTP stream. Closing its frame hands the lock to the next waiter.
async function shareWatch(signal: AbortSignal) {
  if (!navigator.locks || typeof BroadcastChannel === 'undefined') return listen(signal)
  const name = 'studio.file-watch'
  let channel: BroadcastChannel | undefined
  try {
    channel = new BroadcastChannel(name)
    channel.onmessage = ({ data }) => {
      if (!signal.aborted && Array.isArray(data)) deliver(data)
    }
    signal.addEventListener('abort', () => channel?.close(), { once: true })
    const own = () => listen(signal, channel)
    await navigator.locks.request(name, { ifAvailable: true }, (lock) => {
      if (signal.aborted) return
      if (lock) return own()
      // Only late joiners missed the initial server reset. The lock owner
      // receives it directly, so avoid reloading every view twice.
      deliver([{ path: '', type: 'reset' }])
      return navigator.locks.request(name, { signal }, own)
    })
  } catch (error) {
    if (signal.aborted) return
    channel?.close()
    console.warn("Cannot share file watcher", error)
    await listen(signal)
  }
}
/** Requires watch and read permission. Dispose the returned subscription on unmount. */
export function watchFiles(fn: (events: Change[]) => void) {
  const listener = (events: Change[]) => fn(events)
  listeners.add(listener)
  if (!current) {
    current = new AbortController()
    void shareWatch(current.signal)
  }
  return () => {
    listeners.delete(listener)
    if (!listeners.size) {
      current?.abort()
      current = undefined
    }
  }
}

/** Requires a declared portable format and pack/read or unpack/write grants. */
export function projectArchive(path: string, body?: Blob, signal?: AbortSignal) {
  return request((body ? '/unpack?' : '/pack?') + new URLSearchParams({ path }), { body, signal })
}

/** Requires archive access. Only available to authorized providers. */
export function directoryArchive(path: string) {
  return request('/archive?' + new URLSearchParams({ path }), {})
}
