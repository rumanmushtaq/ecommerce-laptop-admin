'use client'

import { can, formatPKR, RETURN_STATUSES, type ReturnDto, type ReturnStatus } from '@/shared'
import { createColumnHelper } from '@tanstack/react-table'
import { clsx } from 'clsx'
import { Undo2 } from 'lucide-react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useMemo, useRef } from 'react'
import { VirtualTable } from '@/components/table/VirtualTable'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { PageHeader } from '@/components/ui/PageHeader'
import { useMe } from '@/features/auth/useMe'
import { formatPhone } from '@/features/customers/contact'
import { flattenPages, pagesTotal } from '@/features/inventory/cache'
import { ListError, SearchInput } from '@/features/inventory/ui'
import { useEndReached } from '@/features/inventory/useEndReached'
import { isApiError } from '@/lib/api'
import { formatDate, formatDateTime } from '@/lib/format'
import { RETURN_STATUS_LABELS, ReturnStatusBadge } from './badges'
import { useReturnList, type ReturnFilters } from './useReturns'

const col = createColumnHelper<ReturnDto>()

/** Tab order: the work queue first, then the later steps, then everything. */
const TABS: { value: ReturnStatus | 'all'; label: string }[] = [
  { value: 'REQUESTED', label: RETURN_STATUS_LABELS.REQUESTED },
  { value: 'APPROVED', label: RETURN_STATUS_LABELS.APPROVED },
  { value: 'RECEIVED', label: RETURN_STATUS_LABELS.RECEIVED },
  { value: 'REFUNDED', label: RETURN_STATUS_LABELS.REFUNDED },
  { value: 'REJECTED', label: RETURN_STATUS_LABELS.REJECTED },
  { value: 'all', label: 'All' },
]
const DEFAULT_TAB: ReturnStatus = 'REQUESTED'

const units = (r: ReturnDto) => r.items.reduce((s, i) => s + i.quantity, 0)

const columns = [
  col.accessor('createdAt', {
    header: 'Date',
    enableSorting: false,
    meta: { width: '116px' },
    cell: (info) => (
      <time dateTime={info.getValue()} title={formatDateTime(info.getValue())} className="text-[13px] text-ice">
        {formatDate(info.getValue())}
      </time>
    ),
  }),
  col.accessor((r) => r.order.number, {
    id: 'order',
    header: 'Order',
    enableSorting: false,
    meta: { width: '110px' },
    cell: (info) => <span className="font-mono text-[13px] font-medium text-bone">{info.getValue()}</span>,
  }),
  col.accessor((r) => r.customer.name, {
    id: 'customer',
    header: 'Customer',
    enableSorting: false,
    meta: { width: 'minmax(150px, 1fr)' },
    cell: (info) => (
      <span className="block min-w-0">
        <span className="block truncate text-ice">{info.getValue()}</span>
        <span className="block truncate font-mono text-[11.5px] text-mist">{formatPhone(info.row.original.customer.phone)}</span>
      </span>
    ),
  }),
  col.accessor((r) => units(r), {
    id: 'items',
    header: 'Items',
    enableSorting: false,
    meta: { width: 'minmax(170px, 1.1fr)' },
    cell: (info) => {
      const r = info.row.original
      const first = r.items[0]
      return (
        <span className="block min-w-0">
          <span className="block truncate text-[13px] text-ice">
            {first ? first.productName : '—'}
            {r.items.length > 1 ? <span className="text-mist"> +{r.items.length - 1} more</span> : null}
          </span>
          <span className="block text-[11.5px] text-mist tabular-nums">
            {info.getValue()} {info.getValue() === 1 ? 'unit' : 'units'}
          </span>
        </span>
      )
    },
  }),
  col.accessor('reason', {
    header: 'Reason',
    enableSorting: false,
    meta: { width: 'minmax(180px, 1.4fr)' },
    cell: (info) => (
      <span title={info.getValue()} className="block truncate text-[13px] text-mist">
        {info.getValue()}
      </span>
    ),
  }),
  col.accessor((r) => (r.status === 'REFUNDED' ? r.refundAmount : r.suggestedRefund), {
    id: 'refund',
    header: 'Refund',
    enableSorting: false,
    meta: { width: '128px', align: 'right' },
    cell: (info) => {
      const refunded = info.row.original.status === 'REFUNDED'
      return (
        <span className="block">
          <span className="block font-medium text-bone tabular-nums">{formatPKR(info.getValue())}</span>
          <span className="block text-[11px] text-mist">{refunded ? 'refunded' : 'suggested'}</span>
        </span>
      )
    },
  }),
  col.accessor('status', {
    header: 'Status',
    enableSorting: false,
    meta: { width: '140px' },
    cell: (info) => <ReturnStatusBadge status={info.getValue()} />,
  }),
]

