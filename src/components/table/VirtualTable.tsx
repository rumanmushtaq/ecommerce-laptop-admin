'use client'

import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type RowData,
  type SortingState,
} from '@tanstack/react-table'
import { useVirtualizer } from '@tanstack/react-virtual'
import { clsx } from 'clsx'
import { ArrowDown, ArrowUp, ArrowUpDown, Inbox, SearchX } from 'lucide-react'
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- generics must match the library's declaration
  interface ColumnMeta<TData extends RowData, TValue> {
    /** CSS grid track for the column, e.g. '200px' or 'minmax(180px, 1.4fr)'. Default 'minmax(120px, 1fr)'. */
    width?: string
    align?: 'left' | 'right'
    /** Accessible name for a header that shows no text. */
    label?: string
  }
}

export interface VirtualTableProps<T> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- column value types differ per column
  columns: ColumnDef<T, any>[]
  data: T[]
  rowHeight?: number
  /** Scroll area height. 'auto' grows the table to fit every row (for paged lists): only the page scrolls. */
  height?: string
  /** First load with no data yet: shows skeleton rows. */
  loading?: boolean
  /** Background refetch: rows stay visible, a thin bar shows activity. */
  fetching?: boolean
  globalFilter?: string
  onRowClick?(row: T): void
  getRowId?(row: T, index: number): string
  /** Accessible name for a clickable row, e.g. "Edit Sara Khan". */
  rowLabel?(row: T): string
  initialSorting?: SortingState
  /** Below this width the table scrolls sideways instead of squeezing columns. */
  minWidth?: number
  emptyState?: ReactNode
  caption?: string
}

const SKELETON_ROWS = 8

/**
 * TanStack Table (sorting + global filter) rendered through @tanstack/react-virtual.
 * Fixed row height, sticky header, keeps the previous rows on screen while data is refetched.
 */
