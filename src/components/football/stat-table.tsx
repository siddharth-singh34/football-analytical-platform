import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { createSortedRowModel, rowSortingFeature, sortFns, tableFeatures, useTable } from '@tanstack/react-table'
import type { ColumnDef } from '@tanstack/react-table'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EmptyState } from './presentation'

type StatRow = Record<string, string | number | null>
type StatColumn = readonly [key: string, label: string]

const features = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel(), sortFns })
const emptyRows: StatRow[] = []

export function StatTable({ columns, rows = emptyRows, empty, label, renderValue }: {
  columns: readonly StatColumn[]
  rows?: StatRow[]
  empty: string
  label: string
  renderValue?: (column: string, value: string | number | undefined, row: StatRow) => ReactNode
}) {
  const definitions: ColumnDef<typeof features, StatRow>[] = columns.map(([key, label]) => ({
    accessorKey: key,
    header: label,
    cell: ({ getValue, row }) => {
      const value = getValue<string | number>()
      return renderValue?.(key, value, row.original) ?? value ?? '\u2014'
    },
    sortDescFirst: false,
  }))

  const table = useTable({ features, data: rows, columns: definitions, enableMultiSort: false })

  return (
    <div className="max-w-full rounded-lg border">
      <Table aria-label={label} className="min-w-full">
        <TableHeader className="bg-muted/55">
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => {
                const direction = header.column.getIsSorted()
                const Icon = direction === 'asc' ? ArrowUp : direction === 'desc' ? ArrowDown : ArrowUpDown
                return (
                  <TableHead key={header.id} aria-sort={direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : undefined}>
                    <Button variant="ghost" onClick={header.column.getToggleSortingHandler()} className="gap-1.5 px-1.5 text-xs whitespace-nowrap">
                      <table.FlexRender header={header} />
                      <Icon aria-hidden="true" className="size-3 text-muted-foreground" />
                    </Button>
                  </TableHead>
                )
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>{row.getAllCells().map((cell) => (
              <TableCell key={cell.id}><table.FlexRender cell={cell} /></TableCell>
            ))}</TableRow>
          ))}
          {!rows.length && <TableRow><TableCell colSpan={columns.length} className="whitespace-normal"><EmptyState title={empty} /></TableCell></TableRow>}
        </TableBody>
      </Table>
    </div>
  )
}
