'use client'

import { can, formatPKR, PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type ExpenseDto } from '@/shared'
import { createColumnHelper } from '@tanstack/react-table'
import { Download, Paperclip, Pencil, Plus, Receipt, Repeat, Trash2, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { VirtualTable } from '@/components/table/VirtualTable'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { PageHeader } from '@/components/ui/PageHeader'
import { useMe } from '@/features/auth/useMe'
import { ConfirmDelete } from '@/features/catalog/ui'
import { flattenPages } from '@/features/inventory/cache'
import { FilterSelect, ListError, SearchInput } from '@/features/inventory/ui'
import { useEndReached } from '@/features/inventory/useEndReached'
import { isApiError } from '@/lib/api'
import { formatDay } from '@/lib/karachi'
import { ExpenseDrawer, type ExpenseDrawerState } from './ExpenseDrawer'
import { CategoryChip, ExpenseTabs } from './ui'
import { DEFAULT_SORT, SORT_OPTIONS, useExpenseListParams } from './useExpenseListParams'
import { useDeleteExpense, useExpenseCategories, useExpenseList, useExportExpenses } from './useExpenses'

const col = createColumnHelper<ExpenseDto>()
const PAYMENT_OPTIONS = PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))

function DateInput({ id, label, value, min, max, onChange }: { id: string; label: string; value: string; min?: string; max?: string; onChange(v: string): void }) {
  return (
    <div className="relative min-w-0">
      <label htmlFor={id} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[12px] text-mist">
        {label}
      </label>
      <input
        id={id}
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full min-w-0 rounded-lg border border-white/10 bg-graphite pr-2 pl-12 text-sm text-bone [color-scheme:dark] outline-none transition-[border-color,box-shadow] hover:border-white/20 focus-visible:border-ember/70 focus-visible:shadow-[0_0_0_3px_rgba(255,122,26,0.18)] focus-visible:outline-none"
      />
    </div>
  )
}

