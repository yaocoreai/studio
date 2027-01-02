import React, { useEffect, useState } from 'react'
import { StudioEmbed, requestProvider, watchFiles, type Item } from '@studio/sdk/react'
import { ErrorState, LoadingState } from '@studio/ui'

function Preview({ item }: { item: Item }) {
  const [url, show] = useState('')
  const [error, fail] = useState('')
  useEffect(() => {
    let deps = new Set([item.path])
    let pending: AbortController | undefined
    async function reload() {
      pending?.abort()
      const controller = (pending = new AbortController())
      try {
        const response = await requestProvider('/web-preview', {
          body: JSON.stringify({ path: item.path }),
          signal: controller.signal,
        })
        const page = await response.json()
        if (controller.signal.aborted) return
        if (!page.url) throw Error(page.error || 'Cannot preview file')
        deps = new Set([item.path, ...page.dependencies])
        show(page.url)
        fail('')
      } catch (e) {
        if (!controller.signal.aborted) fail(String(e))
      }
    }
    void reload()
    const stop = watchFiles((events) => {
      if (events.some((e) => e.type === 'reset' || deps.has(e.path))) void reload()
    })
    return () => {
      stop()
      pending?.abort()
    }
  }, [item.path])
  if (error) return <ErrorState>{error}</ErrorState>
  if (!url) return <LoadingState>Preparing preview…</LoadingState>
  return (
    <StudioEmbed
      environment
      origin={new URL(url).origin}
      capabilities={['notice', 'choose', 'hint']}
      className="plugin-frame"
      title="Web preview"
      sandbox="allow-scripts allow-same-origin allow-pointer-lock"
      referrerPolicy="no-referrer"
      allow="fullscreen; gamepad"
      src={url}
    />
  )
}
export default [
  {
    slot: 'resource.views',
    id: 'html',
    title: 'Web preview',
    role: 'alternative',
    viewerCapabilities: { preview: true },
    match: { dir: false, extensions: ['.html', '.htm'] },
    view: Preview,
  },
  {
    slot: 'resource.views',
    id: 'component',
    title: 'Component preview',
    role: 'alternative',
    viewerCapabilities: { preview: true },
    match: { dir: false, extensions: ['.jsx', '.tsx', '.js', '.mjs', '.ts'] },
    view: Preview,
  },
]
