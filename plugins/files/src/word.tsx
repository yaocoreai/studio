import { useData } from '@studio/sdk/react'
import { LoadingState } from '@studio/ui'
import { UnsupportedFile } from './file-summary'

async function renderWord(bytes: Uint8Array, signal: AbortSignal) {
  const [{ renderAsync }, { officePackage }] = await Promise.all([
    import('docx-preview'),
    import('./office-package'),
  ])
  signal.throwIfAborted()
  const container = document.implementation.createHTMLDocument().body
  await renderAsync(officePackage(bytes, 'word').archive, container, undefined, {
    useBase64URL: true,
    renderAltChunks: false,
    ignoreLastRenderedPageBreak: false,
    renderHeaders: true,
    renderFooters: true,
    renderFootnotes: true,
    renderEndnotes: true,
  })
  signal.throwIfAborted()
  // Document CSS and links must never reach the plugin toolbar or navigate the explorer.
  container.querySelectorAll('a, [href]').forEach((el) => el.removeAttribute('href'))
  container
    .querySelectorAll('script,iframe,object,embed,link,base,meta,form')
    .forEach((el) => el.remove())
  if (!container.querySelector('section')) throw Error('Invalid document format')
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
  <style>body{margin:0;background:#e4e4e7} .docx-wrapper{min-width:max-content;padding:16px!important;background:transparent!important}
  section.docx{color:#18181b;box-shadow:0 1px 5px #0002!important;margin-bottom:16px!important}</style>${container.innerHTML}`
}

export function Word({ bytes, zoom }: { bytes: Uint8Array; zoom: number }) {
  const { data, error } = useData((signal) => renderWord(bytes, signal), [bytes])
  if (error) return <UnsupportedFile />
  if (!data) return <LoadingState>Reading…</LoadingState>
  return (
    <iframe
      sandbox=""
      referrerPolicy="no-referrer"
      title="DOCX"
      srcDoc={data}
      style={{ zoom: zoom / 100, width: '100%', height: '100%', border: 0, minHeight: 0 }}
    />
  )
}
