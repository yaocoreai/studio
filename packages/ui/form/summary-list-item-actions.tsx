import { t } from '../advanced-support'
import { GlyphMoreHorizontal as MoreHorizontal, GlyphSquarePen as SquarePen } from '../glyphs'

import { ActionTooltip } from '../index'
import { Button } from '../shadcn/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '../shadcn/dropdown-menu'

export function SummaryListItemActions({
  disabled = false,
  canPreview = false,
  canCopy = true,
  canEdit = true,
  canDelete = true,
  onPreview,
  onDownload,
  onCopy,
  onEdit,
  onDelete,
}: {
  disabled?: boolean
  canPreview?: boolean
  canCopy?: boolean
  canEdit?: boolean
  canDelete?: boolean
  onPreview?: () => void
  onDownload?: () => void
  onCopy?: () => void
  onEdit?: () => void
  onDelete?: () => void
}) {
  const previewable = canPreview && Boolean(onPreview)
  const copyable = canCopy && Boolean(onCopy)
  const deletable = canDelete && Boolean(onDelete)
  if (canEdit && onEdit && !previewable && !onDownload && !copyable && !deletable) {
    const label = t('Edit')
    return (
      <ActionTooltip label={label}>
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          disabled={disabled}
          aria-label={label}
          onClick={onEdit}
        >
          <SquarePen />
        </Button>
      </ActionTooltip>
    )
  }
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          disabled={disabled && !previewable && !onDownload}
          aria-label={t('Actions')}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t('Actions')}</DropdownMenuLabel>
        {previewable ? (
          <DropdownMenuItem
            onSelect={() => {
              window.setTimeout(onPreview!, 0)
            }}
          >
            {t('Preview')}
          </DropdownMenuItem>
        ) : null}
        {canCopy && onCopy ? (
          <DropdownMenuItem disabled={disabled} onSelect={() => onCopy()}>
            {t('Copy')}
          </DropdownMenuItem>
        ) : null}
        {canEdit && onEdit ? (
          <DropdownMenuItem
            disabled={disabled}
            onSelect={() => {
              window.setTimeout(onEdit, 0)
            }}
          >
            {t('Edit')}
          </DropdownMenuItem>
        ) : null}
        {onDownload && (
          <DropdownMenuItem onSelect={() => window.setTimeout(onDownload, 0)}>
            {t('Download')}
          </DropdownMenuItem>
        )}
        {canDelete && onDelete ? (
          <DropdownMenuItem variant="destructive" disabled={disabled} onSelect={() => onDelete()}>
            {t('Delete')}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
