import { useState } from 'react'
import { AppDataView, useLabels } from '@studio/ui'

const items = ['Atlas', 'Birch', 'Cedar', 'Delta', 'Echo'].map((name) => ({
  name,
}))
export default function DataExample({ cursor = false }: { cursor?: boolean }) {
  const t = useLabels()
  const [rows, setRows] = useState(items)
  const [selected, select] = useState<Record<string, boolean>>({})
  const [query, filter] = useState('')
  const [page, go] = useState(1)
  const matches = rows.filter((row) => row.name.toLowerCase().includes(query.toLowerCase()))
  const pages = Math.max(1, Math.ceil(matches.length / 2))
  const search = (value: string) => {
    filter(value)
    go(1)
    select({})
  }
  return (
    <div className="w-full">
      <AppDataView
        initialFilterVisible={!cursor}
        filterForm={{
          defaultValues: { name: query },
          fields: [{ type: 'input', name: 'name', label: t('Name') }],
          onSubmit: (values) => search(values.name),
          onReset: () => search(''),
        }}
        toolbar={{
          showFilterToggle: true,
          filterCount: query ? 1 : 0,
          selection: {
            count: Object.values(selected).filter(Boolean).length,
            onClear: () => select({}),
            actions: [
              {
                key: 'hide',
                label: t('Hide'),
                onClick: () => {
                  setRows(rows.filter((row) => !selected[row.name]))
                  search(query)
                },
              },
            ],
          },
        }}
        table={{
          data: matches.slice((page - 1) * 2, page * 2),
          columns: [{ accessorKey: 'name', header: t('Name') }],
          getRowId: (row) => row.name,
          enableRowSelection: true,
          rowSelection: selected,
          onRowSelectionChange: select,
        }}
        pagination={
          cursor
            ? undefined
            : {
                total: matches.length,
                page,
                totalPages: pages,
                onPageChange: go,
              }
        }
        cursorPagination={
          cursor
            ? {
                page,
                hasNext: page < pages,
                onPrevious: () => go(page - 1),
                onNext: () => go(page + 1),
              }
            : undefined
        }
      />
    </div>
  )
}
