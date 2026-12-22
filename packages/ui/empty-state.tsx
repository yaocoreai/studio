import type { ReactNode } from 'react'
import { CircleAlert, Inbox, LoaderCircle } from 'lucide-react'
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyMedia,
  EmptyContent,
} from './shadcn/empty'
import { cn } from './shadcn/cn'

type EmptyStateProps = {
  children: ReactNode
  icon?: ReactNode
  title?: ReactNode
  action?: ReactNode
  compact?: boolean
  className?: string
}

function ViewState({
  kind,
  children,
  icon = <Inbox />,
  title,
  action,
  compact,
  className,
}: EmptyStateProps & { kind: 'empty' | 'loading' | 'error' }) {
  return (
    <Empty
      data-empty-state={kind === 'empty' ? '' : undefined}
      data-view-state={kind}
      role={kind === 'error' ? 'alert' : kind === 'loading' ? 'status' : undefined}
      className={cn(
        'w-full text-muted-foreground overflow-auto justify-center-safe',
        compact ? 'gap-1 p-2 md:p-2' : 'gap-3 px-4 py-5 md:px-4 md:py-5',
        className,
      )}
    >
      <EmptyHeader className="min-w-0 shrink-0 max-w-full gap-2 [overflow-wrap:anywhere]">
        {!compact && icon && (
          <EmptyMedia
            variant={kind === 'error' ? 'error' : 'default'}
            aria-hidden="true"
            className="mb-0 [&_svg]:size-8 [&_svg]:stroke-[1.5]"
          >
            {icon}
          </EmptyMedia>
        )}
        {title && <EmptyTitle className="text-base text-foreground">{title}</EmptyTitle>}
        <EmptyDescription className="text-sm leading-5">{children}</EmptyDescription>
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  )
}

export function EmptyState(props: EmptyStateProps) {
  return <ViewState {...props} kind="empty" />
}

export function ErrorState(props: EmptyStateProps) {
  return <ViewState icon={<CircleAlert />} {...props} kind="error" />
}

export function LoadingState(props: EmptyStateProps) {
  return (
    <ViewState
      icon={<LoaderCircle className="motion-safe:animate-spin" />}
      {...props}
      kind="loading"
    />
  )
}
