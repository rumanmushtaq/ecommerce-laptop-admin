'use client'

import { can, formatPKR, ORDER_STATUSES, PAYMENT_STATUSES, type OrderListItem, type OrderStatus } from '@/shared'
import { createColumnHelper } from '@tanstack/react-table'
import { clsx } from 'clsx'
import { RefreshCw, ShoppingBag, Undo2, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useRef } from 'react'
import { VirtualTable } from '@/components/table/VirtualTable'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { PageHeader } from '@/components/ui/PageHeader'
import { useMe } from '@/features/auth/useMe'
import { flattenPages, pagesTotal } from '@/features/inventory/cache'
import { FilterSelect, ListError, SearchInput } from '@/features/inventory/ui'
import { useEndReached } from '@/features/inventory/useEndReached'
import { isApiError } from '@/lib/api'
import { formatDate, formatDateTime } from '@/lib/format'
import { OrderStatusBadge, PAYMENT_LABELS, PaymentBadge, STATUS_LABELS, displayPhone } from './ui'
import { DEFAULT_SORT, SORT_OPTIONS, useOrderListParams } from './useOrderListParams'
import { useOrderList } from './useOrders'

const col = createColumnHelper<OrderListItem>()
const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })

const columns = [
  col.accessor('number', {
    header: 'Order',
    enableSorting: false,
    meta: { width: '118px' },
    cell: (info) => <span className="font-mono text-[13px] font-medium text-bone">{info.getValue()}</span>,
  }),
  col.accessor('createdAt', {
    header: 'Date',
    enableSorting: false,
    meta: { width: '120px' },
    cell: (info) => {
      const v = info.getValue()
      return (
        <time dateTime={v} title={formatDateTime(v)} className="block leading-tight">
          <span className="block text-[13px] text-ice">{formatDate(v)}</span>
          <span className="block text-[12px] text-mist tabular-nums">{timeFmt.format(new Date(v))}</span>
        </time>
      )
    },
  }),
  col.accessor((o) => o.customer.name, {
    id: 'customer',
    header: 'Customer',
    enableSorting: false,
    meta: { width: 'minmax(190px, 1.4fr)' },
    cell: (info) => {
      const o = info.row.original
      return (
        <span className="block min-w-0 leading-tight">
          <span className="block truncate text-sm text-bone">{o.customer.name}</span>
          <span className="block truncate text-[12px] text-mist tabular-nums">{displayPhone(o.customer.phone)}</span>
        </span>
      )
    },
  }),
  col.accessor('city', {
    header: 'City',
    enableSorting: false,
    meta: { width: 'minmax(110px, 0.8fr)' },
    cell: (info) => <span className="text-[13px] text-ice">{info.getValue()}</span>,
  }),
  col.accessor('itemCount', {
    header: 'Items',
    enableSorting: false,
    meta: { width: '70px', align: 'right' },
    cell: (info) => <span className="text-[13px] text-ice tabular-nums">{info.getValue()}</span>,
  }),
  col.accessor('total', {
    header: 'Total',
    enableSorting: false,
    meta: { width: '124px', align: 'right' },
    cell: (info) => <span className="font-medium text-bone tabular-nums">{formatPKR(info.getValue())}</span>,
  }),
  col.accessor('paymentStatus', {
    header: 'Payment',
    enableSorting: false,
    meta: { width: '126px' },
    cell: (info) => <PaymentBadge status={info.getValue()} />,
  }),
  col.accessor('status', {
    header: 'Status',
    enableSorting: false,
    meta: { width: '166px' },
    cell: (info) => <OrderStatusBadge status={info.getValue()} />,
  }),
  col.accessor('hasOpenReturn', {
    header: 'Return',
    enableSorting: false,
    meta: { width: '92px' },
    cell: (info) =>
      info.getValue() ? (
        <span
          data-testid="return-flag"
          className="inline-flex h-6 items-center gap-1 rounded-full border border-peach/30 bg-peach/10 px-2 text-[11.5px] font-medium text-peach"
        >
          <Undo2 aria-hidden className="size-3" />
          Return
        </span>
      ) : (
        <span className="sr-only">No return</span>
      ),
  }),
]

const TABS: (OrderStatus | '')[] = ['', ...ORDER_STATUSES]
const PAYMENT_OPTIONS = PAYMENT_STATUSES.map((s) => ({ value: s, label: PAYMENT_LABELS[s] }))

