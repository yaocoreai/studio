// Each document manages only its own elements. Radix handles focus within a
// document. The parent activates the iframe before inviting its first focus.
type Entry = { node: HTMLElement; trigger: HTMLElement | null; veil?: HTMLElement | null }
const stack: Entry[] = []
const held = new Set<HTMLElement>()
function sync() {
  const top = stack.at(-1)?.node
  const blocked = new Set<HTMLElement>()
  if (top instanceof HTMLIFrameElement)
    for (const sibling of top.parentElement?.children ?? []) {
      if (
        sibling instanceof HTMLElement &&
        sibling !== top &&
        !sibling.matches('[data-toast-viewport]')
      )
        blocked.add(sibling)
    }
  stack.forEach(({ node, veil }, i) => {
    if (node !== top) blocked.add(node)
    if (veil) veil.style.zIndex = String(40 + i * 2)
    const wrapper = node.parentElement?.matches('[data-radix-popper-content-wrapper]')
      ? node.parentElement
      : node
    wrapper.style.zIndex = String(41 + i * 2)
  })
  for (const el of held)
    if (!blocked.has(el)) {
      el.inert = false
      held.delete(el)
    }
  for (const el of blocked)
    if (!el.inert) {
      held.add(el)
      el.inert = true
    }
  window.dispatchEvent(new Event('studio-layers'))
}
export function layerRef(node: HTMLElement | null) {
  if (!node) return
  const previous = node.previousElementSibling
  const entry: Entry = {
    node,
    trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    veil: previous instanceof HTMLElement && previous.matches('.veil') ? previous : null,
  }
  node.dataset.studioLayer = ''
  stack.push(entry)
  sync()
  if (node instanceof HTMLIFrameElement) node.focus()
  return () => {
    const index = stack.indexOf(entry)
    if (index < 0) return
    delete node.dataset.studioLayer
    stack.splice(index, 1)
    sync()
    if (index !== stack.length) return
    // Inert temporarily blurs a trigger inside the previous dialog.
    if (!(node instanceof HTMLIFrameElement)) {
      const trigger = entry.trigger
      if (trigger && stack.at(-1)?.node.contains(trigger))
        queueMicrotask(() => {
          if (trigger.isConnected && !trigger.closest('[inert]'))
            trigger.focus({ preventScroll: true })
        })
      return
    }
    const next =
      entry.trigger?.isConnected && !entry.trigger.closest('[inert]')
        ? entry.trigger
        : stack.at(-1)?.node
    next?.focus({ preventScroll: true })
  }
}

// Radix installs capture listeners in an effect. During a transition the
// previous layer may still own that listener. Let the focused dialog handle
// this key during bubbling instead, without swallowing editor-owned Escape.
const deferred = new WeakSet<KeyboardEvent>()
export function deferDialogEscape(event: KeyboardEvent) {
  if (event.defaultPrevented || !(event.target instanceof Element)) return
  const layer = event.target.closest('[data-studio-layer]')
  if (!layer?.matches('.modal')) return
  deferred.add(event)
  event.preventDefault()
}
export function dialogEscape(event: React.KeyboardEvent) {
  const key = event.nativeEvent
  return (
    key.key === 'Escape' &&
    !key.isComposing &&
    key.keyCode !== 229 &&
    (!event.defaultPrevented || deferred.delete(key)) &&
    event.target instanceof Element &&
    event.target.closest('[data-studio-layer]') === event.currentTarget
  )
}
