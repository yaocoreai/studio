import { GlyphChevronLeft as ChevronLeft, GlyphChevronRight as ChevronRight } from '../glyphs'

import { AppDataBatchMenu } from './data-batch-menu'
import type { AppDataCursorPaginationProps } from './types'
import { Button } from '../shadcn/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../shadcn/select'
import { cn } from '../shadcn/cn'
import { t } from '../advanced-support'
import { formatCount } from '../advanced-support'

export function AppDataCursorPagination({
  total,
  page,
  pageSize,
  pageSizeOptions = [10, 20, 50, 100],
  hasNext,
  disabled,
  isLocked,
  selection,
  className,
  onPrevious,
  onNext,
  onPageSizeChange,
}: AppDataCursorPaginationProps) {
  const currentSize = pageSize ?? pageSizeOptions[0] ?? 10
  const locked = Boolean(isLocked?.())
  const finalPageSizeOptions = pageSizeOptions.includes(currentSize)
    ? pageSizeOptions
    : [...pageSizeOptions, currentSize].sort((a, b) => a - b)
  return (
    <div
      className={cn(
        'flex min-w-0 flex-wrap justify-between items-center gap-3 pb-1 text-sm text-muted-foreground',
        className,
      )}
    >
      <div className="flex max-w-full flex-wrap items-center justify-center gap-3">
        {selection ? <AppDataBatchMenu selection={selection} /> : null}
        <span>
          {total === undefined ? t('Records') : t('{total} records', { total: formatCount(total) })}
        </span>
        <span>{t('Page {page}', { page })}</span>
      </div>
      <div className="flex max-w-full flex-wrap items-center justify-center gap-3">
        {onPageSizeChange ? (
          <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
            <span className="font-medium text-foreground">{t('Rows per page')}</span>
            <Select
              disabled={locked}
              value={String(currentSize)}
              onValueChange={(value) => {
                if (!isLocked?.()) onPageSizeChange(Number(value))
              }}
            >
              <SelectTrigger className="w-[78px] bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent side="top">
                {finalPageSizeOptions.map((option) => (
                  <SelectItem key={option} value={String(option)}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            disabled={locked || page <= 1 || disabled}
            onClick={() => {
              if (!isLocked?.()) onPrevious()
            }}
          >
            <ChevronLeft className="size-4" />
            <span className="sr-only">{t('Previous page')}</span>
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            disabled={locked || !hasNext || disabled}
            onClick={() => {
              if (!isLocked?.()) onNext()
            }}
          >
            <ChevronRight className="size-4" />
            <span className="sr-only">{t('Next page')}</span>
          </Button>
        </div>
      </div>
    </div>
  )
}
