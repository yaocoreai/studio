import type { FieldValues } from 'react-hook-form'

import { useUiText } from '../../advanced-support'
import { getStringProp } from '../form-control-utils'
import type { FormControlComponentProps } from '../types'
import { cn } from '../../shadcn/cn'

const headingClassNameMap = {
  sm: 'text-[1.125em] font-semibold tracking-tight',
  md: 'text-[1.25em] font-semibold tracking-tight',
  lg: 'text-[1.5em] font-bold tracking-tight',
} as const

export default function FormHeadingControl<TValues extends FieldValues>({
  fieldSchema,
}: FormControlComponentProps<TValues>) {
  const uiText = useUiText()
  const size = getStringProp(fieldSchema.props, 'size')
  const resolvedSize = size === 'sm' || size === 'lg' ? size : 'md'

  return (
    <div className="space-y-1">
      {fieldSchema.label ? (
        <div className={cn(headingClassNameMap[resolvedSize])}>
          {typeof fieldSchema.label === 'string' ? uiText(fieldSchema.label) : fieldSchema.label}
        </div>
      ) : null}
      {fieldSchema.description ? (
        <p className="text-[length:var(--studio-caption)] leading-normal text-muted-foreground">
          {typeof fieldSchema.description === 'string'
            ? uiText(fieldSchema.description)
            : fieldSchema.description}
        </p>
      ) : null}
    </div>
  )
}
