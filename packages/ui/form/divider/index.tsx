import type { FieldValues } from 'react-hook-form'

import { getStringProp } from '../form-control-utils'
import type { FormControlComponentProps } from '../types'
import { Separator } from '../../shadcn/separator'
import { cn } from '../../shadcn/cn'

export default function FormDividerControl<TValues extends FieldValues>({
  fieldSchema,
}: FormControlComponentProps<TValues>) {
  const labelAlign = getStringProp(fieldSchema.props, 'labelAlign') ?? 'center'

  if (!fieldSchema.label) {
    return <Separator className="my-1" />
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        {labelAlign !== 'start' ? <Separator className="flex-1" /> : null}
        <span
          className={cn(
            'shrink-0 text-xs font-medium tracking-[0.12em] text-muted-foreground uppercase',
            labelAlign === 'start' && 'pr-3',
          )}
        >
          {fieldSchema.label}
        </span>
        <Separator className="flex-1" />
      </div>
    </div>
  )
}
