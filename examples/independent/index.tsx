import {
  Slot,
  previewAsset,
  requestProvider,
  useExtensionServices,
  useCommand,
  useStudio,
  useKeybinding,
  useResources,
  type ResourceNode,
} from '@studio/sdk/react'
import { Button, Input, Textarea } from '@studio/ui'
import { useEffect, useState } from 'react'

type Doc = { text: string; revision: string; editableText: boolean }
function Preview({ uri, revision }: { uri: string; revision: string }) {
  const [html, set] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    Promise.all([
      previewAsset('preview.js'),
      requestProvider('/render-mdx', { body: JSON.stringify({ uri }), signal }).then((r) =>
        r.json(),
      ),
    ])
      .then(([{ nonce }, { script }]) => {
        if (!signal.aborted)
          set(
            '<div id="app"></div><script nonce="' +
              nonce +
              '">' +
              script.replace(/<\/script/gi, '<\\/script') +
              '</script>',
          )
      })
      .catch(() => {
        if (!signal.aborted) set('Preview failed')
      })
    return () => controller.abort()
  }, [uri, revision])
  return <iframe sandbox="allow-scripts" title="Model preview" height={270} srcDoc={html} />
}
function App() {
  const studio = useStudio()
  const services = useExtensionServices()
  const [status, setStatus] = useState('')
  const files = useResources()
  const [target, setTarget] = useState('')
  const [folder, setFolder] = useState('')
  const [items, list] = useState<ResourceNode[]>([])
  const [selected, select] = useState('')
  const [doc, show] = useState<Doc>()
  const [text, edit] = useState('')
  const [message, notice] = useState('')
  const [busy, wait] = useState(false)
  const dirty = doc && text !== doc.text
  const [help, toggle] = useState(false)
  useKeybinding('shell.help', () => toggle((v) => !v))
  useCommand('shell.open', (items) => {
    if (busy || dirty) throw Error('Unsaved changes')
    setTarget(items[0].path)
    return items.map(() => 'opened')
  })
  useEffect(() => {
    void services
      .call('backend.status', {})
      .then((value) => setStatus(String(value)))
      .catch(() => setStatus('Unavailable'))
    void files.initialUri().then((uri) => setTarget(uri ?? ''))
  }, [])
  async function run(action: () => Promise<void>) {
    wait(true)
    notice('')
    try {
      await action()
    } catch {
      notice('Operation failed. Check permissions and revision.')
    } finally {
      wait(false)
    }
  }
  async function browse(uri: string) {
    const page = await files.list({ uri })
    list(page.items)
    setFolder(uri)
    show(undefined)
  }
  async function read(uri: string) {
    const next = (await files.call('read', uri)) as Doc
    show(next)
    edit(next.text)
    select(uri)
  }
  return (
    <main className="space-y-3 p-4">
      <h1>Field notes</h1>
      <Slot
        name="resource.views"
        item={{ path: 'sample.private', name: 'sample.private', dir: false, guarded: true }}
      />
      <Button onClick={() => studio.run('backend.ping')}>Send message</Button>
      {help && <p>Keyboard help</p>}
      <p>{status}</p>
      <output>{target}</output>
      <Slot name="vendor.page" />
      <Input aria-label="Folder URI" value={folder} onChange={(e) => setFolder(e.target.value)} />
      <Button disabled={busy || !!dirty} onClick={() => run(() => browse(folder))}>
        Browse
      </Button>
      <nav>
        {items.map((item) => (
          <Button
            key={item.id}
            disabled={busy || !!dirty}
            onClick={() => run(() => (item.expandable ? browse(item.uri) : read(item.uri)))}
          >
            {item.label}
          </Button>
        ))}
      </nav>
      {doc && (
        <>
          {selected.endsWith('.mdx') && (
            <Preview key={selected} uri={selected} revision={doc.revision} />
          )}
          <Textarea
            aria-label="Document"
            disabled={busy}
            readOnly={!doc.editableText}
            value={text}
            onChange={(e) => edit(e.target.value)}
          />
          {selected.endsWith('.md') &&
            text.split('\n').map((line, index) =>
              /^- \[[ x]\] /.test(line) ? (
                <Button
                  key={index}
                  disabled={busy || !doc.editableText}
                  onClick={() => {
                    const lines = text.split('\n')
                    lines[index] = line.replace(
                      /^(- )\[[ x]\]/,
                      line.startsWith('- [x]') ? '- [ ]' : '- [x]',
                    )
                    edit(lines.join('\n'))
                  }}
                >
                  {line}
                </Button>
              ) : null,
            )}
          <Button
            disabled={busy || !dirty}
            onClick={() =>
              run(async () => {
                await files.call('write', selected, { revision: doc.revision, text })
                await read(selected)
                notice('Saved')
              })
            }
          >
            Save
          </Button>
          <Button disabled={busy || !dirty} onClick={() => edit(doc.text)}>
            Discard
          </Button>
        </>
      )}
      <p role="status">{message}</p>
    </main>
  )
}
// This test uses synthetic bytes only. A product must authenticate the viewer before disclosure.
function Filter() {
  const [sourceBlob] = useState(() => new Blob(['Fictional preview']))
  return (
    <Slot
      name="resource.views"
      first
      item={{ path: 'preview.txt', name: 'preview.txt', dir: false, readOnly: true, sourceBlob }}
    />
  )
}
export default [
  { id: 'shell', slot: 'shell.root', view: App },
  { id: 'fixture', slot: 'file.afterRead', view: Filter },
]
