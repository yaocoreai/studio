import { currentText } from '@studio/sdk/react'
import { useSaveFeedback } from './save-feedback'
import { InlineMessage, Disclosure, PreferenceSwitch, SelectField, Shadcn as UiKit } from '@studio/ui'
import { useEffect, useRef, useState } from 'react'
import { useStudio } from '@studio/sdk/react'
import { Button, Input, LoadingState } from '@studio/ui'
import { useAccess } from './access'
import { request } from './request'

type ModelSettings = {
  provider: string
  endpoint: string
  target: string
  model: string
  prompt: string
  documentModel: string
  documentPrompt: string
  visionTarget: string
  visionEndpoint: string
  visionModel: string
  visionPrompt: string
}

export function useModels(token?: string) {
  const { config } = useStudio()
  const [options, set] = useState<ModelSettings & { aiEnabled: boolean; keyRevisions?: Record<Slot, string> }>()
  const [error, fail] = useState('')
  const provider = config.privacyProvider === 'openai' ? 'openai' : 'ollama'
  const model = String(config.privacyModel || '').trim()
  useEffect(() => {
    let revision = 0
    const load = async () => {
      const id = ++revision
      set(undefined)
      fail('')
      try {
        const data = await request('modelSettings', { token, provider })
        if (id === revision) {
          const { providerSaved, ...settings } = data
          set({ ...settings, model: providerSaved ? settings.model : settings.model || model })
        }
      } catch (e: any) {
        if (id === revision) fail(e.message)
      }
    }
    void load()
    window.addEventListener('rules-change', load)
    return () => {
      revision++
      window.removeEventListener('rules-change', load)
    }
  }, [token, provider, model])
  return { options, error }
}

