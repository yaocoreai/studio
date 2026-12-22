import { useEffect, useRef } from 'react'
import { previewAsset, useResourceLink, useData, type Item } from '@studio/sdk'
import { ErrorState, LoadingState } from '@studio/ui'

export function WebDocument({ bytes, item }: { bytes: Uint8Array; item: Item }) {
  const navigate = useResourceLink()
  const frame = useRef<HTMLIFrameElement>(null)
  const { data, error } = useData(async () => {
    const { nonce, source } = await previewAsset('links.js')
    const policy = `default-src 'none'; base-uri 'none'; form-action 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'`
    return (
      `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}"><script nonce="${nonce}">${source.replace(/<\/script/gi, '<\\/script')}</script>` +
      new TextDecoder().decode(bytes)
    )
  }, [bytes])
  useEffect(() => {
    if (item.sourceBlob || item.guarded || item.blocked) return
    function receive(event: MessageEvent) {
      if (
        frame.current &&
        event.source === frame.current.contentWindow &&
        navigator.userActivation?.isActive &&
        typeof event.data?.documentLink === 'string'
      ) {
        navigate(item.path, event.data.documentLink)
      }
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [item.sourceBlob, item.guarded, item.blocked, item.path, navigate])
  function jump() {
    if (item.fragment) frame.current?.contentWindow?.postMessage({ heading: item.fragment }, '*')
  }
  useEffect(jump, [item.fragment, item.navigationId])
  if (error) return <ErrorState>{error}</ErrorState>
  if (!data) return <LoadingState>Reading…</LoadingState>
  return (
    <iframe
      ref={frame}
      title={item.name}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      className="plugin-frame bg-white"
      srcDoc={data}
      onLoad={jump}
    />
  )
}
