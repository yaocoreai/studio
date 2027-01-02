import {
  InlineMessage,
  Disclosure,
  IconButton,
  Shadcn as UiKit,
  LoadingState,
  ErrorState,
  Button,
  Input,
  PreferenceSwitch,
} from '@studio/ui'
import { useSaveFeedback } from './save-feedback'
import { GlyphTrash2 as Trash2, GlyphPlus as Plus } from '@studio/ui'
import { useState, useEffect } from 'react'
import { useStudio, useData, type Item } from '@studio/sdk/react'
import { request } from './request'
import { useAccess } from './access'
import { Vault } from './vault'
import { Review } from './selection'

export function RevealFields({ item, revision }: { item: Item; revision: string }) {
  const access = useAccess()
  if (!access)
    return (
      <div className="scroll p-4">
        <Vault unlockOnly />
      </div>
    )
  return (
    <Revealed
      key={access.id + revision}
      path={item.path}
      token={access.token}
      revision={revision}
    />
  )
}
function Revealed({ path, token, revision }: { path: string; token: string; revision: string }) {
  const { data, error } = useData(
    () => request('revealFields', { path, token, revision, confirmed: true }),
    [path, revision, token],
  )
  if (!data || error)
    return error ? <ErrorState>{error}</ErrorState> : <LoadingState>Restoring…</LoadingState>
  return <pre className="scroll p-4 whitespace-pre-wrap break-words">{data.text}</pre>
}
export function ProtectFields({
  project,
  item,
  token,
  done,
}: {
  item: Item
  token: string
  project?: import('./selection').ProjectContext
  done: () => void
}) {
  return <Review target={{ path: item.path, reveal: false, project }} token={token} close={done} />
}
type RegexRule = { label: string; value: string }
function RuleList({ rows, update }: { rows: RegexRule[]; update?: (rows: RegexRule[]) => void }) {
  function edit(index: number, patch: Partial<RegexRule>) {
    update?.(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }
  return (
    <div className="grid min-w-0 gap-2">
      <div className="grid grid-cols-[26%_minmax(0,1fr)] gap-2 text-xs text-muted-foreground">
        <span>Label</span>
        <span>Extraction pattern</span>
      </div>
      {rows.map((row, i) => (
        <div key={i} className="grid min-w-0 grid-cols-[26%_minmax(0,1fr)_auto] items-center gap-2">
          <Input
            aria-label={"Label " + (i + 1)}
            readOnly={!update}
            maxLength={20}
            value={row.label}
            placeholder={"Contract number"}
            onChange={(e) => edit(i, { label: e.target.value })}
          />
          <Input
            aria-label={"Extraction pattern " + (i + 1)}
            readOnly={!update}
            spellCheck={false}
            autoComplete="off"
            className="font-mono text-xs"
            maxLength={256}
            value={row.value}
            placeholder="HT-[0-9]{6}"
            onChange={(e) => edit(i, { value: e.target.value })}
          />
          {update && (
            <IconButton
              label={"Delete rule " + (i + 1)}
              onClick={() => update(rows.filter((_, j) => i !== j))}
            >
              <Trash2 />
            </IconButton>
          )}
        </div>
      ))}
      {update && (
        <Button variant="outline" onClick={() => update([...rows, { label: '', value: '' }])}>
          <Plus />
          Add rule
        </Button>
      )}
    </div>
  )
}
export function RulePreview() {
  const { data, error } = useData(() => request('rulePresets'), [])
  return (
    <Disclosure title={"Regex redaction · Presets"}>
      <div className="grid min-w-0 gap-3 py-3">
        <small>Create or unlock the vault to view and edit rules.</small>
        {data ? (
          <RuleList rows={data.presetRules} />
        ) : error ? (
          <ErrorState compact>{error}</ErrorState>
        ) : (
          <LoadingState compact>Reading…</LoadingState>
        )}
      </div>
    </Disclosure>
  )
}
export function Rules({ token }: { token: string }) {
  const words = useSaveFeedback()
  const rules = useSaveFeedback()
  const [draft, set] = useState<Record<string, any>>()
  useEffect(() => {
    let active = true
    request('rules', { token })
      .then((v) => {
        if (active) set(v)
      })
      .catch((e) => rules.fail(e.message))
    return () => {
      active = false
    }
  }, [token])
  if (!draft)
    return rules.error ? (
      <ErrorState compact>{rules.error}</ErrorState>
    ) : (
      <LoadingState compact>Reading…</LoadingState>
    )
  function update(key: string, value: any) {
    set((v) => ({ ...v, [key]: value }))
    if (key === 'words') words.changed()
    else rules.changed()
  }
  return (
    <>
      <Disclosure title={"Keyword redaction"}>
        <div className="grid gap-3">
          <label className="grid gap-2">
            Keywords
            <UiKit.Textarea
              rows={5}
              value={draft.words}
              onChange={(e) => update('words', e.target.value)}
              placeholder={"Name::Sample Name\nCompany::Example Company"}
            />
          </label>
          <small>
            One exact match per line, e.g. Name::Sample Name or Company::Example Company. Up to 100 entries, encrypted in this vault.
          </small>
          <Button
            variant="default"
            onClick={async () => {
              try {
                await request('setRules', { token, settings: { words: draft.words } })
                words.saved("Keywords saved", 'Keywords saved')
                window.dispatchEvent(new Event('rules-change'))
              } catch (e: any) {
                words.fail(e.message)
              }
            }}
          >
            Save keywords
          </Button>
          {words.error && <InlineMessage as="small" kind="alert">{words.error}</InlineMessage>}
        </div>
      </Disclosure>
      <Disclosure title={<>Regex redaction · {draft.regexRules.length} rules</>}>
        <div className="grid gap-3">
          <small>
            Applies to UTF-8 text, Markdown, JSON strings, CSV, TSV, JSX/TSX text nodes and logs. Rules are encrypted in this vault. Labels can contain letters, Chinese characters, digits, underscores and hyphens. Enter regular expressions directly. The entire match is replaced.
          </small>
          <PreferenceSwitch
            label={"Redact on save"}
            value={draft.save}
            onChange={(v) => update('save', v)}
          />
          <PreferenceSwitch
            label={"Redact on import"}
            value={draft.import}
            onChange={(v) => update('import', v)}
          />
          <RuleList rows={draft.regexRules} update={(rows) => update('regexRules', rows)} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <small>Save after deleting to stop matching. Structured credentials remain protected.</small>
            <Button
              variant="outline"
              onClick={() =>
                update('regexRules', [
                  ...draft.presetRules.filter(
                    (p: RegexRule) => !draft.regexRules.some((r: RegexRule) => r.value === p.value),
                  ),
                  ...draft.regexRules,
                ])
              }
            >
              Restore presets
            </Button>
          </div>
          <Button
            variant="default"
            onClick={async () => {
              try {
                await request('setRules', {
                  token,
                  settings: {
                    save: draft.save,
                    import: draft.import,
                    regexRules: draft.regexRules,
                  },
                })
                rules.saved("Rules saved", 'Rules saved')
                window.dispatchEvent(new Event('rules-change'))
              } catch (e: any) {
                rules.fail(e.message)
              }
            }}
          >
            Save privacy rules
          </Button>
          {rules.error && <InlineMessage as="small" kind="alert">{rules.error}</InlineMessage>}
        </div>
      </Disclosure>
    </>
  )
}
export function Restore({ token, id, name }: { token: string; id: string; name: string }) {
  const { notice } = useStudio()
  const [path, set] = useState(name),
    [status, show] = useState('')
  return (
    <Disclosure title={"Save decrypted copy to folder"}>
      <p>AI and other tools can read plaintext. The encrypted file stays intact. Existing files will not be overwritten.</p>
      <Input aria-label={"Plaintext destination"} value={path} onChange={(e) => set(e.target.value)} />
      <Button
        variant="outline"
        onClick={async () => {
          try {
            await request('restore', { token, id, path, confirmed: true })
            show('')
            notice("Plaintext copy saved " + path, 'success')
          } catch (e: any) {
            show(e.message)
            notice(e.message || "Operation failed", 'error')
          }
        }}
      >
        Confirm saving plaintext
      </Button>
      {status && <InlineMessage as="small" kind="alert">{status}</InlineMessage>}
    </Disclosure>
  )
}