type Match = { text: string; category: string; selected: boolean }
export function AiReview({
  source,
  token,
  apply,
  path,
  scope = 'text',
  onSelection,
  scanned,
}: {
  scanned?: boolean
  path?: string
  scope?: string
  onSelection?: (values: { label: string; value: string }[]) => void
  source: string
  token?: string
  apply: (replace: (s: string) => string) => void
}) {
  const { notice } = useStudio()
  const { options, error } = useModels(token)
  const provider = options?.provider
  const model = (scope === 'document' && options?.documentModel) || options?.model
  const prompt = (scope === 'document' && options?.documentPrompt) || options?.prompt
  const endpoint = options?.target
  const [rows, set] = useState<Match[]>([]),
    [busy, wait] = useState(false),
    [info, show] = useState('')
  const revision = useRef(0)
  useEffect(() => {
    set([])
    show('')
    wait(false)
    return () => {
      revision.current++
    }
  }, [source, token, options, scope, path])
  const size = new TextEncoder().encode(source).length
  const selected = rows.filter((r) => r.selected)
  useEffect(() => {
    onSelection?.(rows.filter((r) => r.selected).map((m) => ({ label: m.category, value: m.text })))
  }, [rows])
  async function detect(local = false) {
    if (!local && !options?.aiEnabled) return
    const current = ++revision.current
    wait(true)
    show('')
    set([])
    try {
      const { matches } = await request(local ? 'scan' : 'redact', {
        scope,
        path,
        content: source,
        token,
        ...(!local && { model, provider, endpoint, prompt }),
        confirmed: true,
      })
      if (current !== revision.current) return
      set(matches.map((m: Match) => ({ ...m, selected: true })))
      show(
        matches.length
          ? "Review the candidates. Local rules always run when fields are stored. Select AI suggestions individually."
          : "No candidates found. Check manually.",
      )
    } catch (e: any) {
      if (current === revision.current) show("Detection failed. Check the service URL and model." + e.message)
    } finally {
      if (current === revision.current) wait(false)
    }
  }
  function replace(text: string) {
    const ordered = selected.slice().sort((a, b) => b.text.length - a.text.length)
    let output = '',
      pos = 0
    while (pos < text.length) {
      const match = ordered.find((m) => text.startsWith(m.text, pos))
      if (match) {
        output += '[' + match.category + ']'
        pos += match.text.length
      } else output += text[pos++]
    }
    return output
  }
  return (
    <div className="grid gap-2">
      {options?.aiEnabled && (
        <small>
          {error ||
            (!model
              ? "Save a model name in AI redaction settings first."
              : size > 24000
                ? "Select a smaller range (24 KB maximum)."
                : currentText("{count} characters. After confirmation, text filtered by local rules and keywords will be sent to").replace(
                    '{count}',
                    String(source.length),
                  ) +
                  ' ' +
                  endpoint +
                  ' · ' +
                  model)}
        </small>
      )}
      {options?.aiEnabled && model && (
        <Disclosure title={"Review prompt"}>
          <p className="whitespace-pre-wrap break-words">{prompt}</p>
        </Disclosure>
      )}
      {!scanned && (
        <Button variant="outline" disabled={busy || !source.trim() || size > 512000} onClick={() => detect(true)}>
          Detect locally
        </Button>
      )}
      {options?.aiEnabled && (
        <Button
          variant="outline"
          disabled={!model || busy || !source.trim() || size > 24000}
          onClick={() => detect()}
        >
          Confirm and send for AI redaction
        </Button>
      )}
      {busy && <LoadingState compact>Detecting…</LoadingState>}
      {info && <InlineMessage as="small" kind="status">{currentText(info)}</InlineMessage>}
      {rows.map((m, i) => (
        <label key={i} className="flex items-center gap-2">
          <UiKit.Checkbox
            checked={m.selected}
            onCheckedChange={(checked) =>
              set(rows.map((v, j) => (j === i ? { ...v, selected: checked === true } : v)))
            }
          />
          <span className="min-w-0 break-all">{m.text}</span>
          <b className="ml-auto shrink-0">→ [{m.category}]</b>
        </label>
      ))}
      {!onSelection && !!rows.length && (
        <Button
          variant="primary"
          disabled={!selected.length}
          onClick={() => {
            apply(replace)
            set([])
            show('')
            notice("Applied to copy. Review the result.")
          }}
        >
          Apply selected replacements ({selected.length}）
        </Button>
      )}
    </div>
  )
}
type Slot = 'text' | 'vision'
const emptyKeys = { text: { value: '', remove: false }, vision: { value: '', remove: false } }

export function AiSettings() {
  const token = useAccess()?.token
  const { notice } = useStudio()
  const { options, error } = useModels(token)
  const [draft, change] = useState<Partial<ModelSettings>>({})
  const [customDocument, override] = useState<boolean>()
  const feedback = useSaveFeedback()
  const [busy, wait] = useState(false)
  useEffect(() => {
    if (!token) {
      change({})
      override(undefined)
    }
    feedback.reset()
  }, [token])
  const values = { ...options, ...draft }
  const [keys, setKeys] = useState(emptyKeys)
  const [status, report] = useState({ scope: '', message: '', failed: false })
  function credential(slot: Slot) {
    return { ...keys[slot], revision: options?.keyRevisions?.[slot] ?? '' }
  }
  function keyField(slot: Slot) {
    const { revision, value, remove } = credential(slot)
    const label = currentText(slot === 'text' ? "Text and document API key" : "Vision API key")
    function edit(value: string, remove: boolean) {
      setKeys({ ...keys, [slot]: { value, remove } })
      update({})
    }
    return (
      <div className="grid min-w-0 gap-1.5">
        <label className="grid min-w-0 gap-1.5">
          {label}
          <Input type="password" autoComplete="new-password" spellCheck={false}
            aria-label={label} disabled={!token || remove} value={value}
            placeholder={currentText(revision ? "Saved. Leave blank to keep." : "Optional")}
            onChange={(e) => edit(e.target.value, false)} />
        </label>
        {revision && <label className="flex items-center gap-2">
          <UiKit.Checkbox checked={remove} onCheckedChange={(checked) => edit('', !!checked)} />
          Remove saved API key
        </label>}
      </div>
    )
  }
  function connection(scope: Slot | 'document') {
    const slot = scope === 'vision' ? 'vision' : 'text'
    const model = scope === 'vision' ? values.visionModel?.trim()
      : (scope === 'document' && values.documentModel?.trim()) || values.model?.trim()
    const endpoint = (slot === 'vision' ? values.visionEndpoint : values.endpoint)?.trim()
    async function test() {
      wait(true)
      report({ scope, message: '', failed: false })
      try {
        await request('testModel', {
          token, confirmed: true, scope, model, endpoint, credential: credential(slot),
          provider: slot === 'vision' ? 'ollama' : values.provider,
        })
        report({ scope, message: currentText("Model responded"), failed: false })
      } catch (e: any) {
        report({ scope, message: e.message, failed: true })
      } finally {
        wait(false)
      }
    }
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled={!token || busy || !model || !endpoint} onClick={test}>Test connection</Button>
        {status.scope === scope && (busy && !status.message
          ? <LoadingState size="inline">Working…</LoadingState>
          : <InlineMessage as="small" kind={status.failed ? 'alert' : 'status'}>{status.message}</InlineMessage>)}
      </div>
    )
  }
  const custom = customDocument ?? !!values.documentPrompt
  function update(patch: Partial<ModelSettings>) {
    report({ scope: '', message: '', failed: false })
    change((previous) => ({ ...previous, ...patch }))
    feedback.changed()
  }
  async function save() {
    if (!token || !options) return
    wait(true)
    try {
      if (custom && !values.documentPrompt?.trim())
        throw Error("Enter a document prompt or reuse the redaction prompt")
      const settings = Object.fromEntries(
        Object.entries(values)
          .filter(([key]) => !['aiEnabled', 'keyRevisions', 'target', 'visionTarget'].includes(key))
          .map(([key, value]) => [key, String(value).trim()]),
      )
      await request('setModels', {
        token, settings, credentials: { text: credential('text'), vision: credential('vision') },
      })
      setKeys(emptyKeys)
      change({})
      window.dispatchEvent(new Event('rules-change'))
      feedback.saved("Model settings saved", 'Model settings saved')
    } catch (e: any) {
      feedback.fail(e.message)
    } finally {
      wait(false)
    }
  }
  function field(key: keyof ModelSettings, label: string, placeholder: string, multiline = false) {
    label = currentText(label)
    placeholder = currentText(placeholder)
    const props = {
      'aria-label': label,
      placeholder,
      value: values[key] ?? '',
      spellCheck: false,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        update({ [key]: e.target.value }),
    }
    return (
      <label className="grid min-w-0 gap-1.5">
        <span>{label}</span>
        {multiline ? (
          <UiKit.Textarea
            {...props}
            maxLength={2000}
            rows={4}
            className="min-h-24 max-h-64 overflow-auto"
          />
        ) : (
          <Input {...props} />
        )}
      </label>
    )
  }
  return (
    <div className="grid gap-3">
      <fieldset disabled={!token || busy || !options}>
        <PreferenceSwitch
          label={"Enable AI redaction"}
          value={!!options?.aiEnabled}
          onChange={async (enabled) => {
            if (!token || busy) return
            wait(true)
            try {
              await request('setAiEnabled', { token, enabled })
              window.dispatchEvent(new Event('rules-change'))
              feedback.fail('')
              notice(enabled ? "AI redaction enabled" : "AI redaction disabled", 'success')
            } catch (e: any) {
              feedback.fail(e.message)
            } finally {
              wait(false)
            }
          }}
        />
      </fieldset>
      {!options?.aiEnabled && (
        <small>
          {token
            ? "Only local rules and keywords are used. Saving settings does not enable AI."
            : "Local rules only by default. Create or unlock a vault to enable AI."}
        </small>
      )}
      <small>
        Local and remote services are supported. Confirm each transfer. Text is filtered locally first. Use a trusted service and keep private data out of prompts.
      </small>
      {error && <InlineMessage as="small" kind="alert">{error}</InlineMessage>}
      {options && (
        <fieldset disabled={busy} className="grid min-w-0 gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <span>Model provider</span>
              <SelectField
                className="w-full"
                label={"Model provider"}
                value={values.provider}
                onValueChange={(provider) => {
                  const endpoint = values.endpoint
                  const standard = ['http://127.0.0.1:11434', 'http://127.0.0.1:1234'].includes(
                    endpoint || '',
                  )
                  update({
                    provider,
                    endpoint: standard
                      ? provider === 'ollama'
                        ? 'http://127.0.0.1:11434'
                        : 'http://127.0.0.1:1234'
                      : endpoint,
                  })
                }}
                items={[
                  { value: 'ollama', label: 'Ollama' },
                  { value: 'openai', label: "OpenAI compatible" },
                ]}
              />
            </div>
            {field('model', "Redaction model", "Enter model name")}
          </div>
          {field('endpoint', "Model URL", "Example: http://192.168.1.20:11434")}
          {keyField('text')}
          <small>Tests send fixed text and, for vision, a blank image to the selected service. They do not save settings or enable AI.</small>
          {connection('text')}
          {field('prompt', "Redaction prompt", "Enter full prompt", true)}
          <small>Keep the JSON array format and field names to verify matches against the source.</small>
          <Disclosure title={"Document and vision models"}>
            <div className="grid gap-3 pt-3">
              {field('documentModel', "Document model", "Leave blank to use the redaction model")}
              {connection('document')}
              <label className="flex items-center gap-2">
                <UiKit.Checkbox
                  checked={!custom}
                  onCheckedChange={(checked) => {
                    override(!checked)
                    update({ documentPrompt: checked ? '' : values.prompt })
                  }}
                />
                Reuse redaction prompt for documents
              </label>
              {custom && field('documentPrompt', "Document prompt", "Enter full prompt", true)}
              {field('visionEndpoint', "Vision model URL (Ollama)", "Example: http://192.168.1.20:11434")}
              {field('visionModel', "Vision model", "Leave blank to enter during detection")}
              {keyField('vision')}
              {connection('vision')}
              {field('visionPrompt', "Vision prompt", "Enter full prompt", true)}
            </div>
          </Disclosure>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" disabled={!token || busy} onClick={save}>
              Save model settings
            </Button>
            {!token && <small>Showing defaults. Create or unlock the vault to save encrypted settings.</small>}
            {feedback.error && <InlineMessage as="small" kind="alert">{feedback.error}</InlineMessage>}
          </div>
        </fieldset>
      )}
    </div>
  )
}