export function VirtualTable<T>({
  columns,
  data,
  rowHeight = 56,
  height = 'calc(100vh - 220px)',
  loading = false,
  fetching = false,
  globalFilter = '',
  onRowClick,
  getRowId,
  rowLabel,
  initialSorting = [],
  minWidth = 720,
  emptyState,
  caption,
}: VirtualTableProps<T>) {
  const [sorting, setSorting] = useState<SortingState>(initialSorting)

  // Never flash an empty table: while (re)loading with no rows, keep showing the last rows we had
  const lastRows = useRef<T[]>(data)
  if (data.length) lastRows.current = data
  const shown = !data.length && (loading || fetching) ? lastRows.current : data

  const table = useReactTable({
    data: shown,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    globalFilterFn: 'includesString',
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  })

  const rows = table.getRowModel().rows
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 8,
  })

  const autoHeight = height === 'auto'
  const items = autoHeight ? rows.map((_, index) => ({ index, start: index * rowHeight })) : virtualizer.getVirtualItems()

  const leafColumns = table.getVisibleLeafColumns()
  const template = leafColumns.map((c) => c.columnDef.meta?.width ?? 'minmax(120px, 1fr)').join(' ')
  const showSkeleton = loading && !shown.length
  const showEmpty = !showSkeleton && rows.length === 0
  const filtered = showEmpty && shown.length > 0

  // Activate on key *up*: opening a dialog on keydown would let the same Enter press land in (and submit) its form
  const onRowKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') e.preventDefault()
  }
  const onRowKeyUp = (e: KeyboardEvent<HTMLDivElement>, row: T) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onRowClick?.(row)
    }
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-graphite">
      {/* refetch indicator */}
      <div aria-hidden className="absolute inset-x-0 top-0 z-20 h-[2px] overflow-hidden">
        {fetching && !showSkeleton ? (
          <span className="absolute inset-y-0 left-0 w-1/3 animate-progress bg-ember/80" />
        ) : null}
      </div>

      <div
        ref={scrollRef}
        className={clsx('nx-scroll', autoHeight ? 'overflow-x-auto overflow-y-hidden' : 'overflow-auto overscroll-contain')}
        style={autoHeight ? undefined : { height, minHeight: rowHeight * 5 }}
      >
        <div
          role="table"
          aria-label={caption}
          aria-rowcount={rows.length + 1}
          aria-busy={loading || fetching || undefined}
          style={{ minWidth }}
        >
          <div role="rowgroup" className="sticky top-0 z-10 border-b border-white/[0.08] bg-coal/95 backdrop-blur">
            {table.getHeaderGroups().map((group) => (
              <div
                key={group.id}
                role="row"
                aria-rowindex={1}
                className="grid h-11 items-center px-2"
                style={{ gridTemplateColumns: template }}
              >
                {group.headers.map((header) => {
                  const meta = header.column.columnDef.meta
                  const sort = header.column.getIsSorted()
                  const canSort = header.column.getCanSort()
                  const content = header.isPlaceholder
                    ? null
                    : flexRender(header.column.columnDef.header, header.getContext())
                  return (
                    <div
                      key={header.id}
                      role="columnheader"
                      aria-sort={sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : canSort ? 'none' : undefined}
                      aria-label={meta?.label}
                      className={clsx('min-w-0 px-3', meta?.align === 'right' && 'text-right')}
                    >
                      {canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={clsx(
                            'inline-flex max-w-full items-center gap-1.5 rounded text-[12px] font-medium tracking-wide uppercase transition-colors',
                            sort ? 'text-bone' : 'text-mist hover:text-bone',
                            meta?.align === 'right' && 'flex-row-reverse',
                          )}
                        >
                          <span className="truncate">{content}</span>
                          {sort === 'asc' ? (
                            <ArrowUp aria-hidden className="size-3.5 text-ember" />
                          ) : sort === 'desc' ? (
                            <ArrowDown aria-hidden className="size-3.5 text-ember" />
                          ) : (
                            <ArrowUpDown aria-hidden className="size-3.5 opacity-40" />
                          )}
                        </button>
                      ) : (
                        <span className="block truncate text-[12px] font-medium tracking-wide text-mist uppercase">
                          {content}
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>

          <div role="rowgroup" className="relative" style={{ height: showSkeleton || showEmpty ? undefined : autoHeight ? rows.length * rowHeight : virtualizer.getTotalSize() }}>
            {showSkeleton
              ? Array.from({ length: SKELETON_ROWS }, (_, i) => (
                  <div
                    key={i}
                    role="row"
                    aria-hidden
                    className="grid items-center border-b border-white/[0.04] px-2"
                    style={{ gridTemplateColumns: template, height: rowHeight }}
                  >
                    {leafColumns.map((c, j) => (
                      <div key={c.id} className="px-3">
                        <span
                          className="block h-3 animate-shimmer rounded-full bg-white/[0.07]"
                          style={{ width: `${45 + ((i * 7 + j * 13) % 40)}%`, animationDelay: `${i * 80}ms` }}
                        />
                      </div>
                    ))}
                  </div>
                ))
              : null}

            {showEmpty ? (
              <div role="row">
                <div role="cell" className="flex flex-col items-center justify-center px-6 py-16 text-center">
                  {filtered ? (
                    <>
                      <SearchX aria-hidden className="size-7 text-mist" />
                      <p className="mt-3 text-sm font-medium">No matches</p>
                      <p className="mt-1 text-[13px] text-mist">Nothing matches “{globalFilter}”. Try another search.</p>
                    </>
                  ) : (
                    (emptyState ?? (
                      <>
                        <Inbox aria-hidden className="size-7 text-mist" />
                        <p className="mt-3 text-sm font-medium">Nothing here yet</p>
                      </>
                    ))
                  )}
                </div>
              </div>
            ) : null}

            {!showSkeleton && !showEmpty
              ? items.map((v) => {
                  const row = rows[v.index]!
                  const clickable = Boolean(onRowClick)
                  return (
                    <div
                      key={row.id}
                      role="row"
                      aria-rowindex={v.index + 2}
                      aria-label={clickable && rowLabel ? rowLabel(row.original) : undefined}
                      tabIndex={clickable ? 0 : undefined}
                      onClick={clickable ? () => onRowClick?.(row.original) : undefined}
                      onKeyDown={clickable ? onRowKeyDown : undefined}
                      onKeyUp={clickable ? (e) => onRowKeyUp(e, row.original) : undefined}
                      className={clsx(
                        'absolute inset-x-0 top-0 grid items-center border-b border-white/[0.05] px-2 text-sm transition-colors duration-100',
                        clickable && 'cursor-pointer hover:bg-white/[0.035] focus-visible:bg-ember/[0.06] focus-visible:outline-offset-[-2px]',
                      )}
                      style={{ gridTemplateColumns: template, height: rowHeight, transform: `translateY(${v.start}px)` }}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <div
                          key={cell.id}
                          role="cell"
                          className={clsx(
                            'min-w-0 truncate px-3',
                            cell.column.columnDef.meta?.align === 'right' && 'text-right',
                          )}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </div>
                      ))}
                    </div>
                  )
                })
              : null}
          </div>
        </div>
      </div>
    </div>
  )
}
