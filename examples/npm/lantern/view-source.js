import { call, requestProvider, watchFiles } from '@studio/sdk'
function mount(root, { props, signal }) {
  let path = props.item.path,
    pending,
    deps = new Set([path]),
    paused = false
  const frame = document.createElement('iframe')
  frame.title = 'Lantern'
  frame.sandbox = 'allow-scripts allow-same-origin'
  frame.style = 'border:none;width:100%;height:100vh'
  call({ contract: 'service.list', version: 1 }, {}, signal)
    .then(({ ids }) => {
      frame.dataset.services = ids.join(' ')
    })
    .catch(() => {
      frame.dataset.services = ''
    })
  async function load() {
    if (paused || signal.aborted) return
    pending?.abort()
    const ctrl = (pending = new AbortController())
    try {
      const page = await (
        await requestProvider('/lantern', {
          body: JSON.stringify({ path }),
          signal: ctrl.signal,
        })
      ).json()
      if (ctrl.signal.aborted) return
      deps = new Set([path, ...page.dependencies])
      frame.src = page.url
      root.replaceChildren(frame)
    } catch (e) {
      if (!ctrl.signal.aborted) root.textContent = e.message
    }
  }
  const unwatch = watchFiles((events) => {
    if (events.some((e) => deps.has(e.path))) load()
  })
  load()
  return {
    update(p) {
      if (path !== p.item.path) {
        path = p.item.path
        load()
      }
    },
    suspend() {
      paused = true
      pending?.abort()
    },
    resume() {
      if (paused) {
        paused = false
        load()
      }
    },
    dispose() {
      pending?.abort()
      unwatch()
    },
  }
}
export default ['component', 'widget'].map((id) => ({
  slot: 'resource.views',
  id,
  mount,
}))
