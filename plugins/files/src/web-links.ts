import { followLink, indexHeadings, jumpTo } from './document-links'

// This nonce-authorized listener runs before any untrusted markup in an opaque frame.
document.addEventListener('DOMContentLoaded', () => indexHeadings(document))
document.addEventListener(
  'click',
  (event) =>
    followLink(event, (href) => {
      if (href.length <= 2048) parent.postMessage({ documentLink: href }, '*')
    }),
  true,
)
window.addEventListener('message', (event) => {
  if (event.source !== parent || typeof event.data?.heading !== 'string') return
  // Let initial layout and the browser's scroll restoration finish first.
  requestAnimationFrame(() => jumpTo(event.data.heading))
})
