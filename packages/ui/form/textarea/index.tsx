import type { ChangeEvent, ReactNode } from 'react'
import type { FieldValues } from 'react-hook-form'
import { useFormContext } from 'react-hook-form'

import { getBooleanProp, getNumberProp, getStringProp } from '../form-control-utils'
import { cn } from '../../shadcn/cn'
import type { FormControlComponentProps, FormValueFieldSchema } from '../types'
import { t } from '../../advanced-support'
import {
  FormControl,
  FormFieldBody,
  FormFieldHeader,
  FormFieldScope,
  FormItem,
  FormMessage,
} from '../../shadcn/form'
import { InputGroup, InputGroupAddon, InputGroupTextarea } from '../../shadcn/input-group'
import { Textarea } from '../../shadcn/textarea'

export default function FormTextareaControl<TValues extends FieldValues>({
  fieldSchema,
  disabled = false,
}: FormControlComponentProps<TValues>) {
  const { register } = useFormContext<TValues>()
  const boundFieldSchema = fieldSchema as FormValueFieldSchema<TValues>
  const rows = getNumberProp(fieldSchema.props, 'rows') ?? 4
  const maxLength = getNumberProp(fieldSchema.props, 'maxLength')
  const readOnly = getBooleanProp(fieldSchema.props, 'readOnly') ?? false
  const className = getStringProp(fieldSchema.props, 'className')
  const endIcon = fieldSchema.props?.endIcon as ReactNode
  const field = register(boundFieldSchema.name)
  const placeholder = fieldSchema.placeholder ? t(fieldSchema.placeholder) : undefined
  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    void field.onChange(event)
  }

  return (
    <FormFieldScope name={boundFieldSchema.name}>
      <FormItem>
        <FormFieldHeader
          label={fieldSchema.label}
          required={fieldSchema.required}
          description={fieldSchema.description}
        />
        <FormFieldBody>
          {endIcon ? (
            <InputGroup data-disabled={disabled}>
              <FormControl>
                <InputGroupTextarea
                  {...field}
                  placeholder={placeholder}
                  disabled={disabled}
                  readOnly={readOnly}
                  rows={rows}
                  maxLength={maxLength}
                  className={cn('resize-y', className)}
                  onChange={onChange}
                />
              </FormControl>
              <InputGroupAddon align="inline-end" className="pl-0">
                {endIcon}
              </InputGroupAddon>
            </InputGroup>
          ) : (
            <FormControl>
              <Textarea
                {...field}
                placeholder={placeholder}
                disabled={disabled}
                readOnly={readOnly}
                rows={rows}
                maxLength={maxLength}
                className={cn('resize-y', className)}
                onChange={onChange}
              />
            </FormControl>
          )}
          <FormMessage />
        </FormFieldBody>
      </FormItem>
    </FormFieldScope>
  )
}
