import { Button as PlainButton } from '../../index'
import { useEffect, useMemo, useRef, useState } from 'react'
import { GlyphCheck as Check, GlyphChevronDown as ChevronDown, GlyphLoader2 as Loader2, GlyphPlus as Plus, GlyphX as X } from '../../glyphs'
import type { FieldValues } from 'react-hook-form'
import { useFormContext } from 'react-hook-form'

import type {
  FormControlComponentProps,
  FormFieldOption,
  FormValueFieldSchema,
} from '../types'
import { Badge } from '../../shadcn/badge'
import { Button } from '../../shadcn/button'
import { IconButton } from '../../index'
import { Checkbox } from '../../shadcn/checkbox'
import {
  FormControl,
  FormField,
  FormFieldBody,
  FormFieldHeader,
  FormItem,
  FormMessage,
} from '../../shadcn/form'
import { Input } from '../../shadcn/input'
import {
  InputGroup,
  InputGroupButton,
  InputGroupInput,
} from '../../shadcn/input-group'
import { Popover, PopoverContent, PopoverTrigger } from '../../shadcn/popover'
import { cn } from '../../shadcn/cn'
import { t, useUiText } from '../../advanced-support'

function normalizeOptions(
  value: unknown,
  optionsByValue?: Record<string, FormFieldOption>,
): FormFieldOption[] {
  if (!value) return []
  const items = Array.isArray(value) ? value : [value]

  return items
    .map((item) => {
      if (typeof item === 'object' && item !== null && 'value' in item) {
        return item as FormFieldOption
      }
      if (typeof item === 'string') {
        const trimmed = item.trim()
        if (!trimmed) return null
        return optionsByValue?.[trimmed] ?? { label: trimmed, value: trimmed }
      }
      return null
    })
    .filter((item): item is FormFieldOption => item !== null)
}

