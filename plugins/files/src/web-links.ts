import { connectPreview } from '@studio/sdk/dom'
import { followLink, indexHeadings, jumpTo } from './document-links'

// This nonce-authorized listener runs before any untrusted markup in an opaque frame.
document.addEventListener('DOMContentLoaded', () => indexHeadings(document))
document.addEventListener(
  'click',
  (event) =>
    followLink(event, (href) => {
      if (href.length <= 2048) host.send({ documentLink: href })
    }),
  true,
)
const host = connectPreview((event) => {
  if (typeof event.data?.heading !== 'string') return
  // Let initial layout and the browser's scroll restoration finish first.
  requestAnimationFrame(() => jumpTo(event.data.heading))
})
