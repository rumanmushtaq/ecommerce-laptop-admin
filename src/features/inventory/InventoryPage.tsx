'use client'

import { can, formatPKR, type InventoryRow } from '@/shared'
import { createColumnHelper } from '@tanstack/react-table'
import { clsx } from 'clsx'
import { AlertTriangle, Boxes, History, ImageOff, PackageX, SlidersHorizontal, TriangleAlert } from 'lucide-react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useMemo, useRef, useState } from 'react'
import { VirtualTable } from '@/components/table/VirtualTable'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { LazyImg } from '@/components/ui/LazyImg'
import { PageHeader } from '@/components/ui/PageHeader'
import { useMe } from '@/features/auth/useMe'
import { isApiError } from '@/lib/api'
import { AdjustStockDialog } from './AdjustStockDialog'
import { flattenPages, pagesTotal } from './cache'
import { HistoryDrawer } from './HistoryDrawer'
import { FilterSelect, ListError, SearchInput, StockLevel, SummaryCard } from './ui'
import { useEndReached } from './useEndReached'
import { useCategoryOptions, useInventoryList, useInventorySummary } from './useInventory'

const col = createColumnHelper<InventoryRow>()
const number = new Intl.NumberFormat('en-US')

function Thumb({ src }: { src: string | null }) {
  return src ? (
    <LazyImg src={src} alt="" className="size-10 rounded-lg border border-white/[0.08] bg-coal object-cover" />
  ) : (
    <span className="grid size-10 place-items-center rounded-lg border border-white/[0.08] bg-coal text-mist/60">
      <ImageOff aria-hidden className="size-4" />
    </span>
  )
}

