import { useState, useEffect } from 'react'
import { useResources } from '@studio/sdk'
import { Button, Input } from '@studio/ui'
function Pages() {
  const api = useResources()
  const [uri, setUri] = useState('studio://sitenera/pages/1001')
  const [text, edit] = useState('')
  const [revision, version] = useState('')
  const [message, notice] = useState('')
  const [busy, setBusy] = useState(true)
  useEffect(() => {
    api
      .initialUri()
      .then((value) => {
        if (value?.includes('/pages/')) setUri(value)
      })
      .catch(() => notice('Page unavailable'))
      .finally(() => setBusy(false))
  }, [])
  async function load() {
    setBusy(true)
    try {
      const result = (await api.call('read', uri)) as { text: string; revision: string }
      version(result.revision)
      edit(result.text)
      notice('')
    } catch {
      notice('Page unavailable')
    } finally {
      setBusy(false)
    }
  }
  async function save() {
    setBusy(true)
    try {
      await api.call('write', uri, { text, revision })
      await load()
    } catch {
      notice('Save failed. Reload to check the current revision.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section>
      <h2>Sitenera · Session drafts</h2>
      <Input
        disabled={busy}
        aria-label="Page URI"
        value={uri}
        onChange={(e) => {
          setUri(e.target.value)
          version('')
        }}
      />
      <Button disabled={busy} onClick={load}>
        Read page
      </Button>
      <Input
        disabled={busy || !revision}
        aria-label="Page title"
        value={text}
        onChange={(e) => edit(e.target.value)}
      />
      <Button disabled={busy || !revision} onClick={save}>
        Save draft
      </Button>
      <p role="status">{message}</p>
    </section>
  )
}
export default [{ slot: 'layout.content', id: 'sitenera', view: Pages }]
