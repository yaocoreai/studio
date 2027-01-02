import * as React from 'react'
import { GlyphClock as Clock, GlyphX as X } from '../glyphs'

import { Button } from './button'
import { useTranslation } from '@studio/sdk/react'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { cn } from './cn'

export interface TimePickerProps {
  value?: string | null // HH:mm:ss or HH:mm
  onChange?: (value: string) => void
  className?: string
  placeholder?: string
  useSeconds?: boolean
  disabled?: boolean
  /** Nested datetime-range pickers pass false. Single datetime clears the whole field via onChange(''). */
  clearable?: boolean
}

export function TimePicker({
  value = '',
  onChange,
  className,
  placeholder = 'Select time',
  useSeconds = false,
  disabled = false,
  clearable = true,
}: TimePickerProps) {
  const t = useTranslation()
  const [isOpen, setIsOpen] = React.useState(false)
  const normalizedValue = typeof value === 'string' ? value : ''

  const hours = Array.from({ length: 24 }, (_, i) => i.toString().padStart(2, '0'))
  const minutes = Array.from({ length: 60 }, (_, i) => i.toString().padStart(2, '0'))
  const seconds = Array.from({ length: 60 }, (_, i) => i.toString().padStart(2, '0'))

  const parts = normalizedValue.split(':')
  const selectedHour = parts[0] || '00'
  const selectedMinute = parts[1] || '00'
  const selectedSecond = parts[2] || '00'

  const handleTimeChange = (type: 'hour' | 'minute' | 'second', val: string) => {
    let newHour = selectedHour
    let newMinute = selectedMinute
    let newSecond = selectedSecond

    if (type === 'hour') newHour = val
    if (type === 'minute') newMinute = val
    if (type === 'second') newSecond = val

    const newValue =
      useSeconds || (parts[2] !== undefined && /^[0-5]\d$/.test(parts[2]))
        ? `${newHour}:${newMinute}:${newSecond}`
        : `${newHour}:${newMinute}`

    onChange?.(newValue)
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <div className="relative w-full min-w-0 max-w-[340px]">
        <PopoverTrigger asChild>
          <Button
            type="button"
            aria-label={placeholder}
            variant="outline"
            disabled={disabled}
            className={cn(
              'w-full justify-start text-left font-normal pl-3 pr-7',
              !normalizedValue && 'text-muted-foreground',
              className,
            )}
          >
            <Clock className="mr-2 h-4 w-4 shrink-0 opacity-50" />
            <span className="flex-1 truncate text-left">{normalizedValue || t(placeholder)}</span>
          </Button>
        </PopoverTrigger>
        {clearable && normalizedValue && (
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            className="absolute right-1 top-1"
            aria-label={t("Clear time")}
            disabled={disabled}
            onClick={() => onChange?.('')}
          >
            <X />
          </Button>
        )}
      </div>
      <PopoverContent className="w-auto p-0" align="start">
        <div className="flex h-64 divide-x overflow-hidden">
          <TimeColumn
            values={hours}
            selected={selectedHour}
            onSelect={(hour) => handleTimeChange('hour', hour)}
          />
          <TimeColumn
            values={minutes}
            selected={selectedMinute}
            onSelect={(minute) => handleTimeChange('minute', minute)}
          />
          {useSeconds ? (
            <TimeColumn
              values={seconds}
              selected={selectedSecond}
              onSelect={(second) => handleTimeChange('second', second)}
            />
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function TimeColumn({
  values,
  selected,
  onSelect,
}: {
  values: readonly string[]
  selected: string
  onSelect: (value: string) => void
}) {
  return (
    <div
      className="h-full min-h-0 w-16 overflow-y-auto overscroll-contain"
      onWheel={(event) => event.stopPropagation()}
    >
      <div className="flex flex-col p-1">
        {values.map((value) => (
          <Button
            key={value}
            type="button"
            variant={selected === value ? 'secondary' : 'ghost'}
            className="h-(--studio-control-height) w-full justify-center text-xs font-normal"
            onClick={() => onSelect(value)}
          >
            {value}
          </Button>
        ))}
      </div>
    </div>
  )
}
