import { useFormContext } from 'react-hook-form'
import { CodeEditor } from '../code-editor'
import { FormField, FormFieldHeader, FormItem, FormMessage } from '../shadcn/form'
import type { FormControlComponentProps } from './types'
import { t } from '../advanced-support'
export default function SourceEditor({ fieldSchema: field, disabled }: FormControlComponentProps) {
  const { control } = useFormContext()
  if (!('name' in field) || !field.name) return null
  const language =
    field.type === 'code'
      ? String(field.props?.language ?? 'plaintext')
      : field.type === 'markdown'
        ? 'markdown'
        : 'html'
  return (
    <FormField
      control={control}
      name={field.name}
      render={({ field: binding }) => (
        <FormItem>
          <FormFieldHeader
            label={field.label}
            required={field.required}
            description={field.description}
          />
          {binding.value != null && typeof binding.value !== 'string' ? (
            <p>{t('Register a custom control for structured values.')}</p>
          ) : (
            <div className="h-64 min-w-0 overflow-hidden rounded-md border">
              <CodeEditor
                language={language}
                value={binding.value ?? ''}
                locked={disabled || field.props?.readOnly === true}
                update={binding.onChange}
                wrap
              />
            </div>
          )}
          <FormMessage />
        </FormItem>
      )}
    />
  )
}
