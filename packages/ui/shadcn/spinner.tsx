import { useTranslation } from '@studio/sdk'
import { Loader2Icon } from 'lucide-react'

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
