import type { FieldValues } from 'react-hook-form'
import { useFormContext } from 'react-hook-form'
import { format, parseISO } from 'date-fns'
import { GlyphCalendarIcon as CalendarIcon } from '../../glyphs'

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
import { TimePicker } from '../../shadcn/time-picker'
import { cn } from '../../shadcn/cn'
import { getBooleanProp } from '../form-control-utils'
import { t } from '../../advanced-support'
import { pickerClockWithPrecision, readPickerDateTime } from './value'

export default function FormDateTimePickerControl<TValues extends FieldValues>({
  fieldSchema,
  disabled = false,
}: FormControlComponentProps<TValues>) {
  const { control } = useFormContext<TValues>()
  const boundFieldSchema = fieldSchema as FormValueFieldSchema<TValues>
  const useSeconds = getBooleanProp(fieldSchema.props, 'useSeconds') ?? false

  return (
    <FormField
      control={control}
      name={boundFieldSchema.name}
      render={({ field }) => {
        const stored = readPickerDateTime(field.value)
        const selectedDate = stored ? parseISO(stored.day) : undefined
        const storedTime = stored ? pickerClockWithPrecision(stored.time, useSeconds) : ''

        const handleDateSelect = (selectedDate: Date | undefined) => {
          if (!selectedDate) {
            field.onChange('')
            return
          }

          const currentTime = storedTime || (useSeconds ? '00:00:00' : '00:00')
          const newDateTime = `${format(selectedDate, 'yyyy-MM-dd')} ${currentTime}`
          field.onChange(newDateTime)
        }

        const handleTimeChange = (timeStr: string) => {
          if (!timeStr) {
            field.onChange('')
            return
          }
          const currentDate = stored?.day ?? format(new Date(), 'yyyy-MM-dd')
          field.onChange(`${currentDate} ${timeStr}`)
        }

        return (
          <FormItem className="flex flex-col">
            <FormFieldHeader
              label={fieldSchema.label}
              required={fieldSchema.required}
              description={fieldSchema.description}
            />
            <FormFieldBody>
              <div className="flex gap-2">
                <Popover>
                  <PopoverTrigger asChild>
                    <FormControl>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={disabled}
                        className={cn(
                          'flex-1 pl-3 text-left font-normal',
                          !stored && 'text-muted-foreground',
                        )}
                      >
                        {stored ? (
                          stored.day
                        ) : (
                          <span>
                            {fieldSchema.placeholder ? t(fieldSchema.placeholder) : t('Select date')}
                          </span>
                        )}
                        <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                      </Button>
                    </FormControl>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={selectedDate}
                      defaultMonth={selectedDate}
                      onSelect={handleDateSelect}
                      disabled={disabled}
                    />
                  </PopoverContent>
                </Popover>

                <div className="w-44">
                  <TimePicker
                    value={storedTime}
                    onChange={handleTimeChange}
                    disabled={disabled}
                    useSeconds={useSeconds}
                    placeholder={t('Select time')}
                  />
                </div>
              </div>
              <FormMessage />
            </FormFieldBody>
          </FormItem>
        )
      }}
    />
  )
}