/** Reads and writes the list filters in the URL (?q=&low=1&category=). */
function useFilters() {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const filters = {
    q: params.get('q')?.trim() ?? '',
    lowStock: params.get('low') === '1',
    categoryId: params.get('category') ?? '',
  }
  const set = useCallback(
    (patch: Partial<Record<'q' | 'low' | 'category', string>>) => {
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
  return { filters, set }
}

export function InventoryPage() {
  const { data: me } = useMe()
  const { filters, set } = useFilters()
  const list = useInventoryList(filters)
  const summary = useInventorySummary()
  const categories = useCategoryOptions()
  const [adjusting, setAdjusting] = useState<{ row: InventoryRow | null } | null>(null)
  const [viewing, setViewing] = useState<InventoryRow | null>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)

  const rows = useMemo(() => flattenPages(list.data), [list.data])
  const total = pagesTotal(list.data)
  const role = me?.role
  const canAdjust = role ? can(role, 'inventory.adjust') : false
  const canCost = role ? can(role, 'costs.view') : false
  const canPurchasing = role ? can(role, 'purchasing.manage') : false

  // Dialog and drawer show the freshest copy of their row (after an adjustment or a refetch)
  const fresh = (r: InventoryRow | null) => (r ? (rows.find((x) => x.variantId === r.variantId) ?? r) : null)

  useEndReached(
    wrapperRef,
    () => void list.fetchNextPage(),
    Boolean(list.hasNextPage) && !list.isFetchingNextPage && !list.isError,
    rows.length,
  )

  const columns = useMemo(
    () => [
      col.accessor('image', {
        header: '',
        enableSorting: false,
        meta: { width: '68px', label: 'Photo' },
        cell: (info) => <Thumb src={info.getValue()} />,
      }),
      col.accessor('sku', {
        header: 'SKU',
        enableSorting: false,
        meta: { width: 'minmax(170px, 1fr)' },
        cell: (info) => <span className="font-mono text-[12.5px] text-ice">{info.getValue()}</span>,
      }),
      col.accessor((r) => `${r.productName} › ${r.variantName}`, {
        id: 'product',
        header: 'Product › Variant',
        enableSorting: false,
        meta: { width: 'minmax(220px, 2fr)' },
        cell: (info) => (
          <span className="block truncate" title={info.getValue()}>
            <span className="font-medium text-bone">{info.row.original.productName}</span>
            <span className="text-mist"> › </span>
            <span className="text-ice">{info.row.original.variantName}</span>
          </span>
        ),
      }),
      col.accessor('category', {
        header: 'Category',
        enableSorting: false,
        meta: { width: 'minmax(120px, 0.9fr)' },
        cell: (info) => <span className="text-[13px] text-ice">{info.getValue()}</span>,
      }),
      col.accessor('stock', {
        header: 'Stock',
        enableSorting: false,
        meta: { width: '120px' },
        cell: (info) => <StockLevel stock={info.getValue()} lowStockAt={info.row.original.lowStockAt} />,
      }),
      col.accessor('lowStockAt', {
        header: 'Alert at',
        enableSorting: false,
        meta: { width: '90px', align: 'right' },
        cell: (info) => <span className="text-[13px] text-mist tabular-nums">{info.getValue()}</span>,
      }),
      ...(canCost
        ? [
            col.accessor('costPrice', {
              header: 'Cost',
              enableSorting: false,
              meta: { width: '120px', align: 'right' },
              cell: (info) => {
                const v = info.getValue()
                return <span className="text-[13px] text-ice tabular-nums">{v == null ? '—' : formatPKR(v)}</span>
              },
            }),
          ]
        : []),
      col.display({
        id: 'actions',
        header: 'Actions',
        meta: { width: canAdjust ? '196px' : '112px', align: 'right', label: 'Actions' },
        cell: (info) => {
          const r = info.row.original
          return (
            <span className="flex items-center justify-end gap-1.5">
              {canAdjust ? (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<SlidersHorizontal aria-hidden className="size-3.5" />}
                  aria-label={`Adjust stock for ${r.sku}`}
                  onClick={() => setAdjusting({ row: r })}
                >
                  Adjust
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                icon={<History aria-hidden className="size-3.5" />}
                aria-label={`History for ${r.sku}`}
                onClick={() => setViewing(r)}
              >
                History
              </Button>
            </span>
          )
        },
      }),
    ],
    [canAdjust, canCost],
  )

  if (!me) return null
  if (isApiError(list.error) && list.error.status === 403) return <ForbiddenView />

  const s = summary.data
  const filtered = Boolean(filters.q || filters.lowStock || filters.categoryId)

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        eyebrow="Catalog"
        title="Inventory"
        description={
          total !== undefined
            ? `${number.format(total)} ${total === 1 ? 'variant' : 'variants'}${filtered ? (total === 1 ? ' matches your filters' : ' match your filters') : ''}`
            : 'Stock for every product variant.'
        }
        actions={
          canAdjust ? (
            <Button icon={<SlidersHorizontal aria-hidden className="size-4" />} onClick={() => setAdjusting({ row: null })}>
              Adjust stock
            </Button>
          ) : null
        }
      />

      <section aria-label="Stock summary" className="grid grid-cols-3 gap-2 sm:gap-3">
        <SummaryCard
          label="Units in stock"
          icon={<Boxes className="size-4" />}
          loading={summary.isPending}
          value={s ? number.format(s.units) : '—'}
          hint={s ? `Across ${number.format(s.variants)} variants${s.partial ? ' (first 3,000)' : ''}` : undefined}
        />
        <SummaryCard
          label="Low on stock"
          tone="warn"
          icon={<TriangleAlert className="size-4" />}
          loading={summary.isPending}
          value={s ? number.format(s.low) : '—'}
          hint="At or below their alert level"
        />
        <SummaryCard
          label="Out of stock"
          tone="danger"
          icon={<PackageX className="size-4" />}
          loading={summary.isPending}
          value={s ? number.format(s.out) : '—'}
          hint="Can't be sold until restocked"
        />
      </section>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <SearchInput
          id="inventory-search"
          label="Search inventory"
          value={filters.q}
          onChange={(q) => set({ q })}
          placeholder="Search SKU, product or variant"
          className="md:max-w-sm"
        />
        <div className="flex gap-3">
          <FilterSelect
            id="inventory-category"
            label="Category"
            value={filters.categoryId}
            onChange={(category) => set({ category })}
            options={categories.data ?? []}
            allLabel="All categories"
            className="min-w-0 flex-1 md:w-48 md:flex-none"
          />
          <button
            type="button"
            aria-pressed={filters.lowStock}
            onClick={() => set({ low: filters.lowStock ? '' : '1' })}
            className={clsx(
              'inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors',
              filters.lowStock
                ? 'border-volt/40 bg-volt/10 text-volt'
                : 'border-white/10 bg-graphite text-ice hover:border-white/20 hover:text-bone',
            )}
          >
            <AlertTriangle aria-hidden className="size-4" />
            Low stock only
          </button>
        </div>
        {list.isError && !rows.length ? (
          <ListError message={list.error.message} onRetry={() => void list.refetch()} />
        ) : null}
      </div>

      <div ref={wrapperRef} className="flex flex-col gap-2">
        <VirtualTable
          caption="Inventory"
          columns={columns}
          data={rows}
          loading={list.isPending}
          fetching={list.isFetching}
          getRowId={(r) => r.variantId}
          rowHeight={60}
          minWidth={canCost ? 1060 : 940}
          height="calc(100dvh - 400px)"
          emptyState={
            <>
              <Boxes aria-hidden className="size-7 text-mist" />
              <p className="mt-3 text-sm font-medium">{filtered ? 'No variants match' : 'No variants yet'}</p>
              <p className="mt-1 text-[13px] text-mist">
                {filtered ? 'Try another search or clear the filters.' : 'Add products in the catalog to track their stock.'}
              </p>
            </>
          }
        />
        <p className="flex items-center justify-between gap-3 px-1 text-[12px] text-mist" aria-live="polite">
          <span>{total !== undefined ? `Showing ${number.format(rows.length)} of ${number.format(total)}` : ' '}</span>
          {list.isFetchingNextPage ? <span>Loading more…</span> : null}
          {list.isError && rows.length ? (
            <button type="button" className="text-ember hover:underline" onClick={() => void list.fetchNextPage()}>
              Couldn&apos;t load more. Retry
            </button>
          ) : null}
        </p>
      </div>

      {canAdjust ? (
        <AdjustStockDialog open={Boolean(adjusting)} row={fresh(adjusting?.row ?? null)} onClose={() => setAdjusting(null)} />
      ) : null}
      <HistoryDrawer row={fresh(viewing)} canOpenPurchases={canPurchasing} onClose={() => setViewing(null)} />
    </div>
  )
}
