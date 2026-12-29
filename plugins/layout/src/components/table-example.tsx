import { useState } from 'react'
import {
  AppTable,
  AppTableColumnHeader,
  AppDataViewOptions,
  useLabels,
  type AppTableColumnDef,
} from '@studio/ui'

type Item = { id: string; name: string; count: number; children?: Item[] }
const items: Item[] = [
  {
    id: 'a',
    name: 'Atlas',
    count: 12,
    children: [{ id: 'a1', name: 'Atlas Mini', count: 3 }],
  },
  { id: 'b', name: 'Birch', count: 7 },
  { id: 'c', name: 'Cedar', count: 18 },
]
export default function TableExample({ tree = false }: { tree?: boolean }) {
  const t = useLabels()
  const [rows, setRows] = useState(items)
  const [visible, show] = useState<Record<string, boolean>>({})
  const [order, move] = useState<string[]>([])
  const columns: AppTableColumnDef<Item>[] = [
    { accessorKey: 'name', header: t('Name'), enableHiding: false },
    {
      accessorKey: 'count',
      enableSorting: true,
      meta: { label: t('Count') },
      header: ({ column }) => <AppTableColumnHeader allowSortReset column={column} title={t('Count')} />,
    },
  ]
  return (
    <div className="w-full min-w-0 space-y-2">
      <AppDataViewOptions
        columns={columns}
        columnVisibility={visible}
        onColumnVisibilityChange={show}
        columnOrder={order}
        onColumnOrderChange={move}
      />
      <AppTable
        columns={columns}
        data={rows}
        getRowId={(item) => item.id}
        columnVisibility={visible}
        columnOrder={order}
        enableRowSelection
        enableRowReorder={!tree}
        onDataReorder={setRows}
        tree={tree ? { getSubRows: (item) => item.children, defaultExpanded: true } : undefined}
        expandable={
          tree
            ? undefined
            : {
                expandOnRowClick: true,
                renderExpandedContent: (item) => (
                  <p>
                    {item.name} · {item.id}
                  </p>
                ),
              }
        }
      />
    </div>
  )
}
