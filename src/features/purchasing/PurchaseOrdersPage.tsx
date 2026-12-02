'use client'

import { can, formatPKR, PURCHASE_ORDER_STATUSES, type PurchaseOrderDto } from '@/shared'
import { createColumnHelper } from '@tanstack/react-table'
import { ClipboardList, Plus } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useMemo, useRef } from 'react'
import { VirtualTable } from '@/components/table/VirtualTable'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { PageHeader } from '@/components/ui/PageHeader'
import { useMe } from '@/features/auth/useMe'
import { flattenPages, pagesTotal } from '@/features/inventory/cache'
import { FilterSelect, ListError, SearchInput } from '@/features/inventory/ui'
import { useEndReached } from '@/features/inventory/useEndReached'
import { isApiError } from '@/lib/api'
import { formatDate, formatDateTime } from '@/lib/format'
import { PO_STATUS_LABELS, PoStatusBadge } from './PoStatusBadge'
import { usePurchaseOrderList, type PoStatus } from './usePurchaseOrders'
import { useSupplierOptions } from './useSuppliers'

const col = createColumnHelper<PurchaseOrderDto>()
const STATUS_OPTIONS = PURCHASE_ORDER_STATUSES.map((s) => ({ value: s, label: PO_STATUS_LABELS[s] }))

function DateCell({ value }: { value: string | null }) {
  return value ? (
    <time dateTime={value} title={formatDateTime(value)} className="text-[13px] text-ice">
      {formatDate(value)}
    </time>
  ) : (
    <span className="text-[13px] text-mist">—</span>
  )
}

const columns = [
  col.accessor('number', {
    header: 'Number',
    enableSorting: false,
    meta: { width: '130px' },
    cell: (info) => <span className="font-mono text-[13px] font-medium text-bone">{info.getValue()}</span>,
  }),
  col.accessor((p) => p.supplier.name, {
    id: 'supplier',
    header: 'Supplier',
    enableSorting: false,
    meta: { width: 'minmax(180px, 1.4fr)' },
    cell: (info) => <span className="text-ice">{info.getValue()}</span>,
  }),
  col.accessor('status', {
    header: 'Status',
    enableSorting: false,
    meta: { width: '130px' },
    cell: (info) => <PoStatusBadge status={info.getValue()} />,
  }),
  col.accessor('unitCount', {
    header: 'Items',
    enableSorting: false,
    meta: { width: '150px' },
    cell: (info) => {
      const p = info.row.original
      return (
        <span className="text-[13px] text-ice tabular-nums">
          {p.itemCount} {p.itemCount === 1 ? 'item' : 'items'} <span className="text-mist">· {p.unitCount} units</span>
        </span>
      )
    },
  }),
  col.accessor('total', {
    header: 'Total',
    enableSorting: false,
    meta: { width: '140px', align: 'right' },
    cell: (info) => {
      const v = info.getValue()
      return <span className="font-medium text-bone tabular-nums">{v == null ? '—' : formatPKR(v)}</span>
    },
  }),
  col.accessor('orderedAt', {
    header: 'Ordered',
    enableSorting: false,
    meta: { width: '120px' },
    cell: (info) => <DateCell value={info.getValue()} />,
  }),
  col.accessor('receivedAt', {
    header: 'Received',
    enableSorting: false,
    meta: { width: '120px' },
    cell: (info) => <DateCell value={info.getValue()} />,
  }),
]

export function PurchaseOrdersPage() {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'purchasing.manage') : false
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const rawStatus = params.get('status') ?? ''
  const filters = {
    q: params.get('q')?.trim() ?? '',
    status: ((PURCHASE_ORDER_STATUSES as readonly string[]).includes(rawStatus) ? rawStatus : '') as PoStatus | '',
    supplierId: params.get('supplier') ?? '',
  }
  const list = usePurchaseOrderList(filters, allowed)
  const suppliers = useSupplierOptions(allowed)
  const rows = useMemo(() => flattenPages(list.data), [list.data])
  const total = pagesTotal(list.data)
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEndReached(wrapperRef, () => void list.fetchNextPage(), Boolean(list.hasNextPage) && !list.isFetchingNextPage && !list.isError, rows.length)

  const set = useCallback(
    (patch: Partial<Record<'q' | 'status' | 'supplier', string>>) => {
      const next = new URLSearchParams(params.toString())
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v)
        else next.delete(k)
      }
      const text = next.toString()
      router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false })
    },
    [params, router, pathname],
  )

  if (!me) return null
  if (!allowed || (isApiError(list.error) && list.error.status === 403)) return <ForbiddenView />

  const filtered = Boolean(filters.q || filters.status || filters.supplierId)

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        eyebrow="Purchasing"
        title="Purchase orders"
        description={
          total !== undefined
            ? `${total} ${total === 1 ? 'order' : 'orders'}${filtered ? ' match your filters' : ''}`
            : 'Order stock from suppliers and receive it into inventory.'
        }
        actions={
          <Link
            href="/purchase-orders/new"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-ember px-4 text-sm font-medium text-ink shadow-[0_0_0_1px_rgba(255,122,26,0.4),0_8px_24px_-8px_rgba(255,122,26,0.55)] transition-colors hover:bg-ember-soft"
          >
            <Plus aria-hidden className="size-4" />
            New purchase order
          </Link>
        }
      />

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <SearchInput
          id="po-search"
          label="Search purchase orders"
          value={filters.q}
          onChange={(q) => set({ q })}
          placeholder="Search number or supplier"
          className="md:max-w-xs"
        />
        <div className="grid grid-cols-2 gap-3 md:flex">
          <FilterSelect
            id="po-status"
            label="Status"
            value={filters.status}
            onChange={(status) => set({ status })}
            options={STATUS_OPTIONS}
            allLabel="All statuses"
            className="md:w-40"
          />
          <FilterSelect
            id="po-supplier"
            label="Supplier"
            value={filters.supplierId}
            onChange={(supplier) => set({ supplier })}
            options={suppliers.data ?? []}
            allLabel="All suppliers"
            className="md:w-52"
          />
        </div>
        {list.isError && !rows.length ? <ListError message={list.error.message} onRetry={() => void list.refetch()} /> : null}
      </div>

      <div ref={wrapperRef}>
        <VirtualTable
          caption="Purchase orders"
          columns={columns}
          data={rows}
          loading={list.isPending}
          fetching={list.isFetching}
          getRowId={(p) => p.id}
          onRowClick={(p) => router.push(`/purchase-orders/${encodeURIComponent(p.id)}`)}
          rowLabel={(p) => `Open ${p.number}`}
          rowHeight={56}
          minWidth={960}
          height="calc(100dvh - 300px)"
          emptyState={
            <>
              <ClipboardList aria-hidden className="size-7 text-mist" />
              <p className="mt-3 text-sm font-medium">{filtered ? 'No purchase orders match' : 'No purchase orders yet'}</p>
              <p className="mt-1 text-[13px] text-mist">
                {filtered ? 'Try another status or supplier.' : 'Create one to order stock from a supplier.'}
              </p>
            </>
          }
        />
      </div>
    </div>
  )
}
