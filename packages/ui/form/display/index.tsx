import type { ReactNode } from 'react'
import type { FieldValues } from 'react-hook-form'
import { useFormContext } from 'react-hook-form'
import { useTrackedFormValues } from '../form-value-subscription'

import { t } from '../../advanced-support'
import type { FormControlComponentProps, FormValueFieldSchema } from '../types'
import {
  FormControl,
  FormField,
  FormFieldBody,
  FormFieldHeader,
  FormItem,
  FormMessage,
} from '../../shadcn/form'
import { Label } from '../../shadcn/label'
import { cn } from '../../shadcn/cn'

function ReactiveDisplay({ render }: { render: (values: unknown) => ReactNode }) {
  const form = useFormContext()
  const values = useTrackedFormValues(form, true)
  return <>{render(values)}</>
}

export default function FormDisplayControl<TValues extends FieldValues>({
  fieldSchema,
}: FormControlComponentProps<TValues>) {
  const { control } = useFormContext<TValues>()
  const valueClassName = 'min-h-(--studio-control-height)'

  const renderProp = fieldSchema.props?.render as ((value: unknown) => ReactNode) | undefined
  const contentProp = fieldSchema.props?.content as ReactNode | undefined

  // 1. With a name, render the current field value as a value control.
  if ('name' in fieldSchema && fieldSchema.name) {
    const boundFieldSchema = fieldSchema as FormValueFieldSchema<TValues>
    return (
      <FormField
        control={control}
        name={boundFieldSchema.name}
        render={({ field }) => {
          let content: ReactNode =
            typeof field.value === 'string' || typeof field.value === 'number' ? field.value : null

          if (typeof renderProp === 'function') {
            content = renderProp(field.value)
          } else if (contentProp !== undefined) {
            content = contentProp
          }

          return (
            <FormItem className={fieldSchema.wrapperClassName}>
              <FormFieldHeader
                label={fieldSchema.label}
                required={fieldSchema.required}
                description={fieldSchema.description}
              />
              <FormFieldBody>
                <FormControl>
                  <div
                    className={cn(
                      'flex w-full items-center py-1 text-sm text-foreground',
                      valueClassName,
                    )}
                  >
                    {content}
                  </div>
                </FormControl>
                <FormMessage />
              </FormFieldBody>
            </FormItem>
          )
        }}
      />
    )
  }

  // 2. Without a name, render custom content or content derived from the complete form value.
  let content: ReactNode = null
  if (typeof renderProp === 'function') {
    content = <ReactiveDisplay render={renderProp} />
  } else if (contentProp !== undefined) {
    content = contentProp
  }

  return (
    <div className={cn('grid min-w-0 gap-2', fieldSchema.wrapperClassName)}>
      {fieldSchema.label ? (
        <Label className="text-sm leading-5">
          {fieldSchema.label}
          {fieldSchema.required ? <span className="ml-1 text-destructive">*</span> : null}
        </Label>
      ) : null}
      {fieldSchema.description ? (
        <p className="text-[length:var(--studio-caption)] leading-normal text-muted-foreground">
          {typeof fieldSchema.description === 'string'
            ? t(fieldSchema.description)
            : fieldSchema.description}
        </p>
      ) : null}
      <div className={cn('flex w-full items-center py-1 text-sm text-foreground', valueClassName)}>
        {content}
      </div>
    </div>
  )
}
