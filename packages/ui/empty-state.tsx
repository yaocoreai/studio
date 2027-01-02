import type { ReactNode } from 'react'
import { GlyphInbox as Inbox } from './glyphs'
import { statusIcons } from './status'
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyMedia,
  EmptyContent,
} from './shadcn/empty'
import { cn } from './shadcn/cn'

type StateProps = {
  children?: ReactNode
  description?: ReactNode
  icon?: ReactNode
  title?: ReactNode
  action?: ReactNode
  size?: 'default' | 'compact' | 'inline'
  className?: string
}

const icons = {
  empty: Inbox,
  loading: statusIcons.pending,
  info: statusIcons.info,
  success: statusIcons.success,
  warning: statusIcons.warning,
  error: statusIcons.error,
}

/** A persistent state for a view, a smaller panel or an inline region. */
export function ViewState({
  kind,
  children,
  description = children,
  icon,
  title,
  action,
  size = 'default',
  className,
}: StateProps & { kind: keyof typeof icons }) {
  const Icon = icons[kind]
  const inline = size === 'inline'
  const small = size !== 'default'
  const media = icon === undefined
    ? <Icon className={kind === 'loading' ? 'motion-safe:animate-spin' : undefined} />
    : icon
  return (
    <Empty
      data-empty-state={kind === 'empty' ? '' : undefined}
      data-view-state={kind}
      data-state-size={size}
      role={kind === 'error' ? 'alert' : kind === 'empty' ? undefined : 'status'}
      className={cn(
        'max-w-full text-muted-foreground',
        inline
          ? 'inline-flex flex-none flex-row flex-wrap justify-start gap-2 p-0 text-left md:p-0'
          : 'w-full overflow-auto justify-center-safe',
        size === 'compact' && 'gap-2 px-2 py-3 md:px-2 md:py-3',
        size === 'default' && 'gap-3 px-4 py-6 md:px-4 md:py-6',
        className,
      )}
    >
      <EmptyHeader className={cn(
        'min-w-0 max-w-full [overflow-wrap:anywhere]',
        small ? 'flex-row text-left' : 'shrink-0 gap-3',
        inline && 'gap-1.5',
      )}>
        {media && (
          <EmptyMedia
            aria-hidden="true"
            className={cn(
              'mb-0',
              inline ? '[&_svg]:size-3.5' : small ? '[&_svg]:size-[18px]' : '[&_svg]:size-8 [&_svg]:stroke-[1.5]',
              kind === 'error' && 'text-destructive',
              kind === 'warning' && 'text-[color:var(--status-warning)]',
              kind === 'success' && 'text-[color:var(--status-success)]',
            )}
          >
            {media}
          </EmptyMedia>
        )}
        <div className="min-w-0 space-y-1">
          {title && <EmptyTitle className={cn('text-foreground', small ? 'text-sm' : 'text-base')}>{title}</EmptyTitle>}
          {description != null && (
            <EmptyDescription className={inline ? 'text-xs' : small ? 'text-[13px] leading-5' : 'text-sm leading-5'}>
              {description}
            </EmptyDescription>
          )}
        </div>
      </EmptyHeader>
      {action && <EmptyContent className={inline ? 'w-auto' : undefined}>{action}</EmptyContent>}
    </Empty>
  )
}

type EmptyStateProps = StateProps & { compact?: boolean }

export function EmptyState({ compact, ...props }: EmptyStateProps) {
  return <ViewState size={compact ? 'compact' : 'default'} {...props} kind="empty" />
}

export function ErrorState({ compact, ...props }: EmptyStateProps) {
  return <ViewState size={compact ? 'compact' : 'default'} {...props} kind="error" />
}

export function LoadingState({ compact, ...props }: EmptyStateProps) {
  return <ViewState size={compact ? 'compact' : 'default'} {...props} kind="loading" />
}
