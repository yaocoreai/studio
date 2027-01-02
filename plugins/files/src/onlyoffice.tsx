import { useEffect, useRef, useState } from 'react'
import { requestProvider, useAuthorization, useStudio, type Item } from '@studio/sdk/react'
import { Spinner, InlineMessage, Button, DialogForm, Input, PreferenceGroup, Switch, useLabels } from '@studio/ui'
import { PreviewControls } from './preview-slots'
import { PDF } from './pdf'

const channel = 'studio.files.office'
function request(args: object, signal?: AbortSignal) {
  return requestProvider('/office-preview', { body: JSON.stringify(args), signal })
}
type Config = { endpoint: string; keyRevision?: string }
function useConfig() {
  const [config, set] = useState<Config>()
  useEffect(() => {
    const changes = new BroadcastChannel(channel)
    let controller: AbortController
    function reload() {
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      request({ action: 'settings' }, signal)
        .then((r) => r.json())
        .then((data) => {
          if (!signal.aborted) set(data)
        })
        .catch(() => {
          if (!signal.aborted) set(undefined)
        })
    }
    changes.onmessage = reload
    window.addEventListener('focus', reload)
    reload()
    return () => {
      controller.abort()
      changes.close()
      window.removeEventListener('focus', reload)
    }
  }, [])
  return config
}
async function verifyPDF(response: Response, signal: AbortSignal) {
  const pdf = await import('pdfjs-dist')
  pdf.GlobalWorkerOptions.workerSrc = '/pdf.worker.mjs'
  const task = pdf.getDocument({
    data: new Uint8Array(await response.arrayBuffer()),
    stopAtErrors: true,
  })
  const cancel = () => {
    void task.destroy()
  }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    signal.throwIfAborted()
    const doc = await task.promise
    const page = await doc.getPage(1)
    const text = await page.getTextContent()
    const sample = text.items
      .map((item) => ('str' in item ? item.str : ''))
      .join('')
      .replace(/\s/g, '')
    if (!sample.includes('Studioconversiontest')) throw Error('ONLYOFFICE')
  } finally {
    signal.removeEventListener('abort', cancel)
    await task.destroy()
  }
}

export function OfficeSettings() {
  const config = useConfig()
  return (
    <PreferenceGroup title="ONLYOFFICE">
      {config && <SettingsForm config={config} />}
    </PreferenceGroup>
  )
}

function SettingsForm({ config }: { config: Config }) {
  const { readonly } = useStudio()
  const auth = useAuthorization()
  const t = useLabels()
  const [draft, edit] = useState(config.endpoint)
  const [secret, enter] = useState('')
  const [remove, clear] = useState(false)
  useEffect(() => {
    edit(config.endpoint)
    enter('')
    clear(false)
  }, [config.endpoint, config.keyRevision])
  const [busy, wait] = useState(false)
  const [message, show] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  async function run(testing: boolean) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    const { signal } = controller
    const job = crypto.randomUUID()
    wait(true)
    show('')
    try {
      if (config.keyRevision && !secret && !remove && draft.trim() !== config.endpoint) {
        show(t('Replace or remove the saved secret before changing the address.'))
        return
      }
      const scope = testing
        ? config.keyRevision && !secret && !remove
          ? 'decrypt'
          : ''
        : secret
          ? 'encrypt'
          : ''
      if (scope && !(await auth.request(scope))) {
        show(t('Access denied'))
        return
      }
      signal.throwIfAborted()
      if (testing)
        signal.addEventListener(
          'abort',
          () => {
            void request({ action: 'cancel', job }).catch(() => {})
          },
          { once: true },
        )
      const response = await request(
        {
          action: testing ? 'test' : 'save',
          endpoint: draft.trim(),
          previous: config.endpoint,
          keyRevision: config.keyRevision,
          secret,
          remove,
          job,
          confirmed: testing,
        },
        signal,
      )
      if (testing) {
        await verifyPDF(response, signal)
        show(t('Direct upload and PDF conversion succeeded.'))
      } else {
        enter('')
        clear(false)
        const updates = new BroadcastChannel(channel)
        updates.postMessage('changed')
        updates.close()
        show(t('Saved'))
      }
    } catch {
      if (!signal.aborted)
        show(
          t(
            testing
              ? 'Test failed. Check the address, JWT secret and direct upload support in ONLYOFFICE Docs 10.0+.'
              : 'Could not save. Check the address and vault authorization.',
          ),
        )
    } finally {
      active.current = null
      wait(false)
    }
  }
  const disabled = busy || readonly
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-3 py-3 text-sm">
      <label className="grid gap-2">
        ONLYOFFICE Docs 10.0+ API
        <Input
          placeholder="https://office.example.com/converter/from-file"
          value={draft}
          onChange={(e) => {
            edit(e.target.value)
            show('')
          }}
        />
      </label>
      <label className="grid gap-2">
        {t('JWT secret')}
        <Input
          type="password"
          autoComplete="new-password"
          maxLength={4096}
          disabled={remove}
          placeholder={
            config.keyRevision
              ? t('Encrypted secret saved. Leave blank to keep it.')
              : t('Optional')
          }
          value={secret}
          onChange={(e) => {
            enter(e.target.value)
            show('')
          }}
        />
      </label>
      {config.keyRevision && (
        <label className="flex items-center gap-2">
          <Switch
            label="Remove saved JWT secret"
            value={remove}
            onChange={(v) => {
              clear(v)
              enter('')
              show('')
            }}
          />
          {t('Remove saved JWT secret')}
        </label>
      )}
      <small>
        {t(
          'Testing uploads a sample DOCX using these settings without saving them. Each real file requires confirmation.',
        )}
      </small>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          disabled={disabled || (!secret && !remove && draft === config.endpoint)}
          onClick={() => run(false)}
        >
          {t('Save')}
        </Button>
        <Button variant="outline" disabled={disabled || !draft.trim()} onClick={() => run(true)}>
          {t('Test connection')}
        </Button>
      </div>
      <InlineMessage className="break-words empty:hidden" as="span" kind="status">
        {busy ? <span className="inline-flex items-center gap-1"><Spinner label={t('Working…')} /><span aria-hidden>{t('Working…')}</span></span> : message}
      </InlineMessage>
    </fieldset>
  )
}

