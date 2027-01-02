import { GlyphFilter as Filter } from '../glyphs'

import type { AppDataToolbarAction, AppDataToolbarProps } from './types'
import { translateNode } from '../advanced-support'
import { Button } from '../shadcn/button'
import { cn } from '../shadcn/cn'

function ActionButton({ action }: { action: AppDataToolbarAction }) {
  return (
    <Button
      type="button"
      variant={action.variant ?? 'outline'}
      size={action.size}
      disabled={action.disabled}
      onClick={() => void action.onClick?.()}
    >
      {action.icon}
      {translateNode(action.label)}
    </Button>
  )
}

export function AppDataToolbar({
  left,
  right,
  leftActions = [],
  rightActions = [],
  selection,
  showFilterToggle = false,
  isFilterVisible = false,
  onToggleFilter,
  filterToggleLabel = 'Filters',
  filterCount = 0,
  className,
}: AppDataToolbarProps) {
  const hasSelectionContent = Boolean(selection && selection.count > 0)
  const hasActions =
    hasSelectionContent ||
    showFilterToggle ||
    leftActions.length > 0 ||
    rightActions.length > 0 ||
    Boolean(left)
  const hasColumnContent = Boolean(right)

  if (!hasActions && !hasColumnContent) {
    return null
  }

  const actions = hasActions ? (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {showFilterToggle ? (
        <Button
          type="button"
          variant={isFilterVisible ? 'secondary' : 'outline'}
          onClick={onToggleFilter}
        >
          <Filter className="size-4" />
          {translateNode(filterToggleLabel)}
          {filterCount > 0 ? (
            <span className="rounded-full bg-background/80 px-1.5 py-0.5 text-[11px] leading-none">
              {filterCount}
            </span>
          ) : null}
        </Button>
      ) : null}

      {leftActions.map((action) => (
        <ActionButton key={action.key} action={action} />
      ))}

      {rightActions.map((action) => (
        <ActionButton key={action.key} action={action} />
      ))}

      {hasSelectionContent ? (
        <div className="flex flex-wrap items-center gap-2">
          {selection?.actions?.map((action) => (
            <ActionButton key={action.key} action={action} />
          ))}
        </div>
      ) : null}

      {left ? <div className="min-w-0">{left}</div> : null}
    </div>
  ) : null

  if (!hasColumnContent) {
    return actions ? <div className={className}>{actions}</div> : null
  }

  return (
    <div className={cn('flex min-w-0 flex-wrap items-center justify-between gap-2', className)}>
      {actions}
      <div className="ms-auto max-w-full empty:hidden">{right}</div>
    </div>
  )
}
