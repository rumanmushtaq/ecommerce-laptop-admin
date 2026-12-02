'use client'

import { can, formatPKR, type CustomerListItem } from '@/shared'
import { createColumnHelper } from '@tanstack/react-table'
import { ChevronDown, Contact, X } from 'lucide-react'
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
import { formatDate, formatDateTime, timeAgo } from '@/lib/format'
import { AccountBadge } from './AccountBadge'
import { formatPhone } from './contact'
import { useCustomerList, type CustomerFilters } from './useCustomers'

const col = createColumnHelper<CustomerListItem>()

export const DEFAULT_SORT = 'totalSpent:desc'
export const SORT_OPTIONS = [
  { value: 'totalSpent:desc', label: 'Top spenders' },
  { value: 'orderCount:desc', label: 'Most orders' },
  { value: 'lastOrderAt:desc', label: 'Ordered most recently' },
  { value: 'name:asc', label: 'Name A–Z' },
  { value: 'createdAt:desc', label: 'Newest customers' },
  { value: 'createdAt:asc', label: 'Oldest customers' },
] as const

const ACCOUNT_OPTIONS = [
  { value: 'true', label: 'Has an account' },
  { value: 'false', label: 'Guests only' },
] as const

const columns = [
  col.accessor('name', {
    header: 'Name',
    enableSorting: false,
    meta: { width: 'minmax(170px, 1.2fr)' },
    cell: (info) => (
      <span className="block min-w-0">
        <span className="block truncate font-medium text-bone">{info.getValue()}</span>
        <span className="block truncate text-[11.5px] text-mist">Joined {formatDate(info.row.original.createdAt)}</span>
      </span>
    ),
  }),
  col.accessor('phone', {
    header: 'Phone',
    enableSorting: false,
    meta: { width: '140px' },
    cell: (info) => <span className="font-mono text-[13px] text-ice">{formatPhone(info.getValue())}</span>,
  }),
  col.accessor('email', {
    header: 'Email',
    enableSorting: false,
    meta: { width: 'minmax(180px, 1.2fr)' },
    cell: (info) => <span className="block truncate text-[13px] text-ice">{info.getValue() ?? <span className="text-mist">—</span>}</span>,
  }),
  col.accessor('hasAccount', {
    header: 'Account',
    enableSorting: false,
    meta: { width: '110px' },
    cell: (info) => <AccountBadge hasAccount={info.getValue()} />,
  }),
  col.accessor('orderCount', {
    header: 'Orders',
    enableSorting: false,
    meta: { width: '84px', align: 'right' },
    cell: (info) => <span className="text-ice tabular-nums">{info.getValue()}</span>,
  }),
  col.accessor('totalSpent', {
    header: 'Total spent',
    enableSorting: false,
    meta: { width: '140px', align: 'right' },
    cell: (info) => <span className="font-medium text-bone tabular-nums">{formatPKR(info.getValue())}</span>,
  }),
  col.accessor('lastOrderAt', {
    header: 'Last order',
    enableSorting: false,
    meta: { width: '130px' },
    cell: (info) => {
      const v = info.getValue()
      return v ? (
        <time dateTime={v} title={formatDateTime(v)} className="text-[13px] text-ice">
          {timeAgo(v)}
        </time>
      ) : (
        <span className="text-[13px] text-mist">Never</span>
      )
    },
  }),
]

