import { createElement, memo, type ReactNode } from 'react'
import type { FieldValues } from 'react-hook-form'

import {
  joinBindingPath,
  useBindingPathPrefix,
  useFormFieldActionFactories,
  type FormFieldActionFactory,
} from './field-chrome-context'
import { getFormControlComponent } from './registry'
import { getFieldSpanStyle } from './form-control-utils'
import type { AppFormLayout, FormControlRegistry, FormFieldSchema } from './types'
import { FormFieldActionProvider } from '../shadcn/form'
import { cn } from '../shadcn/cn'

type FormFieldRendererProps<TValues extends FieldValues> = {
  fieldSchema: FormFieldSchema<TValues>
  controls: FormControlRegistry<TValues>
  layout?: AppFormLayout
  disabled?: boolean
}

function resolveFieldAction(
  factory: FormFieldActionFactory | null,
  fieldSchema: FormFieldSchema<FieldValues>,
  bindingPathPrefix: string | null,
): ReactNode {
  if (!factory) return null
  if (!('name' in fieldSchema) || typeof fieldSchema.name !== 'string') {
    return factory(fieldSchema)
  }
  const bindingName = joinBindingPath(bindingPathPrefix, fieldSchema.name)
  return bindingName === fieldSchema.name
    ? factory(fieldSchema)
    : factory({
        ...fieldSchema,
        name: bindingName,
      })
}

function FieldRenderer<TValues extends FieldValues>({
  fieldSchema,
  controls,
  layout,
  disabled = false,
}: FormFieldRendererProps<TValues>) {
  const { before, after } = useFormFieldActionFactories()
  const bindingPathPrefix = useBindingPathPrefix()
  const definition = getFormControlComponent(fieldSchema.type, controls)
  const wrapped = typeof definition === 'object' && 'component' in definition
  const control = createElement(wrapped ? definition.component : definition, {
    fieldSchema,
    disabled: disabled || fieldSchema.disabled,
    controls,
  })

  if (fieldSchema.type === 'hidden') {
    return <div className="hidden">{control}</div>
  }

  const schema = fieldSchema as FormFieldSchema<FieldValues>

  return (
    <FormFieldActionProvider
      before={resolveFieldAction(before, schema, bindingPathPrefix)}
      after={resolveFieldAction(after, schema, bindingPathPrefix)}
    >
      <div
        className={cn('studio-field min-w-0', fieldSchema.wrapperClassName)}
        style={getFieldSpanStyle(fieldSchema.columnSpan, layout)}
      >
        {control}
      </div>
    </FormFieldActionProvider>
  )
}

export const FormFieldRenderer = memo(FieldRenderer) as typeof FieldRenderer
