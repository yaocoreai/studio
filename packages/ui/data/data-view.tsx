import { useRef, useState } from 'react'
import type { RowData } from '@tanstack/react-table'
import type { FieldValues, UseFormReturn } from 'react-hook-form'

import { AppDataFilterForm } from './data-filter-form'
import { AppDataCursorPagination } from './data-cursor-pagination'
import { AppDataPagination } from './data-pagination'
import { AppDataToolbar } from './data-toolbar'
import type { AppDataViewFilterFormProps, AppDataViewProps } from './types'
import { AppTable } from '../table'
import { cn } from '../shadcn/cn'

import { useAppDataFilterQuery } from './use-data-filter-query'
export function AppDataView<TValues extends FieldValues = FieldValues, TData extends RowData = RowData>(
  props: AppDataViewProps<TValues, TData>,
) {
  const filter = props.filterForm
  if (
    filter &&
    'navigation' in filter &&
    filter.navigation &&
    filter.urlQuery !== false &&
    filter.defaultValues
  ) {
    return <NavigatedDataView {...props} filterForm={filter} />
  }
  return <DataView {...props} />
}
function NavigatedDataView<TValues extends FieldValues, TData extends RowData>({
  filterForm,
  ...props
}: AppDataViewProps<TValues, TData> & {
  filterForm: Extract<AppDataViewFilterFormProps<TValues>, { query?: never }>
}) {
  const { navigation, urlQuery, defaultValues, ...rest } = filterForm
  const query = useAppDataFilterQuery({
    defaults: defaultValues as TValues,
    fields: rest.fields,
    navigation,
    urlQuery,
  })
  return <DataView {...props} filterForm={{ ...rest, query }} />
}
function DataView<TValues extends FieldValues = FieldValues, TData extends RowData = RowData>({
  filterSummary,
  filterForm,
  toolbar,
  table,
  content,
  pagination,
  cursorPagination,
  initialFilterVisible = false,
  onFilterVisibilityChange,
  className,
  contentClassName,
  columnValues,
}: AppDataViewProps<TValues, TData>) {
  const [isFilterVisible, setIsFilterVisible] = useState(initialFilterVisible)
  const filterDraft = useRef<UseFormReturn<TValues>>(null)
  const filterPanel = useRef<HTMLDivElement>(null)
  const batchSelection = toolbar?.selection
  const hasBatchActions = (batchSelection?.actions?.length ?? 0) > 0
  const hasFooter = Boolean(pagination || cursorPagination)
  const footerSelection = hasBatchActions && hasFooter ? batchSelection : undefined
  const toolbarSelection = footerSelection ? undefined : toolbar?.selection

  return (
    <div className={cn('min-w-0', className)}>
      <div className={cn('min-w-0 space-y-5', contentClassName)}>
        {filterSummary ? <div className="flex flex-wrap gap-2">{filterSummary}</div> : null}

        {toolbar ? (
          <AppDataToolbar
            {...toolbar}
            selection={toolbarSelection}
            isFilterVisible={isFilterVisible}
            onToggleFilter={
              toolbar.showFilterToggle
                ? () => {
                    setIsFilterVisible(!isFilterVisible)
                    onFilterVisibilityChange?.(!isFilterVisible)
                  }
                : undefined
            }
          />
        ) : null}

        {filterForm && isFilterVisible ? (
          <AppDataFilterForm {...filterForm} draftRef={filterDraft} panelRef={filterPanel} />
        ) : null}

        {content ??
          (table ? (
            <AppTable<TData> {...table} columnValues={columnValues ?? table.columnValues} />
          ) : null)}

        {pagination ? (
          <AppDataPagination {...pagination} selection={footerSelection ?? pagination.selection} />
        ) : null}
        {cursorPagination ? (
          <AppDataCursorPagination
            {...cursorPagination}
            selection={
              pagination ? cursorPagination.selection : (footerSelection ?? cursorPagination.selection)
            }
          />
        ) : null}
      </div>
    </div>
  )
}
