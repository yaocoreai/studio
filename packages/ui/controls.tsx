import * as UI from './shadcn'
import type { ComponentProps, ReactNode } from 'react'
import { Checkbox as CheckRoot } from 'radix-ui'
import { CircleCheck, CircleAlert, Info } from 'lucide-react'
import { clsx } from 'clsx'

export function Checkbox({
  label,
  ...props
}: ComponentProps<typeof CheckRoot.Root> & { label: string }) {
  return (
    <label className="ui-choice">
      <UI.Checkbox {...props} />
      {label}
    </label>
  )
}

type Options = {
  label: string
  options: { value: string; label: string; icon?: ReactNode; disabled?: boolean }[]
  value: string
  onChange: (value: string) => void
}
export function RadioGroup({ label, options, value, onChange }: Options) {
  return (
    <UI.RadioGroup className="ui-options flex" aria-label={label} value={value} onValueChange={onChange}>
      {options.map((option) => (
        <label key={option.value} className="ui-choice">
          <UI.RadioGroupItem value={option.value} disabled={option.disabled} />
          {option.icon}
          {option.label}
        </label>
      ))}
    </UI.RadioGroup>
  )
}

export function SegmentedControl({ label, options, value, onChange }: Options) {
  return (
    <UI.ToggleGroup
      variant="outline"
      type="single"
      aria-label={label}
      value={value}
      onValueChange={(v) => {
        if (v) onChange(v)
      }}
    >
      {options.map((option) => (
        <UI.ToggleGroupItem key={option.value} value={option.value} disabled={option.disabled}>
          {option.icon}
          {option.label}
        </UI.ToggleGroupItem>
      ))}
    </UI.ToggleGroup>
  )
}

export const Slider = UI.Slider
export const Textarea = UI.Textarea

export function Alert({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'success' | 'warning'
  children: ReactNode
}) {
  const Icon = { info: Info, success: CircleCheck, warning: CircleAlert }[tone]
  return (
    <UI.Alert
      role={tone === 'warning' ? 'alert' : 'status'}
      className="flex gap-2 items-center"
      data-tone={tone}
    >
      <Icon
        className={tone === 'warning' ? 'text-amber-600' : tone === 'success' ? 'text-emerald-600' : ''}
      />
      {children}
    </UI.Alert>
  )
}
export function Spinner({ label }: { label: string }) {
  return <UI.Spinner aria-label={label} />
}
export function Skeleton({ className }: { className?: string }) {
  return <UI.Skeleton aria-hidden className={clsx('min-h-2.5', className)} />
}
export function Avatar({ name, src }: { name: string; src?: string }) {
  return (
    <UI.Avatar role="img" aria-label={name}>
      {src && <UI.AvatarImage src={src} alt="" />}
      <UI.AvatarFallback>{Array.from(name).slice(0, 2).join('')}</UI.AvatarFallback>
    </UI.Avatar>
  )
}
export function Card({
  title,
  children,
  actions,
}: {
  title: ReactNode
  children: ReactNode
  actions?: ReactNode
}) {
  return (
    <UI.Card className="w-full gap-3 py-4">
      <UI.CardHeader className="px-4">
        <UI.CardTitle>{title}</UI.CardTitle>
      </UI.CardHeader>
      <UI.CardContent className="px-4">{children}</UI.CardContent>
      {actions && <UI.CardFooter className="gap-2 px-4 flex-wrap">{actions}</UI.CardFooter>}
    </UI.Card>
  )
}
