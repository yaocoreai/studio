import { useTranslation } from '@studio/sdk/react'
import { GlyphLoader2Icon as Loader2Icon } from '../glyphs'

import { cn } from './cn'

function Spinner({ className, ...props }: React.ComponentProps<'svg'>) {
  const t = useTranslation()
  return (
    <Loader2Icon
      role="status"
      aria-label={t('Loading')}
      className={cn('size-4 animate-spin', className)}
      {...props}
    />
  )
}

export { Spinner }
