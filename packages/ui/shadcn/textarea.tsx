import { useTranslation } from '@studio/sdk/react'
import * as React from 'react'

import { cn } from './cn'

function Textarea({ className, placeholder, ...props }: React.ComponentProps<'textarea'>) {
  const t = useTranslation()
  return (
    <textarea
      placeholder={typeof placeholder === 'string' ? t(placeholder) : placeholder}
      data-slot="textarea"
      className={cn(
        'flex field-sizing-content min-h-14 w-full rounded-md border border-input bg-transparent px-2.5 py-1.5 text-sm shadow-xs transition-shadow outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:ring-destructive/40',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
