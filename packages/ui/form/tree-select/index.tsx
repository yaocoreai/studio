import { Button as PlainButton } from '../../index'
import { useMemo, useState } from 'react'
import { GlyphCheck as Check, GlyphChevronDown as ChevronDown, GlyphChevronRight as ChevronRight, GlyphSearch as Search, GlyphX as X } from '../../glyphs'
import type { FieldValues } from 'react-hook-form'
import { useFormContext } from 'react-hook-form'

import type { FormControlComponentProps, FormFieldOption, FormValueFieldSchema } from '../types'
import { Badge } from '../../shadcn/badge'
import { Button } from '../../shadcn/button'
import { Checkbox } from '../../shadcn/checkbox'
import {
  FormControl,
  FormField,
  FormFieldBody,
  FormFieldHeader,
  FormItem,
  FormMessage,
} from '../../shadcn/form'
import { IconButton } from '../../index'
import { Input } from '../../shadcn/input'
import { Popover, PopoverContent, PopoverTrigger } from '../../shadcn/popover'
import { cn } from '../../shadcn/cn'
import { t, useUiText } from '../../advanced-support'

type TreeSelectOptionValue = {
  value: string
  label?: string
}

function isTreeSelectOptionValue(value: unknown): value is TreeSelectOptionValue {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'value' in value &&
    typeof (value as { value?: unknown }).value === 'string',
  )
}

function normalizeValues(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return item.trim()
        if (isTreeSelectOptionValue(item)) return item.value.trim()
        return null
      })
      .filter((item): item is string => item !== null && item.length > 0)
  }
  if (typeof value === 'string') {
    const normalizedValue = value.trim()
    return normalizedValue ? [normalizedValue] : []
  }
  if (isTreeSelectOptionValue(value)) {
    const normalizedValue = value.value.trim()
    return normalizedValue ? [normalizedValue] : []
  }
  return []
}

interface TreeNodeProps {
  option: FormFieldOption
  selectedKeys: Set<string>
  expandedKeys: Set<string>
  onToggleExpand: (value: string) => void
  onSelect: (value: string) => void
  multiple?: boolean
  disabled?: boolean
  level?: number
}

