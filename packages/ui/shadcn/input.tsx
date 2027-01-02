import { useTranslation } from '@studio/sdk/react'
import * as React from 'react'

import { useLabels } from '../workbench'
import { cn } from './cn'

function Input({ className, type, placeholder, ...props }: React.ComponentProps<'input'>) {
  const t = useTranslation()
  if (type === 'file' && !props.hidden && !className?.split(/\s+/).includes('hidden'))
    return <FileControl {...props} className={className} />
  return (
    <input
      data-slot="input"
      type={type}
      placeholder={typeof placeholder === 'string' ? t(placeholder) : placeholder}
      className={cn(
        'h-(--studio-control-height) w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-shadow outline-none selection:bg-primary selection:text-primary-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30',
        'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
        'aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40',
        className,
      )}
      {...props}
    />
  )
}

export { Input }

export function FileControl({
  selected,
  className,
  onChange,
  disabled,
  ...props
}: React.ComponentProps<'input'> & { selected?: File[] }) {
  const t = useLabels()
  const [local, setLocal] = React.useState<File[]>([])
  const files = selected ?? local
  const status =
    files.length > 1
      ? t("{count} files selected").replace("{count}", String(files.length))
      : files[0]?.name || t('No files selected')
  return (
    <span
      data-slot="file-picker"
      className={cn(
        'relative flex h-(--studio-control-height) w-full min-w-0 items-center justify-center gap-2 rounded-md border border-input px-3 text-sm leading-none shadow-xs focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30',
        disabled ? 'opacity-50' : 'hover:bg-accent',
        className,
      )}
    >
      <span className="shrink-0 font-medium">
        {t("Choose a file", props.multiple ? 'Select files' : 'Select file')}
      </span>
      <span className="truncate text-muted-foreground" aria-live="polite">
        {status}
      </span>
      <input
        data-slot="input"
        type="file"
        title={status}
        {...props}
        disabled={disabled}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 file:cursor-pointer disabled:cursor-not-allowed"
        onChange={(event) => {
          const input = event.currentTarget
          onChange?.(event)
          if (!selected) setLocal(Array.from(input.files || []))
        }}
      />
    </span>
  )
}
