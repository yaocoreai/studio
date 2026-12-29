// One observer per isolated frame, including retained frames outside the viewport.
const subscribers = new Set<(visible: boolean) => void>()
let observer: IntersectionObserver | undefined
let visible = false
let intersecting = false
let suspended = false

function update() {
  const next = !suspended && intersecting && !document.hidden
  if (next === visible) return
  visible = next
  for (const subscriber of subscribers) subscriber(next)
}
function hide() {
  suspended = true
  update()
}
function show() {
  suspended = false
  update()
}
function connect() {
  suspended = false
  intersecting = typeof IntersectionObserver === 'undefined'
  if (!intersecting) {
    const instance = new IntersectionObserver((entries) => {
      if (observer !== instance) return
      intersecting = entries[entries.length - 1].isIntersecting
      update()
    })
    observer = instance
    observer.observe(document.documentElement)
  }
  document.addEventListener('visibilitychange', update)
  window.addEventListener('pagehide', hide)
  window.addEventListener('pageshow', show)
  update()
}
export function whileVisible(start: (signal: AbortSignal) => void) {
  if (!subscribers.size) connect()
  let current: AbortController | undefined
  const listener = (active: boolean) => {
    if (active && !current) {
      current = new AbortController()
      start(current.signal)
    } else if (!active) {
      current?.abort()
      current = undefined
    }
  }
  subscribers.add(listener)
  listener(visible)
  return () => {
    if (!subscribers.delete(listener)) return
    listener(false)
    if (!subscribers.size) {
      observer?.disconnect()
      observer = undefined
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', show)
      visible = false
    }
  }
}
