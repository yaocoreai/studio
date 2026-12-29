import type { FieldValues } from 'react-hook-form'
import { useFormContext } from 'react-hook-form'
import { getStringProp } from '../form-control-utils'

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
import { PasswordInput } from '../../shadcn/password-input'

export default function FormPasswordControl<TValues extends FieldValues>({
  fieldSchema,
  disabled = false,
}: FormControlComponentProps<TValues>) {
  const { register } = useFormContext<TValues>()
  const boundFieldSchema = fieldSchema as FormValueFieldSchema<TValues>
  const autoComplete = getStringProp(fieldSchema.props, 'autoComplete') ?? 'new-password'
  const field = register(boundFieldSchema.name)

  return (
    <FormFieldScope name={boundFieldSchema.name}>
      <FormItem>
        <FormFieldHeader
          label={fieldSchema.label}
          required={fieldSchema.required}
          description={fieldSchema.description}
        />
        <FormFieldBody>
          <FormControl>
            <PasswordInput
              {...field}
              placeholder={fieldSchema.placeholder ? t(fieldSchema.placeholder) : undefined}
              disabled={disabled}
              autoComplete={autoComplete}
            />
          </FormControl>
          <FormMessage />
        </FormFieldBody>
      </FormItem>
    </FormFieldScope>
  )
}