export function OptionalOffice({
  item,
  bytes,
  children,
}: {
  item: Item
  bytes: Uint8Array
  children: React.ReactNode
}) {
  const config = useConfig()
  return config?.endpoint ? (
    <Conversion
      key={config.endpoint + '|' + config.keyRevision + '|' + item.path}
      item={item}
      bytes={bytes}
      config={config}
    >
      {children}
    </Conversion>
  ) : (
    children
  )
}

function Conversion({
  item,
  bytes,
  config: { endpoint, keyRevision },
  children,
}: {
  item: Item
  bytes: Uint8Array
  config: Config
  children: React.ReactNode
}) {
  const t = useLabels()
  const auth = useAuthorization()
  const [open, show] = useState(false)
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [result, set] = useState<{ source: Uint8Array; pdf: Uint8Array }>()
  const running = useRef<AbortController | null>(null)
  useEffect(() => {
    show(false)
    set(undefined)
    wait(false)
    return () => running.current?.abort()
  }, [bytes])
  async function convert() {
    if (running.current) return
    const controller = new AbortController()
    running.current = controller
    const { signal } = controller
    const job = crypto.randomUUID()
    wait(true)
    try {
      if (keyRevision && !(await auth.request('decrypt'))) {
        fail(t('Access denied'))
        return
      }
      signal.throwIfAborted()
      const revision = Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice())),
        (b) => b.toString(16).padStart(2, '0'),
      ).join('')
      signal.throwIfAborted()
      signal.addEventListener(
        'abort',
        () => {
          void request({ action: 'cancel', job }).catch(() => {})
        },
        { once: true },
      )
      const response = await request(
        {
          action: 'convert',
          job,
          confirmed: true,
          previous: endpoint,
          keyRevision,
          path: item.path,
          revision,
        },
        signal,
      )
      const pdf = new Uint8Array(await response.arrayBuffer())
      if (!signal.aborted) {
        set({ source: bytes, pdf })
        show(false)
      }
    } catch {
      if (!signal.aborted)
        fail(
          t(
            'Conversion failed. Check that ONLYOFFICE Docs 10.0 or later supports direct uploads, or reopen the file.',
          ),
        )
    } finally {
      if (running.current === controller) {
        running.current = null
        wait(false)
      }
    }
  }
  if (result?.source === bytes)
    return (
      <>
        <PreviewControls
          tools={<Button onClick={() => set(undefined)}>{t('Local preview')}</Button>}
        />
        <PDF bytes={result.pdf} />
      </>
    )
  return (
    <>
      {children}
      <PreviewControls
        tools={
          <Button
            onClick={() => {
              fail('')
              show(true)
            }}
          >
            ONLYOFFICE
          </Button>
        }
      />
      {open && (
        <DialogForm
          title="ONLYOFFICE"
          confirm={t('Send for conversion')}
          busy={busy}
          error={error}
          onCancel={() => show(false)}
          onSubmit={convert}
        >
          <p>
            {t(
              'Send the entire file to this service for PDF preview? The service may retain a copy.',
            )}
          </p>
          <strong className="break-all">{item.path}</strong>
          <code className="break-all">{endpoint}</code>
        </DialogForm>
      )}
    </>
  )
}