function StatusTabs({
  value,
  counts,
  onChange,
}: {
  value: OrderStatus | undefined
  counts: Partial<Record<OrderStatus, number>> | undefined
  onChange(status: OrderStatus | ''): void
}) {
  const all = counts ? ORDER_STATUSES.reduce((s, k) => s + (counts[k] ?? 0), 0) : undefined
  return (
    <div className="nx-scroll -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div role="tablist" aria-label="Order status" className="flex w-max gap-1 border-b border-white/[0.08]">
        {TABS.map((s) => {
          const selected = (value ?? '') === s
          const count = s ? counts?.[s] : all
          return (
            <button
              key={s || 'ALL'}
              type="button"
              role="tab"
              aria-selected={selected}
              data-tab={s || 'ALL'}
              onClick={() => onChange(s)}
              className={clsx(
                '-mb-px inline-flex h-10 items-center gap-2 border-b-2 px-3 text-[13.5px] font-medium whitespace-nowrap transition-colors',
                selected ? 'border-ember text-bone' : 'border-transparent text-mist hover:text-bone',
              )}
            >
              {s ? STATUS_LABELS[s] : 'All'}
              {count !== undefined ? (
                <span
                  data-testid="tab-count"
                  className={clsx(
                    'min-w-6 rounded-full px-1.5 py-px text-center text-[11.5px] tabular-nums',
                    selected ? 'bg-ember/15 text-ember' : 'bg-white/[0.06] text-mist',
                  )}
                >
                  {count}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>
    </div>
  )
}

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

export function OrdersPage() {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'orders.view') : false
  const router = useRouter()
  const { filters, update, filtered, clear } = useOrderListParams()
  const list = useOrderList(filters, allowed)
  const rows = useMemo(() => flattenPages(list.data), [list.data])
  const total = pagesTotal(list.data)
  const counts = list.data?.pages[0]?.counts
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEndReached(wrapperRef, () => void list.fetchNextPage(), Boolean(list.hasNextPage) && !list.isFetchingNextPage && !list.isError, rows.length)

  if (!me) return null
  if (!allowed || (isApiError(list.error) && list.error.status === 403)) return <ForbiddenView />

  const tabLabel = filters.status ? STATUS_LABELS[filters.status].toLowerCase() : ''

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <PageHeader
        eyebrow="Sales"
        title="Orders"
        description={
          total !== undefined
            ? `${total} ${tabLabel ? `${tabLabel} ` : ''}${total === 1 ? 'order' : 'orders'}${filtered ? (total === 1 ? ' matches your filters' : ' match your filters') : ''}`
            : 'Orders from the store, newest first. The list refreshes every minute.'
        }
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw aria-hidden className={clsx('size-3.5', list.isFetching && !list.isFetchingNextPage && 'animate-spin')} />}
            onClick={() => void list.refetch()}
            aria-label="Refresh orders"
          >
            Refresh
          </Button>
        }
      />

      <StatusTabs value={filters.status} counts={counts} onChange={(status) => update({ status })} />

      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
        <SearchInput
          id="order-search"
          label="Search orders"
          value={filters.q ?? ''}
          onChange={(q) => update({ q })}
          placeholder="Number, name, phone, email or SKU"
          className="lg:max-w-xs"
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:flex lg:flex-wrap">
          <FilterSelect
            id="order-payment"
            label="Payment"
            value={filters.paymentStatus ?? ''}
            onChange={(payment) => update({ payment })}
            options={PAYMENT_OPTIONS}
            allLabel="Any payment"
            className="lg:w-36"
          />
          <FilterSelect
            id="order-sort"
            label="Sort"
            value={filters.sort === DEFAULT_SORT ? '' : (filters.sort ?? '')}
            onChange={(sort) => update({ sort })}
            options={SORT_OPTIONS.slice(1)}
            allLabel="Newest first"
            className="lg:w-44"
          />
          <DateInput id="order-from" label="From" value={filters.from ?? ''} max={filters.to} onChange={(from) => update({ from })} />
          <DateInput id="order-to" label="To" value={filters.to ?? ''} min={filters.from} onChange={(to) => update({ to })} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={Boolean(filters.hasReturn)}
            onClick={() => update({ hasReturn: !filters.hasReturn })}
            className={clsx(
              'inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors',
              filters.hasReturn
                ? 'border-peach/40 bg-peach/10 text-peach'
                : 'border-white/10 bg-graphite text-ice hover:border-white/20 hover:text-bone',
            )}
          >
            <Undo2 aria-hidden className="size-4" />
            Has return
          </button>
          {filtered ? (
            <Button variant="ghost" size="sm" icon={<X aria-hidden className="size-3.5" />} onClick={clear}>
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>
      {list.isError && !rows.length ? <ListError message={list.error.message} onRetry={() => void list.refetch()} /> : null}

      <div ref={wrapperRef}>
        <VirtualTable
          caption="Orders"
          columns={columns}
          data={rows}
          loading={list.isPending}
          fetching={list.isFetching}
          getRowId={(o) => o.id}
          onRowClick={(o) => router.push(`/orders/${encodeURIComponent(o.id)}`)}
          rowLabel={(o) => `Open ${o.number}`}
          rowHeight={60}
          minWidth={1140}
          height="calc(100dvh - 330px)"
          emptyState={
            <>
              <ShoppingBag aria-hidden className="size-7 text-mist" />
              <p className="mt-3 text-sm font-medium">
                {filtered ? 'No orders match' : filters.status ? `No ${tabLabel} orders` : 'No orders yet'}
              </p>
              <p className="mt-1 text-[13px] text-mist">
                {filtered ? 'Try another search, date range or payment filter.' : 'New orders from the store show up here.'}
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
    </div>
  )
}