function SortSelect({ value, onChange }: { value: string; onChange(v: string): void }) {
  return (
    <div className="relative md:w-56">
      <label htmlFor="customer-sort" className="sr-only">
        Sort customers
      </label>
      <select
        id="customer-sort"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full appearance-none rounded-lg border border-white/10 bg-graphite pr-9 pl-3.5 text-sm text-bone outline-none transition-[border-color,box-shadow] hover:border-white/20 focus-visible:border-ember/70 focus-visible:shadow-[0_0_0_3px_rgba(255,122,26,0.18)] focus-visible:outline-none"
      >
        {SORT_OPTIONS.map((o) => (
          <option key={o.value} value={o.value} className="bg-graphite">
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-mist" />
    </div>
  )
}

export function CustomersPage() {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'customers.view') : false
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const rawAccount = params.get('hasAccount')
  const rawSort = params.get('sort')
  const filters: CustomerFilters = {
    q: params.get('q')?.trim() ?? '',
    hasAccount: rawAccount === 'true' || rawAccount === 'false' ? rawAccount : '',
    sort: rawSort && SORT_OPTIONS.some((o) => o.value === rawSort) ? rawSort : DEFAULT_SORT,
  }
  const list = useCustomerList(filters, allowed)
  const rows = useMemo(() => flattenPages(list.data), [list.data])
  const total = pagesTotal(list.data)
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEndReached(wrapperRef, () => void list.fetchNextPage(), Boolean(list.hasNextPage) && !list.isFetchingNextPage && !list.isError, rows.length)

  const set = useCallback(
    (patch: Partial<Record<'q' | 'hasAccount' | 'sort', string>>) => {
      const next = new URLSearchParams(params.toString())
      for (const [k, v] of Object.entries(patch)) {
        if (v && !(k === 'sort' && v === DEFAULT_SORT)) next.set(k, v)
        else next.delete(k)
      }
      const text = next.toString()
      router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false })
    },
    [params, router, pathname],
  )

  if (!me) return null
  if (!allowed || (isApiError(list.error) && list.error.status === 403)) return <ForbiddenView />

  const filtered = Boolean(filters.q || filters.hasAccount)

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        eyebrow="Sales"
        title="Customers"
        description={
          total !== undefined
            ? `${total} ${total === 1 ? 'customer' : 'customers'}${filtered ? (total === 1 ? ' matches your filters' : ' match your filters') : ''}`
            : 'Everyone who has ordered, with or without an account.'
        }
      />

      <div className="flex flex-col gap-3 md:flex-row md:items-center" role="search" aria-label="Filter customers">
        <SearchInput
          id="customer-search"
          label="Search customers"
          value={filters.q}
          onChange={(q) => set({ q })}
          placeholder="Search name, phone or email"
          className="md:max-w-sm"
        />
        <div className="grid grid-cols-2 gap-3 md:flex md:flex-1 md:items-center">
          <FilterSelect
            id="customer-account"
            label="Account"
            value={filters.hasAccount}
            onChange={(hasAccount) => set({ hasAccount })}
            options={ACCOUNT_OPTIONS}
            allLabel="All customers"
            className="md:w-44"
          />
          <div className="md:ml-auto">
            <SortSelect value={filters.sort} onChange={(sort) => set({ sort })} />
          </div>
        </div>
        {filtered ? (
          <button
            type="button"
            onClick={() => set({ q: '', hasAccount: '' })}
            className="inline-flex h-10 items-center justify-center gap-1.5 self-start rounded-lg px-3 text-sm text-mist transition-colors hover:bg-white/[0.05] hover:text-bone md:self-auto"
          >
            <X aria-hidden className="size-4" />
            Clear filters
          </button>
        ) : null}
      </div>
      {list.isError && !rows.length ? <ListError message={list.error.message} onRetry={() => void list.refetch()} /> : null}

      <div ref={wrapperRef}>
        <VirtualTable
          caption="Customers"
          columns={columns}
          data={rows}
          loading={list.isPending}
          fetching={list.isFetching}
          getRowId={(c) => c.id}
          onRowClick={(c) => router.push(`/customers/${encodeURIComponent(c.id)}`)}
          rowLabel={(c) => `Open ${c.name}`}
          rowHeight={60}
          minWidth={1000}
          height="calc(100dvh - 290px)"
          emptyState={
            <>
              <Contact aria-hidden className="size-7 text-mist" />
              <p className="mt-3 text-sm font-medium">{filtered ? 'No customers match' : 'No customers yet'}</p>
              <p className="mt-1 text-[13px] text-mist">
                {filtered ? 'Try a phone number like 0300 1234567, or clear the filters.' : 'Customers appear here after their first order.'}
              </p>
            </>
          }
        />
      </div>
    </div>
  )
}
