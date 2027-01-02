import type { FieldValues } from 'react-hook-form'
import { useFormContext } from 'react-hook-form'
import { format, parseISO } from 'date-fns'
import { GlyphCalendarIcon as CalendarIcon, GlyphX as X } from '../../glyphs'

import type { FormControlComponentProps, FormValueFieldSchema } from '../types'
import {
  FormControl,
  FormField,
  FormFieldBody,
  FormFieldHeader,
  FormItem,
  FormMessage,
} from '../../shadcn/form'
import { Button } from '../../shadcn/button'
import { Calendar } from '../../shadcn/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '../../shadcn/popover'
import { IconButton } from '../../index'
import { TimePicker } from '../../shadcn/time-picker'
import { cn } from '../../shadcn/cn'
import { getBooleanProp } from '../form-control-utils'
import { t, useUiText } from '../../advanced-support'
import { pickerClockWithPrecision, readPickerDateTime } from '../datetime-picker/value'

export default function FormDateTimeRangePickerControl<TValues extends FieldValues>({
  fieldSchema,
  disabled = false,
}: FormControlComponentProps<TValues>) {
  const uiText = useUiText()
  const { control } = useFormContext<TValues>()
  const boundFieldSchema = fieldSchema as FormValueFieldSchema<TValues>
  const useSeconds = getBooleanProp(fieldSchema.props, 'useSeconds') ?? false
  const defaultStartTime = useSeconds ? '00:00:00' : '00:00'
  const defaultEndTime = useSeconds ? '23:59:59' : '23:59'

  return (
    <FormField
      control={control}
      name={boundFieldSchema.name}
      render={({ field }) => {
        const value = Array.isArray(field.value) ? field.value : ['', '']
        const startValue = value[0] || ''
        const endValue = value[1] || ''

        const readEndpoint = (value: unknown) => {
          const stored = readPickerDateTime(value)
          return stored
            ? { ...stored, time: pickerClockWithPrecision(stored.time, useSeconds) }
            : undefined
        }
        const start = readEndpoint(startValue)
        const end = readEndpoint(endValue)
        const startDate = start ? parseISO(start.day) : undefined
        const endDate = end ? parseISO(end.day) : undefined
        const updateEndpoint = (
          stored: typeof start,
          fallbackTime: string,
          date?: Date,
          time?: string,
        ) => {
          const day = date
            ? format(date, 'yyyy-MM-dd')
            : (stored?.day ?? format(new Date(), 'yyyy-MM-dd'))
          return `${day} ${time || stored?.time || fallbackTime}`
        }
        const handleStartChange = (date?: Date, time?: string) => {
          field.onChange([updateEndpoint(start, defaultStartTime, date, time), endValue])
        }
        const handleEndChange = (date?: Date, time?: string) => {
          field.onChange([startValue, updateEndpoint(end, defaultEndTime, date, time)])
        }
        const startLabel = start ? `${start.day} ${start.time}` : '…'
        const endLabel = end ? `${end.day} ${end.time}` : '…'
        const summary = start || end ? `${startLabel} – ${endLabel}` : null

        return (
          <FormItem className="flex flex-col">
            <FormFieldHeader
              label={fieldSchema.label}
              required={fieldSchema.required}
              description={fieldSchema.description}
            />
            <FormFieldBody>
              <Popover>
                <div className="flex min-w-0 items-center gap-1">
                  <PopoverTrigger asChild>
                    <FormControl>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={disabled}
                        className={cn(
                          'w-full pl-3 text-left font-normal',
                          !summary && 'text-muted-foreground',
                        )}
                      >
                        {summary ? (
                          <span className="flex-1 truncate text-left">{summary}</span>
                        ) : (
                          <span className="flex-1 truncate text-left">
                            {fieldSchema.placeholder
                              ? t(fieldSchema.placeholder)
                              : t('Select a datetime range')}
                          </span>
                        )}
                        <div className="ml-2 flex shrink-0 items-center">
                          <CalendarIcon className="h-4 w-4 opacity-50" />
                        </div>
                      </Button>
                    </FormControl>
                  </PopoverTrigger>
                  {startValue || endValue ? (
                    <IconButton
                      label={t('Clear {label}', { label: uiText(fieldSchema.label ?? '') })}
                      disabled={disabled}
                      className="mr-2"
                      onClick={() => field.onChange(['', ''])}
                    >
                      <X className="size-4 text-muted-foreground hover:text-foreground" />
                    </IconButton>
                  ) : null}
                </div>
                <PopoverContent className="w-auto max-w-(--radix-popover-content-available-width) max-h-(--radix-popover-content-available-height) overflow-auto p-3" align="start">
                  <div className="flex flex-wrap gap-4">
                    <div className="space-y-2">
                      <Calendar
                        mode="single"
                        selected={startDate}
                        defaultMonth={startDate}
                        onSelect={(d) => d && handleStartChange(d)}
                        disabled={disabled}
                      />
                      <TimePicker
                        value={start?.time ?? ''}
                        onChange={(time) => handleStartChange(undefined, time)}
                        disabled={disabled}
                        useSeconds={useSeconds}
                        placeholder={t('Start time')}
                        clearable={false}
                      />
                    </div>
                    <div className="space-y-2">
                      <Calendar
                        mode="single"
                        selected={endDate}
                        defaultMonth={endDate}
                        onSelect={(d) => d && handleEndChange(d)}
                        disabled={disabled}
                      />
                      <TimePicker
                        value={end?.time ?? ''}
                        onChange={(time) => handleEndChange(undefined, time)}
                        disabled={disabled}
                        useSeconds={useSeconds}
                        placeholder={t('End time')}
                        clearable={false}
                      />
                    </div>
                  </div>
                </PopoverContent>
              </Popover>
              <FormMessage />
            </FormFieldBody>
          </FormItem>
        )
      }}
    />
  )
}
