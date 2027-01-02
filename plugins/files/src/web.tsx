import {documentAssets} from './document-assets'
import { useEffect } from 'react'
import { usePreviewChannel, useStudio, previewAsset, useResourceLink, useData, type Item } from '@studio/sdk/react'
import { ErrorState, LoadingState } from '@studio/ui'

export function WebDocument({ bytes, item }: { bytes: Uint8Array; item: Item }) {
  const navigate = useResourceLink()
  const {root}=useStudio()
  const { data, error } = useData(async signal => {
    const { nonce, source } = await previewAsset('links.js')
    const policy = `default-src 'none'; base-uri 'none'; form-action 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'`
    return (
      `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}"><script nonce="${nonce}">${source.replace(/<\/script/gi, '<\\/script')}</script>` +
      (item.sourceBlob || item.blocked || item.guarded ? new TextDecoder().decode(bytes) :
        await documentAssets(new TextDecoder().decode(bytes),item.path,root,signal))
    )
  }, [bytes,item.path,root])
  const channel = usePreviewChannel(({ data }) => {
    if (item.sourceBlob || item.guarded || item.blocked) return
    if (navigator.userActivation?.isActive && typeof data?.documentLink === 'string' &&
        data.documentLink.length <= 2048) navigate(item.path, data.documentLink)
  })
  function jump() {
    if (item.fragment) channel.send({ heading: item.fragment })
  }
  useEffect(jump, [item.fragment, item.navigationId])
  if (error) return <ErrorState>{error}</ErrorState>
  if (!data) return <LoadingState>Reading…</LoadingState>
  return (
    <iframe
      key={data}
      title={item.name}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      className="plugin-frame bg-white"
      srcDoc={data}
      onLoad={event => { channel.open(event.currentTarget); jump() }}
    />
  )
}
