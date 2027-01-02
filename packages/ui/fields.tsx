import { FileControl } from './shadcn/input'
import { useState, type ComponentProps, type ReactNode } from 'react'
import { format } from 'date-fns'
import { useTranslation } from '@studio/sdk/react'
import * as UI from './shadcn'
import { GlyphCalendarDays as CalendarDays } from './glyphs'
import { Input, EmptyState, useLabels } from './index'

export function Field({
  group = false,
  label,
  help,
  error,
  children,
}: {
  label: string
  help?: string
  error?: string
  group?: boolean
  children: ReactNode
}) {
  const Container = group ? 'div' : 'label'
  return (
    <Container
      className="ui-field"
      role={group ? 'group' : undefined}
      aria-label={group ? label : undefined}
    >
      <span>{label}</span>
      {children}
      {error ? <small role="alert">{error}</small> : help && <small>{help}</small>}
    </Container>
  )
}
export const PasswordInput = UI.PasswordInput
export function NumberInput({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  unit,
}: {
  label: string
  value: number
  onChange: (n: number) => void
  min?: number
  max?: number
  step?: number
  unit?: string
}) {
  return (
    <div className="ui-input-group relative flex items-center w-full">
      <Input
        type="number"
        aria-label={label}
        className={unit ? 'pr-12' : ''}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const n = e.target.valueAsNumber
          if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n)))
        }}
      />
      {unit && (
        <span className="absolute right-3 text-sm text-muted-foreground pointer-events-none">
          {unit}
        </span>
      )}
    </div>
  )
}
export type Choice = string | { value: string; label: string; disabled?: boolean }
export function SelectField({
  label,
  items,
  value,
  defaultValue,
  onValueChange,
  name,
  disabled,
  className,
  placeholder,
}: {
  label: string
  items: Choice[]
  value?: string | number
  defaultValue?: string | number
  onValueChange?: (value: string) => void
  name?: string
  disabled?: boolean
  className?: string
  placeholder?: string
}) {
  const t = useTranslation()
  const options = items.map((i) => (typeof i === 'string' ? { label: i, value: i } : i))
  const initial =
    defaultValue ?? (placeholder ? undefined : options.find((i) => !i.disabled)?.value)
  // Radix reserves the empty string for clearing. Encode every item, including “all”.
  const encode = (v?: string | number) => (v === undefined ? undefined : 'v:' + v)
  const [selected, set] = useState(initial)
  const current = value ?? selected
  return (
    <UI.Select
      disabled={disabled}
      value={encode(current) ?? ''}
      onValueChange={(next) => {
        if (!next.startsWith('v:')) return
        const raw = next.slice(2)
        set(raw)
        onValueChange?.(raw)
      }}
    >
      <UI.SelectTrigger aria-label={t(label)} className={'min-w-0 max-w-full ' + (className ?? '')}>
        <UI.SelectValue placeholder={placeholder} />
      </UI.SelectTrigger>
      <UI.SelectContent position="popper" align="start" collisionPadding={8}>
        {options.map((item) => (
          <UI.SelectItem key={item.value} value={encode(item.value)!} disabled={item.disabled}>
            {t(item.label)}
          </UI.SelectItem>
        ))}
      </UI.SelectContent>
      {name && <input type="hidden" disabled={disabled} name={name} value={current ?? ''} />}
    </UI.Select>
  )
}
export function Autocomplete({ label, items }: { label: string; items: string[] }) {
  const t = useLabels()
  return (
    <UI.Combobox items={items}>
      <UI.ComboboxInput className="w-full" aria-label={label} placeholder={label} showClear />
      <UI.ComboboxContent>
        <UI.ComboboxEmpty>
          <EmptyState compact>{t('No matches')}</EmptyState>
        </UI.ComboboxEmpty>
        <UI.ComboboxList>
          {(item: string) => (
            <UI.ComboboxItem key={item} value={item}>
              {item}
            </UI.ComboboxItem>
          )}
        </UI.ComboboxList>
      </UI.ComboboxContent>
    </UI.Combobox>
  )
}
export function InputOTP({
  label,
  length = 6,
  value,
  onChange,
}: {
  label: string
  length?: number
  value: string
  onChange: (v: string) => void
}) {
  return (
    <UI.InputOTP
      inputMode="numeric"
      maxLength={length}
      value={value}
      aria-label={label}
      onChange={(v) => onChange(v.replace(/\D/g, ''))}
    >
      <UI.InputOTPGroup>
        {Array.from({ length }, (_, i) => (
          <UI.InputOTPSlot key={i} index={i} className="size-8" />
        ))}
      </UI.InputOTPGroup>
    </UI.InputOTP>
  )
}
export function DateField({
  type,
  label,
  value,
  onChange,
}: {
  type: 'date' | 'datetime-local' | 'time' | 'number'
  label: string
  value: string
  onChange: (v: string) => void
}) {
  const [open, set] = useState(false)
  const t = useLabels()
  if (type === 'number')
    return (
      <Input
        type="number"
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
      />
    )
  if (type === 'time')
    return <UI.TimePicker placeholder={label} value={value} onChange={onChange} />
  const [day, time] = value.split('T')
  return (
    <UI.Popover open={open} onOpenChange={set}>
      <UI.PopoverTrigger asChild>
        <UI.Button
          type="button"
          aria-label={label}
          className="w-full justify-start font-normal min-w-0 px-2"
          variant="outline"
        >
          <CalendarDays />
          <span className="truncate">{value.replace('T', ' ') || label}</span>
        </UI.Button>
      </UI.PopoverTrigger>
      <UI.PopoverContent className="w-auto p-2" aria-label={label} collisionPadding={8}>
        <UI.Calendar
          mode="single"
          selected={day ? new Date(day + 'T00:00') : undefined}
          defaultMonth={day ? new Date(day + 'T00:00') : undefined}
          onSelect={(d) => {
            onChange(
              d ? format(d, 'yyyy-MM-dd') + (type === 'date' ? '' : 'T' + (time || '09:00')) : '',
            )
            if (type === 'date') set(false)
          }}
        />
        {type === 'datetime-local' && (
          <UI.TimePicker
            placeholder={t('Choose time')}
            clearable={false}
            value={time}
            onChange={(v) => onChange((day || format(new Date(), 'yyyy-MM-dd')) + 'T' + v)}
          />
        )}
      </UI.PopoverContent>
    </UI.Popover>
  )
}
export function DateTimeRange({
  type,
  label,
}: {
  type: 'date' | 'time' | 'datetime-local' | 'number'
  label: string
}) {
  const [from, a] = useState(''),
    [to, b] = useState(''),
    t = useLabels()
  const bad = from && to && (type === 'number' ? Number(from) > Number(to) : from > to)
  return (
    <div className="ui-range">
      <DateField type={type} label={label + t(' start')} value={from} onChange={a} />
      <span>–</span>
      <DateField type={type} label={label + t(' end')} value={to} onChange={b} />
      {bad && (
        <small role="alert">{t('End must be at least the start')}</small>
      )}
    </div>
  )
}
export const ColorPicker = UI.ColorPicker

export function FilePicker({
  files,
  onChange,
}: {
  files: File[]
  onChange: (files: File[]) => void
}) {
  const t = useLabels()
  return (
    <FileControl
      selected={files}
      multiple
      aria-label={t('Select files')}
      onChange={(e) => {
        const next = Array.from(e.currentTarget.files || [])
        if (next.length) onChange(next)
        e.currentTarget.value = ''
      }}
    />
  )
}