export function ReturnsPage() {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'orders.view') : false
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const rawStatus = params.get('status') ?? ''
  const tab: ReturnStatus | 'all' =
    rawStatus === 'all' ? 'all' : (RETURN_STATUSES as readonly string[]).includes(rawStatus) ? (rawStatus as ReturnStatus) : DEFAULT_TAB
  const filters: ReturnFilters = { q: params.get('q')?.trim() ?? '', status: tab === 'all' ? '' : tab }
  const list = useReturnList(filters, allowed)
  const rows = useMemo(() => flattenPages(list.data), [list.data])
  const total = pagesTotal(list.data)
  const counts = list.data?.pages[0]?.counts
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEndReached(wrapperRef, () => void list.fetchNextPage(), Boolean(list.hasNextPage) && !list.isFetchingNextPage && !list.isError, rows.length)

  const set = useCallback(
    (patch: Partial<Record<'q' | 'status', string>>) => {
      const next = new URLSearchParams(params.toString())
      for (const [k, v] of Object.entries(patch)) {
        if (v && !(k === 'status' && v === DEFAULT_TAB)) next.set(k, v)
        else next.delete(k)
      }
      const text = next.toString()
      router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false })
    },
    [params, router, pathname],
  )

  if (!me) return null
  if (!allowed || (isApiError(list.error) && list.error.status === 403)) return <ForbiddenView />

  const countOf = (value: ReturnStatus | 'all') =>
    counts ? (value === 'all' ? RETURN_STATUSES.reduce((s, st) => s + (counts[st] ?? 0), 0) : (counts[value] ?? 0)) : undefined
  const canAct = can(me.role, 'orders.edit')

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        eyebrow="Sales"
        title="Returns"
        description={
          canAct
            ? 'Approve, receive and refund what customers send back.'
            : 'Returns customers asked for. Your role can view them; staff and managers handle them.'
        }
      />

      <div
        role="tablist"
        aria-label="Return status"
        className="nx-scroll -mx-4 flex gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
      >
        {TABS.map((t) => {
          const selected = t.value === tab
          const count = countOf(t.value)
          return (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="returns-panel"
              data-count={count}
              onClick={() => set({ status: t.value })}
              className={clsx(
                'inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm transition-colors',
                selected
                  ? 'border-ember/50 bg-ember/10 text-bone'
                  : 'border-white/[0.08] bg-graphite text-mist hover:border-white/20 hover:text-bone',
              )}
            >
              {t.label}
              <span
                className={clsx(
                  'min-w-6 rounded-full px-1.5 py-px text-center text-[11.5px] font-semibold tabular-nums',
                  selected ? 'bg-ember text-ink' : t.value === 'REQUESTED' && count ? 'bg-volt/20 text-volt' : 'bg-white/[0.06] text-ice',
                )}
              >
                {count ?? '·'}
              </span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <SearchInput
          id="returns-search"
          label="Search returns"
          value={filters.q}
          onChange={(q) => set({ q })}
          placeholder="Search order number, customer or phone"
          className="md:max-w-sm"
        />
        <p className="text-[13px] text-mist md:ml-auto" aria-live="polite">
          {total !== undefined ? `${total} ${total === 1 ? 'return' : 'returns'}${filters.q ? ` match “${filters.q}”` : ''}` : null}
        </p>
        {list.isError && !rows.length ? <ListError message={list.error.message} onRetry={() => void list.refetch()} /> : null}
      </div>

      <div ref={wrapperRef} id="returns-panel" role="tabpanel" aria-label={`${TABS.find((t) => t.value === tab)?.label} returns`}>
        <VirtualTable
          caption="Returns"
          columns={columns}
          data={rows}
          loading={list.isPending}
          fetching={list.isFetching}
          getRowId={(r) => r.id}
          onRowClick={(r) => router.push(`/returns/${encodeURIComponent(r.id)}`)}
          rowLabel={(r) => `Open return for ${r.order.number}`}
          rowHeight={60}
          minWidth={1000}
          height="calc(100dvh - 330px)"
          emptyState={
            <>
              <Undo2 aria-hidden className="size-7 text-mist" />
              <p className="mt-3 text-sm font-medium">
                {filters.q ? 'No returns match' : tab === 'all' ? 'No returns yet' : `No ${RETURN_STATUS_LABELS[tab].toLowerCase()} returns`}
              </p>
              <p className="mt-1 text-[13px] text-mist">
                {filters.q ? 'Try an order number like NX-10042 or a phone number.' : 'Customers ask for returns from their tracking page.'}
              </p>
            </>
          }
        />
      </div>
    </div>
  )
}