export function ExpensesPage() {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'expenses.view') : false
  const canEdit = me ? can(me.role, 'expenses.edit') : false
  const { filters, update, filtered, clear } = useExpenseListParams()
  const list = useExpenseList(filters, allowed)
  const categories = useExpenseCategories(allowed)
  const exporter = useExportExpenses()
  const rows = useMemo(() => flattenPages(list.data), [list.data])
  const first = list.data?.pages[0]
  const [drawer, setDrawer] = useState<ExpenseDrawerState>({ mode: 'closed' })
  const [deleting, setDeleting] = useState<ExpenseDto | null>(null)
  const remove = useDeleteExpense()
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEndReached(wrapperRef, () => void list.fetchNextPage(), Boolean(list.hasNextPage) && !list.isFetchingNextPage && !list.isError, rows.length)

  const columns = useMemo(
    () => [
      col.accessor('date', {
        header: 'Date',
        enableSorting: false,
        meta: { width: '118px' },
        cell: (info) => (
          <time dateTime={info.getValue().slice(0, 10)} className="text-[13px] text-ice tabular-nums">
            {formatDay(info.getValue())}
          </time>
        ),
      }),
      col.accessor('title', {
        header: 'Expense',
        enableSorting: false,
        meta: { width: 'minmax(220px, 1.6fr)' },
        cell: (info) => {
          const e = info.row.original
          return (
            <span className="block min-w-0 leading-tight">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate font-medium text-bone">{e.title}</span>
                {e.recurringId ? <Repeat aria-label="Recurring" className="size-3.5 shrink-0 text-mist" /> : null}
              </span>
              <span className="block truncate text-[12px] text-mist">{e.vendor ?? e.note ?? '—'}</span>
            </span>
          )
        },
      }),
      col.accessor((e) => e.category.name, {
        id: 'category',
        header: 'Category',
        enableSorting: false,
        meta: { width: 'minmax(140px, 1fr)' },
        cell: (info) => <CategoryChip name={info.row.original.category.name} color={info.row.original.category.color} />,
      }),
      col.accessor('paymentMethod', {
        header: 'Paid by',
        enableSorting: false,
        meta: { width: '128px' },
        cell: (info) => <span className="text-[13px] text-ice">{PAYMENT_METHOD_LABELS[info.getValue()]}</span>,
      }),
      col.accessor('receipt', {
        header: 'Receipt',
        enableSorting: false,
        meta: { width: '84px' },
        cell: (info) => {
          const r = info.getValue()
          return r ? (
            <a
              href={r.url}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              onKeyUp={(e) => e.stopPropagation()}
              aria-label={`Open receipt for ${info.row.original.title}`}
              className="inline-flex size-8 items-center justify-center rounded-lg text-ice hover:bg-white/[0.06] hover:text-ember"
            >
              <Paperclip aria-hidden className="size-4" />
            </a>
          ) : (
            <span className="text-mist">—</span>
          )
        },
      }),
      col.accessor('amount', {
        header: 'Amount',
        enableSorting: false,
        meta: { width: '136px', align: 'right' },
        cell: (info) => <span className="font-medium text-bone tabular-nums">{formatPKR(info.getValue())}</span>,
      }),
      ...(canEdit
        ? [
            col.display({
              id: 'actions',
              header: 'Actions',
              meta: { width: '92px', align: 'right', label: 'Actions' },
              cell: (info) => {
                const e = info.row.original
                return (
                  <span className="flex justify-end gap-1">
                    <button
                      type="button"
                      aria-label={`Edit ${e.title}`}
                      onClick={(ev) => {
                        ev.stopPropagation()
                        setDrawer({ mode: 'edit', expense: e })
                      }}
                      onKeyDown={(ev) => ev.stopPropagation()}
                      onKeyUp={(ev) => ev.stopPropagation()}
                      className="grid size-8 place-items-center rounded-lg text-mist transition-colors hover:bg-white/[0.06] hover:text-bone"
                    >
                      <Pencil aria-hidden className="size-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${e.title}`}
                      onClick={(ev) => {
                        ev.stopPropagation()
                        setDeleting(e)
                      }}
                      onKeyDown={(ev) => ev.stopPropagation()}
                      onKeyUp={(ev) => ev.stopPropagation()}
                      className="grid size-8 place-items-center rounded-lg text-mist transition-colors hover:bg-plasma/10 hover:text-plasma"
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </button>
                  </span>
                )
              },
            }),
          ]
        : []),
    ],
    [canEdit],
  )

  if (!me) return null
  if (!allowed || (isApiError(list.error) && list.error.status === 403)) return <ForbiddenView />

  const total = first?.total
  const categoryOptions = (categories.data?.items ?? []).map((c) => ({ value: c.id, label: c.name }))

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <PageHeader
        eyebrow="Money"
        title="Expenses"
        description="Everything the business spends, with receipts. Feeds the profit & loss report."
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Download aria-hidden className="size-4" />}
              loading={exporter.isPending}
              onClick={() => exporter.mutate(filters)}
            >
              Export CSV
            </Button>
            {canEdit ? (
              <Button icon={<Plus aria-hidden className="size-4" />} onClick={() => setDrawer({ mode: 'create' })}>
                Add expense
              </Button>
            ) : null}
          </>
        }
      />

      <ExpenseTabs />

      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
        <SearchInput
          id="expense-search"
          label="Search expenses"
          value={filters.q ?? ''}
          onChange={(q) => update({ q })}
          placeholder="Title, vendor or note"
          className="lg:max-w-xs"
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:flex lg:flex-wrap">
          <FilterSelect
            id="expense-category"
            label="Category"
            value={filters.categoryId ?? ''}
            onChange={(category) => update({ category })}
            options={categoryOptions}
            allLabel="All categories"
            className="lg:w-44"
          />
          <FilterSelect
            id="expense-payment"
            label="Paid by"
            value={filters.paymentMethod ?? ''}
            onChange={(payment) => update({ payment })}
            options={PAYMENT_OPTIONS}
            allLabel="Any payment"
            className="lg:w-40"
          />
          <FilterSelect
            id="expense-sort"
            label="Sort"
            value={filters.sort === DEFAULT_SORT ? '' : (filters.sort ?? '')}
            onChange={(sort) => update({ sort })}
            options={SORT_OPTIONS.slice(1)}
            allLabel="Newest first"
            className="lg:w-48"
          />
          <DateInput id="expense-from" label="From" value={filters.from ?? ''} max={filters.to} onChange={(from) => update({ from })} />
          <DateInput id="expense-to" label="To" value={filters.to ?? ''} min={filters.from} onChange={(to) => update({ to })} />
        </div>
        {filtered ? (
          <Button variant="ghost" size="sm" icon={<X aria-hidden className="size-3.5" />} onClick={clear}>
            Clear filters
          </Button>
        ) : null}
      </div>

      <div
        role="status"
        aria-label="Matching expenses"
        className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl border border-white/[0.08] bg-graphite px-5 py-3.5"
      >
        <span className="text-sm text-mist">
          {total === undefined ? (
            'Loading…'
          ) : (
            <>
              <span data-testid="expense-count" className="font-medium text-bone tabular-nums">
                {total}
              </span>{' '}
              {total === 1 ? 'expense' : 'expenses'}
              {filtered ? (total === 1 ? ' matches your filters' : ' match your filters') : ''}
            </>
          )}
        </span>
        <span className="text-sm text-mist">
          Total{' '}
          <span data-testid="expense-total" className="ml-1 text-xl font-semibold tracking-tight text-bone tabular-nums">
            {first ? formatPKR(first.totalAmount) : '—'}
          </span>
        </span>
      </div>

      {exporter.error ? <Alert>{exporter.error.message}</Alert> : null}
      {list.isError && !rows.length ? <ListError message={list.error.message} onRetry={() => void list.refetch()} /> : null}

      <div ref={wrapperRef}>
        <VirtualTable
          caption="Expenses"
          columns={columns}
          data={rows}
          loading={list.isPending}
          fetching={list.isFetching}
          getRowId={(e) => e.id}
          onRowClick={canEdit ? (e) => setDrawer({ mode: 'edit', expense: e }) : undefined}
          rowLabel={(e) => `Edit ${e.title}`}
          rowHeight={60}
          minWidth={980}
          height="calc(100dvh - 400px)"
          emptyState={
            <>
              <Receipt aria-hidden className="size-7 text-mist" />
              <p className="mt-3 text-sm font-medium">{filtered ? 'No expenses match' : 'No expenses yet'}</p>
              <p className="mt-1 text-[13px] text-mist">
                {filtered ? 'Try another search, category or date range.' : 'Add rent, salaries and bills to see your real profit.'}
              </p>
            </>
          }
        />
        {list.isError && rows.length ? (
          <div className="mt-3">
            <ListError message={list.error.message} onRetry={() => void list.refetch()} />
          </div>
        ) : null}
      </div>

      <ExpenseDrawer
        state={drawer}
        defaultCategoryId={filters.categoryId}
        onClose={() => setDrawer({ mode: 'closed' })}
        onDelete={(e) => setDeleting(e)}
      />
      <ConfirmDelete
        open={Boolean(deleting)}
        title="Delete expense?"
        body={
          deleting ? (
            <>
              <span className="font-medium text-bone">{deleting.title}</span> ({formatPKR(deleting.amount)}, {formatDay(deleting.date)}) is
              removed for good and leaves the profit report.
            </>
          ) : null
        }
        confirmLabel="Delete expense"
        inUseMessage="This expense can't be deleted."
        onConfirm={() =>
          remove.mutateAsync(deleting!).then(() => {
            if (drawer.mode === 'edit' && drawer.expense.id === deleting?.id) setDrawer({ mode: 'closed' })
          })
        }
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}
