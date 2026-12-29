import type { FieldValues } from 'react-hook-form'
import { useFormContext } from 'react-hook-form'

import { useStoredFieldValue } from '../form-value-subscription'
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
import { ColorPicker } from '../../shadcn/color-picker'

export default function FormColorPickerControl<TValues extends FieldValues>({
  fieldSchema,
  disabled = false,
}: FormControlComponentProps<TValues>) {
  const methods = useFormContext<TValues>()
  const boundFieldSchema = fieldSchema as FormValueFieldSchema<TValues>
  const [storedValue, commit] = useStoredFieldValue(methods, boundFieldSchema.name)
  const color = typeof storedValue === 'string' ? storedValue : ''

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
            <ColorPicker
              value={color}
              onChange={commit}
              placeholder={fieldSchema.placeholder ? t(fieldSchema.placeholder) : undefined}
              className={disabled ? 'pointer-events-none opacity-50' : ''}
              modes={boundFieldSchema.props?.modes === 'solid' ? 'solid' : 'all'}
            />
          </FormControl>
          <FormMessage />
        </FormFieldBody>
      </FormItem>
    </FormFieldScope>
  )
}
