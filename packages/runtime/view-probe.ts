// An opt-in, content-free observation. A plugin can report only for its own
// origin. Rendering is diagnostic evidence, never an authorization signal.
export function observeView(port: MessagePort) {
  const root = document.getElementById('root')
  if (!root) return port.close()
  const observer = new IntersectionObserver(([entry]) => {
    const visible =
      entry.isIntersecting &&
      entry.intersectionRect.width > 0 &&
      entry.intersectionRect.height > 0 &&
      !document.hidden &&
      Array.from(root.children).some((node) => node.getClientRects().length > 0)
    const state = root.querySelector<HTMLElement>('[data-studio-check]')?.dataset.studioCheck
    port.postMessage(
      visible && state !== 'pending'
        ? state === 'ready' || state === 'failed'
          ? state
          : true
        : false,
    )
    finish()
  })
  const finish = () => {
    clearTimeout(timer)
    observer.disconnect()
    port.close()
  }
  const timer = setTimeout(finish, 500)
  observer.observe(root)
}

export async function probeView(
  path: string,
  expires: number,
  connections: Map<Window, { origin: string; resourcePath?: string }>,
  owner: (origin: string) => string | undefined,
) {
  while (Date.now() < expires - 650) {
    const frames = [...connections].filter(
      ([win, c]) => !win.closed && c.resourcePath === path && owner(c.origin),
    )
    const results = await Promise.all(
      frames.slice(0, 16).map(
        ([win, c]) =>
          new Promise<{ viewer: string; ready?: boolean } | undefined>((resolve) => {
            const { port1, port2 } = new MessageChannel()
            let outcome: { ready?: boolean } = {}
            const finish = (id?: string) => {
              clearTimeout(timer)
              port1.close()
              resolve(id ? { viewer: id, ...outcome } : undefined)
            }
            const timer = setTimeout(finish, 550)
            port1.onmessage = (event) => {
              if (event.data === 'failed' || event.data === 'ready')
                outcome = { ready: event.data === 'ready' }
              finish(
                (event.data === true || outcome.ready !== undefined) &&
                  connections.get(win) === c &&
                  c.resourcePath === path &&
                  !win.closed
                  ? owner(c.origin)
                  : undefined,
              )
            }
            win.postMessage({ type: 'probeView' }, c.origin, [port2])
          }),
      ),
    )
    const visible = results.filter(Boolean)
    if (visible.length === 1) return visible[0]
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
}