function TreeNode({
  option,
  selectedKeys,
  expandedKeys,
  onToggleExpand,
  onSelect,
  multiple,
  disabled,
  level = 0,
}: TreeNodeProps) {
  const uiText = useUiText()
  const isExpanded = expandedKeys.has(option.value)
  const isSelected = selectedKeys.has(option.value)
  const hasChildren = option.children && option.children.length > 0
  const isDisabled = disabled || option.disabled

  return (
    <div className="flex flex-col gap-1">
      <PlainButton
        variant="unstyled"
        type="button"
        className={cn(
          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition hover:bg-accent hover:text-accent-foreground',
          isSelected && !multiple && 'bg-accent text-accent-foreground font-medium',
          isDisabled && 'cursor-not-allowed opacity-50',
        )}
        style={{ paddingLeft: `${level * 1.2 + 0.5}rem` }}
        onClick={() => !isDisabled && onSelect(option.value)}
        disabled={isDisabled}
      >
        <div className="flex size-4 items-center justify-center shrink-0">
          {hasChildren ? (
            <div
              className="cursor-pointer hover:bg-muted rounded p-0.5"
              onClick={(e) => {
                e.stopPropagation()
                onToggleExpand(option.value)
              }}
            >
              {isExpanded ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
            </div>
          ) : null}
        </div>

        {multiple && (
          <Checkbox
            checked={isSelected}
            disabled={isDisabled}
            className="size-4"
            onCheckedChange={() => !isDisabled && onSelect(option.value)}
            onClick={(e) => e.stopPropagation()}
          />
        )}

        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate">{uiText(option.label)}</span>
          {option.description ? (
            <span className="text-xs text-muted-foreground line-clamp-1">
              {uiText(option.description)}
            </span>
          ) : null}
        </span>

        {isSelected && !multiple && <Check className="size-4 shrink-0 text-primary" />}
      </PlainButton>

      {hasChildren && isExpanded && (
        <div className="flex flex-col gap-1">
          {option.children!.map((child) => (
            <TreeNode
              key={child.value}
              option={child}
              selectedKeys={selectedKeys}
              expandedKeys={expandedKeys}
              onToggleExpand={onToggleExpand}
              onSelect={onSelect}
              multiple={multiple}
              disabled={disabled}
              level={level + 1}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export default function FormTreeSelectControl<TValues extends FieldValues>({
  fieldSchema,
  disabled = false,
}: FormControlComponentProps<TValues>) {
  const uiText = useUiText()
  const { control } = useFormContext<TValues>()
  const boundFieldSchema = fieldSchema as FormValueFieldSchema<TValues>
  const isMultiple = !!fieldSchema.props?.multiple
  const emitValueOnly = fieldSchema.props?.emitValueOnly === true

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set())
  const options = useMemo(() => fieldSchema.options ?? [], [fieldSchema.options])

  // Helper to flatten options for easier searching and lookup
  const flatOptions = useMemo(() => {
    const flat: FormFieldOption[] = []
    const walk = (items: FormFieldOption[]) => {
      items.forEach((item) => {
        flat.push(item)
        if (item.children) walk(item.children)
      })
    }
    walk(options)
    return flat
  }, [options])

  const optionMap = useMemo(() => {
    return new Map(flatOptions.map((opt) => [opt.value, opt]))
  }, [flatOptions])

  const getOptionDisplayLabel = (option?: { label?: string; value: string }) => {
    if (!option) return ''

    const normalizedLabel = option.label?.trim()
    if (normalizedLabel) return uiText(normalizedLabel)

    return option.value
  }

  // Filter options based on query while preserving tree structure
  const filteredOptions = useMemo(() => {
    if (!query.trim()) return options

    const lowerQuery = query.toLowerCase()

    const filterTree = (items: FormFieldOption[]): FormFieldOption[] | null => {
      const result: FormFieldOption[] = []

      items.forEach((item) => {
        const matches =
          item.label.toLowerCase().includes(lowerQuery) ||
          item.value.toLowerCase().includes(lowerQuery) ||
          item.description?.toLowerCase().includes(lowerQuery)

        const filteredChildren = item.children ? filterTree(item.children) : null

        if (matches || (filteredChildren && filteredChildren.length > 0)) {
          result.push({
            ...item,
            children: filteredChildren || undefined,
          })
        }
      })

      return result.length > 0 ? result : null
    }

    return filterTree(options) || []
  }, [options, query])

  const toggleExpand = (value: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(value)) {
        next.delete(value)
      } else {
        next.add(value)
      }
      return next
    })
  }

  return (
    <FormField
      control={control}
      name={boundFieldSchema.name}
      render={({ field }) => {
        const selectedValues = normalizeValues(field.value)
        const selectedValueSet = new Set(selectedValues)

        const selectedOptions = selectedValues.map((val) => {
          const fromMap = optionMap.get(val)
          if (fromMap) return fromMap

          const findInField = (fieldValue: unknown): TreeSelectOptionValue | null => {
            if (Array.isArray(fieldValue)) {
              return (
                fieldValue.find(
                  (item): item is TreeSelectOptionValue =>
                    isTreeSelectOptionValue(item) && item.value === val,
                ) ?? null
              )
            }
            if (isTreeSelectOptionValue(fieldValue) && fieldValue.value === val) {
              return fieldValue
            }
            return null
          }
          const found = findInField(field.value)
          if (found) return { value: val, label: found.label, disabled: false }

          return { value: val, label: val }
        })

        const summaryText = isMultiple
          ? selectedOptions.length > 0
            ? selectedOptions.map((option) => getOptionDisplayLabel(option)).join(', ')
            : fieldSchema.placeholder
              ? t(fieldSchema.placeholder)
              : t('Select {label}', { label: uiText(fieldSchema.label ?? '') })
          : getOptionDisplayLabel(selectedOptions[0]) ||
            (fieldSchema.placeholder
              ? t(fieldSchema.placeholder)
              : t('Select {label}', { label: uiText(fieldSchema.label ?? '') }))

        const handleSelect = (value: string) => {
          const getOutputValue = (v: string) => {
            const opt = optionMap.get(v)
            return { value: v, label: opt?.label ?? v }
          }

          if (isMultiple) {
            const isSelected = selectedValueSet.has(value)
            let nextValues: Array<string | TreeSelectOptionValue>

            if (isSelected) {
              nextValues = Array.isArray(field.value)
                ? (field.value as Array<string | TreeSelectOptionValue>).filter((item) =>
                    isTreeSelectOptionValue(item) ? item.value !== value : item !== value,
                  )
                : []
            } else {
              const newItem = emitValueOnly ? value : getOutputValue(value)
              nextValues = Array.isArray(field.value) ? [...field.value, newItem] : [newItem]
            }
            field.onChange(nextValues)
          } else {
            field.onChange(emitValueOnly ? value : getOutputValue(value))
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
                        type="button"
                        variant="outline"
                        disabled={disabled}
                        className={cn(
                          'w-full justify-between px-3 py-0 font-normal',
                          selectedOptions.length > 0 ? 'text-foreground' : 'text-muted-foreground',
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate text-left">{summaryText}</span>
                        <div className="ml-2 flex shrink-0 items-center">
                          <ChevronDown className="size-4 text-muted-foreground" />
                        </div>
                      </Button>
                    </PopoverTrigger>
                  </FormControl>
                  {selectedOptions.length > 0 ? (
                    <IconButton
                      label={t('Clear {label}', { label: uiText(fieldSchema.label ?? '') })}
                      disabled={disabled}
                      className="mr-2"
                      onClick={() => field.onChange(isMultiple ? [] : emitValueOnly ? '' : null)}
                    >
                      <X className="size-4 text-muted-foreground hover:text-foreground" />
                    </IconButton>
                  ) : null}
                </div>
                <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
                  <div className="space-y-3 p-3">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder={t('Search {label}', { label: uiText(fieldSchema.label ?? '') })}
                        disabled={disabled}
                        className="pl-9"
                      />
                    </div>
                    {isMultiple && selectedOptions.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {selectedOptions.map((option) => (
                          <Badge key={option.value} variant="secondary" className="gap-1 pr-1">
                            <span>{getOptionDisplayLabel(option)}</span>
                            <PlainButton
                              variant="unstyled"
                              type="button"
                              className="rounded-sm p-0.5 opacity-70 transition hover:opacity-100 focus-visible:outline-none"
                              onClick={() => handleSelect(option.value)}
                              disabled={disabled || option.disabled}
                              aria-label={t('Remove {option}', {
                                option: getOptionDisplayLabel(option),
                              })}
                            >
                              <X className="size-3" />
                            </PlainButton>
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex max-h-80 flex-col gap-1 overflow-y-auto border-t p-1">
                    {filteredOptions.length > 0 ? (
                      filteredOptions.map((option) => (
                        <TreeNode
                          key={option.value}
                          option={option}
                          selectedKeys={selectedValueSet}
                          expandedKeys={expandedKeys}
                          onToggleExpand={toggleExpand}
                          onSelect={handleSelect}
                          multiple={isMultiple}
                          disabled={disabled}
                        />
                      ))
                    ) : (
                      <div className="px-2 py-6 text-center text-sm text-muted-foreground">
                        {t('No matching options')}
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
