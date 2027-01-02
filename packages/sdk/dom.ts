import * as core from './core'
export type Props = Record<string, unknown>
export type Context = {
  props: Props
  state: Props
  signal: AbortSignal
  sdk: typeof core
}
export type Lifecycle = {
  update?(props: Props, state: Props): void
  suspend?(): void
  resume?(): void
  dispose?(): void
}
export type View = {
  id: string
  slot: string
  mount(element: HTMLElement, context: Context): Lifecycle | void
}
export function mountView(element: HTMLElement, view: View, props: Props, state: Props) {
  const controller = new AbortController()
  const context = { props, state, signal: controller.signal, sdk: core }
  let instance: Lifecycle
  try {
    instance = view.mount(element, context) ?? {}
  } catch (error) {
    controller.abort()
    throw error
  }
  const stop = core.whileVisible((signal) => {
    instance.resume?.()
    signal.addEventListener('abort', () => instance.suspend?.(), {
      once: true,
    })
  })
  return {
    update(next: Props, snapshot: Props) {
      if (controller.signal.aborted) return
      context.props = next
      context.state = snapshot
      instance.update?.(next, snapshot)
    },
    dispose() {
      if (controller.signal.aborted) return
      controller.abort()
      stop()
      try {
        instance.dispose?.()
      } finally {
        element.replaceChildren()
      }
    },
  }
}
export function start(id: string, views: View[]) {
  const shell = 'http://127.0.0.1:' + location.port
  const index = Number(location.hash.slice(1))
  let props: Props | undefined,
    state: any,
    source = '',
    current: ReturnType<typeof mountView> | undefined
  const connectionId = crypto.randomUUID()
  const send = (type: string) => window.top!.postMessage({ type, connectionId }, shell)
  function receive(e: MessageEvent) {
    if (e.source === window.top && e.origin === shell && e.data?.type === 'state')
      state = e.data.data
    else if (e.source === parent && e.data?.type === 'props') {
      props = e.data.props
      source = e.origin
    } else return
    if (
      !state ||
      !props ||
      !(source === shell || state.plugins.some((p: any) => p.origin === source))
    )
      return
    const row = state.bundled[id]?.[index]
    const view = views.find((v) => v.id === row?.id && v.slot === row?.slot)
    if (!view) throw Error('Undeclared DOM view')
    if (current) return current.update(props, state)
    document.documentElement.dataset.surface = row.surface || 'page'
    current = mountView(document.getElementById('root')!, view, props, state)
    send('state-ready')
  }
  window.addEventListener('message', receive)
  window.addEventListener('pagehide', (e) => {
    if (e.persisted) return
    window.removeEventListener('message', receive)
    try {
      current?.dispose()
    } finally {
      send('disconnect')
    }
  })
  send('connect')
}
export {connectStudio,bindStudioEmbed,type EmbedCapability} from './overlay'
export {connectPreview,openPreviewChannel} from './preview'

export { getEmbedRuntime, installEmbedRuntime, type EmbedRuntime, type EmbedState } from './embed-runtime'
