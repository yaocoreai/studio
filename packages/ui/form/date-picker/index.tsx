import type { FieldValues } from 'react-hook-form'
import { useFormContext } from 'react-hook-form'
import { format } from 'date-fns'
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
import { IconButton } from '../../index'
import { Popover, PopoverContent, PopoverTrigger } from '../../shadcn/popover'
import { cn } from '../../shadcn/cn'
import { t, useUiText } from '../../advanced-support'

export default function FormDatePickerControl<TValues extends FieldValues>({
  fieldSchema,
  disabled = false,
}: FormControlComponentProps<TValues>) {
  const uiText = useUiText()
  const { control } = useFormContext<TValues>()
  const boundFieldSchema = fieldSchema as FormValueFieldSchema<TValues>

  return (
    <FormField
      control={control}
      name={boundFieldSchema.name}
      render={({ field }) => {
        const fieldValue = field.value
        const selectedDate =
          typeof fieldValue === 'string' && fieldValue ? new Date(`${fieldValue}T00:00:00`) : undefined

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
                          !selectedDate && 'text-muted-foreground',
                        )}
                      >
                        {selectedDate ? (
                          <span className="flex-1 truncate text-left">
                            {format(selectedDate, 'yyyy-MM-dd')}
                          </span>
                        ) : (
                          <span className="flex-1 truncate text-left">
                            {fieldSchema.placeholder ? t(fieldSchema.placeholder) : t('Select a date')}
                          </span>
                        )}
                        <div className="ml-2 flex shrink-0 items-center">
                          <CalendarIcon className="h-4 w-4 opacity-50" />
                        </div>
                      </Button>
                    </FormControl>
                  </PopoverTrigger>
                  {selectedDate ? (
                    <IconButton
                      label={t('Clear {label}', { label: uiText(fieldSchema.label ?? '') })}
                      disabled={disabled}
                      className="mr-2"
                      onClick={() => field.onChange('')}
                    >
                      <X className="size-4 text-muted-foreground hover:text-foreground" />
                    </IconButton>
                  ) : null}
                </div>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={selectedDate}
                    defaultMonth={selectedDate}
                    onSelect={(date) => {
                      field.onChange(date ? format(date, 'yyyy-MM-dd') : '')
                    }}
                    disabled={disabled}
                  />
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