export default function FormAutocompleteControl<TValues extends FieldValues>({
  fieldSchema,
  disabled = false,
}: FormControlComponentProps<TValues>) {
  const uiText = useUiText()
  const { control } = useFormContext<TValues>()
  const boundFieldSchema = fieldSchema as FormValueFieldSchema<TValues>

  const isMultiple = !!fieldSchema.props?.multiple
  const emitValueOnly = fieldSchema.props?.emitValueOnly === true
  const localOptions = useMemo(
    () => fieldSchema.options ?? [],
    [fieldSchema.options],
  )

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [remoteOptions, setRemoteOptions] = useState<FormFieldOption[]>([])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const allAvailableOptions = useMemo(() => {
    const merged = [...localOptions]
    const seen = new Set(localOptions.map((option) => option.value))

    remoteOptions.forEach((option) => {
      if (!seen.has(option.value)) {
        merged.push(option)
        seen.add(option.value)
      }
    })

    return merged
  }, [localOptions, remoteOptions])

  const optionsByValue = useMemo(
    () =>
      Object.fromEntries(
        allAvailableOptions.map(
          (option) =>
            [option.value, option] satisfies [string, FormFieldOption],
        ),
      ),
    [allAvailableOptions],
  )

  useEffect(() => {
    if (!fieldSchema.onSearch || !open) return

    let active = true
    setFailed(false)
    const timeout = setTimeout(async () => {
      setLoading(true)
      try {
        const results = await fieldSchema.onSearch!(query)
        if (active) setRemoteOptions(results)
      } catch {
        if (active) {
          setRemoteOptions([])
          setFailed(true)
        }
      } finally {
        if (active) setLoading(false)
      }
    }, 300)
    return () => {
      active = false
      clearTimeout(timeout)
    }
  }, [query, fieldSchema.onSearch, open])

  return (
    <FormField
      control={control}
      name={boundFieldSchema.name}
      render={({ field }) => {
        const value = field.value
        if (
          isMultiple &&
          emitValueOnly &&
          fieldSchema.props?.allowCustom === true
        ) {
          const tags = normalizeOptions(value).map((option) => option.value)
          const addTags = (text: string) => {
            const seen = new Set(tags.map((tag) => tag.toLowerCase()))
            const next = [...tags]
            for (const part of text.split(/[,，\r\n]/)) {
              const tag = part.trim()
              if (!tag || seen.has(tag.toLowerCase())) continue
              seen.add(tag.toLowerCase())
              next.push(tag)
            }
            if (next.length !== tags.length) field.onChange(next)
            setQuery('')
          }
          return (
            <FormItem>
              <FormFieldHeader
                label={fieldSchema.label}
                required={fieldSchema.required}
                description={fieldSchema.description}
              />
              <FormFieldBody>
                <InputGroup className="h-auto min-h-(--studio-control-height) flex-wrap gap-1 px-2 py-1">
                  {tags.map((tag, index) => (
                    <Badge
                      key={tag}
                      variant="secondary"
                      className="max-w-full gap-1 pr-1"
                    >
                      <span className="truncate">{tag}</span>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-4"
                        disabled={disabled}
                        aria-label={t('Remove {label}', { label: tag })}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() =>
                          field.onChange(tags.filter((_, i) => i !== index))
                        }
                      >
                        <X className="size-3" />
                      </Button>
                    </Badge>
                  ))}
                  <FormControl>
                    <InputGroupInput
                      ref={field.ref}
                      className="h-7 min-w-20 px-1"
                      disabled={disabled}
                      autoComplete="off"
                      value={query}
                      placeholder={fieldSchema.placeholder}
                      onChange={(event) => setQuery(event.target.value)}
                      onBlur={() => {
                        addTags(query)
                        field.onBlur()
                      }}
                      onKeyDown={(event) => {
                        if (
                          event.nativeEvent.isComposing ||
                          event.keyCode === 229
                        )
                          return
                        if (['Enter', ',', '，'].includes(event.key)) {
                          event.preventDefault()
                          addTags(query)
                        } else if (
                          event.key === 'Backspace' &&
                          !query &&
                          tags.length
                        ) {
                          event.preventDefault()
                          field.onChange(tags.slice(0, -1))
                        }
                      }}
                    />
                  </FormControl>
                  <InputGroupButton
                    aria-label={t('Add')}
                    disabled={disabled || !query.trim()}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => addTags(query)}
                  >
                    <Plus className="size-4" />
                  </InputGroupButton>
                </InputGroup>
                <FormMessage />
              </FormFieldBody>
            </FormItem>
          )
        }
        const selectedOptions = normalizeOptions(value, optionsByValue)
        const selectedValues = selectedOptions.map((opt) => opt.value)
        const selectedValueSet = new Set(selectedValues)

        const filteredOptions = allAvailableOptions.filter((option) => {
          if (fieldSchema.onSearch) return true // Skip local filtering when remote search is enabled.
          const searchText =
            `${option.label} ${option.value} ${option.description ?? ''}`.toLowerCase()
          return searchText.includes(query.trim().toLowerCase())
        })

        const displayOptions = selectedOptions.map((opt) => {
          return optionsByValue[opt.value] ?? opt
        })

        const summaryText =
          displayOptions.length > 0
            ? displayOptions.map((option) => uiText(option.label)).join(', ')
            : fieldSchema.placeholder
              ? t(fieldSchema.placeholder)
              : t('Select {label}', { label: uiText(fieldSchema.label ?? '') })

        const handleSelect = (optionValue: string) => {
          const option = optionsByValue[optionValue] ?? {
            label: optionValue,
            value: optionValue,
          }
          const { label, value: v, description } = option
          const outputValue = emitValueOnly
            ? v
            : { label, value: v, description }

          if (isMultiple) {
            const nextOptions = selectedValueSet.has(optionValue)
              ? selectedOptions
                  .filter((item) => item.value !== optionValue)
                  .map((item) => (emitValueOnly ? item.value : item))
              : [...selectedOptions, option].map((item) =>
                  emitValueOnly ? item.value : item,
                )
            field.onChange(nextOptions)
          } else {
            field.onChange(outputValue)
            setOpen(false)
          }
        }

        return (
          <FormItem>
            <FormFieldHeader
              label={fieldSchema.label}
              required={fieldSchema.required}
              description={fieldSchema.description}
            />
            <FormFieldBody>
              <Popover
                open={open}
                onOpenChange={(nextOpen) => {
                  setOpen(nextOpen)
                  if (!nextOpen) {
                    setQuery('')
                    field.onBlur()
                  }
                }}
              >
                <div className="flex min-w-0 items-center gap-1">
                  <FormControl>
                    <PopoverTrigger asChild>
                      <Button
                        ref={triggerRef}
                        type="button"
                        variant="outline"
                        disabled={disabled}
                        className={cn(
                          'h-auto min-h-(--studio-control-height) w-full justify-between px-3 py-1 font-normal hover:bg-background',
                          displayOptions.length > 0
                            ? 'text-foreground'
                            : 'text-muted-foreground',
                        )}
                      >
                        <div className="flex flex-wrap gap-1 items-center min-w-0 flex-1">
                          {isMultiple && displayOptions.length > 0 ? (
                            displayOptions.map((option) => (
                              <Badge
                                key={option.value}
                                variant="secondary"
                                className="max-w-[150px] truncate gap-1 pr-1 py-0 h-6"
                              >
                                <span className="truncate">
                                  {uiText(option.label)}
                                </span>
                              </Badge>
                            ))
                          ) : (
                            <span className="truncate text-left">
                              {summaryText}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center shrink-0 ml-2">
                          <ChevronDown className="size-4 text-muted-foreground" />
                        </div>
                      </Button>
                    </PopoverTrigger>
                  </FormControl>
                  {displayOptions.length > 0 ? (
                    <IconButton
                      label={t('Clear {label}', {
                        label: uiText(fieldSchema.label ?? ''),
                      })}
                      disabled={disabled}
                      className="mr-2"
                      onClick={() =>
                        field.onChange(
                          isMultiple ? [] : emitValueOnly ? '' : null,
                        )
                      }
                    >
                      <X className="size-4 text-muted-foreground hover:text-foreground" />
                    </IconButton>
                  ) : null}
                </div>
                <PopoverContent
                  className="w-(--radix-popover-trigger-width) p-0"
                  align="start"
                  container={triggerRef.current?.closest<HTMLElement>(
                    '[data-slot="sheet-content"]',
                  )}
                >
                  <div className="p-3">
                    <div className="relative">
                      <Input
                        autoFocus
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder={t('Search {label}', {
                          label: uiText(fieldSchema.label ?? ''),
                        })}
                        disabled={disabled}
                        className={cn(fieldSchema.onSearch && 'pr-9')}
                      />
                      {loading && (
                        <div className="absolute right-3 top-1/2 -translate-y-1/2">
                          <Loader2 className="size-4 animate-spin text-muted-foreground" />
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="max-h-64 space-y-1 overflow-y-auto overscroll-contain border-t p-1">
                    {filteredOptions.length > 0 ? (
                      filteredOptions.map((option) => {
                        const checked = selectedValueSet.has(option.value)

                        return (
                          <PlainButton
                            variant="unstyled"
                            key={option.value}
                            type="button"
                            className={cn(
                              'flex w-full items-center gap-3 rounded-sm px-2 py-1 text-left text-sm transition hover:bg-accent hover:text-accent-foreground',
                              option.disabled &&
                                'cursor-not-allowed opacity-50',
                              !isMultiple && checked && 'bg-accent/50',
                            )}
                            onClick={() => handleSelect(option.value)}
                            disabled={disabled || option.disabled}
                          >
                            {isMultiple && (
                              <Checkbox
                                checked={checked}
                                disabled={disabled || option.disabled}
                                className="pointer-events-none"
                              />
                            )}
                            <span className="flex min-w-0 flex-1 flex-col">
                              <span className="truncate font-medium">
                                {uiText(option.label)}
                              </span>
                              {option.description ? (
                                <span className="truncate text-xs text-muted-foreground">
                                  {option.description
                                    ? uiText(option.description)
                                    : null}
                                </span>
                              ) : null}
                            </span>
                            {checked && !isMultiple && (
                              <Check className="size-4 shrink-0 text-primary" />
                            )}
                            {checked && isMultiple && (
                              <Check className="size-4 shrink-0 text-primary opacity-0 group-hover:opacity-100" />
                            )}
                          </PlainButton>
                        )
                      })
                    ) : (
                      <div className="px-2 py-6 text-center text-sm text-muted-foreground">
                        {loading
                          ? t('Searching...')
                          : failed
                            ? t('Failed to load data. Try again later.')
                            : t('No matching options')}
                      </div>
                    )}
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
