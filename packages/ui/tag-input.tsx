import { useRef, useState, type Ref } from 'react'
import { useTranslation } from '@studio/sdk/react'
import { Badge, IconButton } from './index'
import { GlyphX } from './glyphs'
import { InputGroup, InputGroupInput } from './shadcn/input-group'

const splitTags = (value: string) => value.split(/[,，\r\n]/).map(item => item.trim()).filter(Boolean)

/** Controlled comma-separated tags. Changes include the unfinished name so saving never requires Enter. */
export function TagInput({ label, value, onChange, placeholder, disabled, invalid, inputRef }: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  invalid?: boolean
  inputRef?: Ref<HTMLInputElement>
}) {
  const t = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const composing = useRef(false)
  const [editing, edit] = useState<{ value: string; tags: string[]; text: string }>()
  const { tags, text } = editing?.value === value ? editing : { tags: splitTags(value), text: '' }

  function update(items: string[], draft = '') {
    const next = [...items, ...(draft ? [draft] : [])].join(', ')
    edit(draft ? { value: next, tags: items, text: draft } : undefined)
    if (next !== value) onChange(next)
  }
  function commit(raw: string) {
    update([...tags, ...splitTags(raw)])
  }
  function remove(index: number) {
    update(tags.filter((_, i) => i !== index), text)
    input.current?.focus()
  }

  return (
    <InputGroup className="h-auto min-h-(--studio-control-height) flex-wrap gap-1 p-1"
      onClick={event => { if (event.target === event.currentTarget) input.current?.focus() }}>
      {tags.map((tag, i) => (
        <Badge key={i} className="max-w-full gap-1 py-0 pr-0">
          <span className="min-w-0 whitespace-normal wrap-anywhere">{tag}</span>
          <IconButton label={t('Remove') + ' · ' + tag} disabled={disabled}
            className="size-6 shrink-0" onClick={() => remove(i)}>
            <GlyphX size={12} />
          </IconButton>
        </Badge>
      ))}
      <InputGroupInput ref={node => {
        input.current = node
        if (typeof inputRef === 'function') inputRef(node)
        else if (inputRef) inputRef.current = node
      }} aria-label={label} aria-invalid={invalid} disabled={disabled}
        className="h-6 min-w-12 flex-1 px-1" value={text} placeholder={tags.length ? undefined : placeholder}
        onCompositionStart={() => { composing.current = true }}
        onCompositionEnd={event => {
          composing.current = false
          if (/[,，]/.test(event.currentTarget.value)) commit(event.currentTarget.value)
        }}
        onChange={event => {
          const raw = event.target.value
          if (!composing.current && /[,，]/.test(raw)) commit(raw)
          else update(tags, raw)
        }}
        onPaste={event => {
          const pasted = event.clipboardData.getData('text/plain')
          if (!/[,，\r\n]/.test(pasted)) return
          event.preventDefault()
          const { selectionStart, selectionEnd } = event.currentTarget
          commit(text.slice(0, selectionStart ?? text.length) + pasted + text.slice(selectionEnd ?? text.length))
        }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || composing.current) return
          if (event.key === 'Enter') {
            event.preventDefault()
            commit(text)
          } else if (event.key === 'Backspace' && !text && tags.length && !event.repeat) {
            event.preventDefault()
            remove(tags.length - 1)
          }
        }}
        onBlur={() => { if (text && !composing.current) commit(text) }}
      />
    </InputGroup>
  )
}
