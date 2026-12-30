'use client'

import { formatPKR, type ProductListItem } from '@/shared'
import { createColumnHelper } from '@tanstack/react-table'
import { FileSpreadsheet, Package, Plus, RefreshCw, Star, TriangleAlert } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Suspense, useEffect } from 'react'
import { Pagination } from '@/components/table/Pagination'
import { VirtualTable } from '@/components/table/VirtualTable'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { PageHeader } from '@/components/ui/PageHeader'
import { Thumb } from '@/features/catalog/ui'
import { useBrands } from '@/features/catalog/useBrands'
import { useCategories } from '@/features/catalog/useCategories'
import { useCatalogPermissions } from '@/features/catalog/usePermissions'
import { ProductFilters } from '@/features/products/ProductFilters'
import { StatusBadge } from '@/features/products/StatusBadge'
import { useProductListParams } from '@/features/products/useProductListParams'
import { PAGE_SIZE, useProductList } from '@/features/products/useProducts'
import { isApiError } from '@/lib/api'
import { formatDateTime, timeAgo } from '@/lib/format'

const col = createColumnHelper<ProductListItem>()

const columns = [
  col.display({
    id: 'photo',
    header: 'Photo',
    meta: { width: '72px', label: 'Photo' },
    cell: (info) => <Thumb url={info.row.original.image} alt="" size={44} />,
  }),
  col.accessor('name', {
    header: 'Name',
    enableSorting: false,
    meta: { width: 'minmax(220px, 2fr)' },
    cell: (info) => (
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate font-medium text-bone">{info.getValue()}</span>
        {info.row.original.featured ? <Star aria-label="Featured" className="size-3.5 shrink-0 fill-ember text-ember" /> : null}
      </span>
    ),
  }),
  col.accessor((p) => p.brand.name, {
    id: 'brand',
    header: 'Brand',
    enableSorting: false,
    meta: { width: 'minmax(100px, 0.8fr)' },
    cell: (info) => <span className="text-ice">{info.getValue()}</span>,
  }),
  col.accessor((p) => `${p.category.name} › ${p.subcategory.name}`, {
    id: 'category',
    header: 'Category',
    enableSorting: false,
    meta: { width: 'minmax(170px, 1.3fr)' },
    cell: (info) => (
      <span className="text-[13px] text-mist">
        {info.row.original.category.name} <span className="text-white/25">›</span>{' '}
        <span className="text-ice">{info.row.original.subcategory.name}</span>
      </span>
    ),
  }),
  col.accessor('status', {
    header: 'Status',
    enableSorting: false,
    meta: { width: '118px' },
    cell: (info) => <StatusBadge status={info.getValue()} />,
  }),
  col.accessor('priceFrom', {
    header: 'Price from',
    enableSorting: false,
    meta: { width: '130px', align: 'right' },
    cell: (info) => <span className="tabular-nums text-bone">{formatPKR(info.getValue())}</span>,
  }),
  col.accessor('stock', {
    header: 'Stock',
    enableSorting: false,
    meta: { width: '100px', align: 'right' },
    cell: (info) =>
      info.row.original.lowStock ? (
        <span className="inline-flex items-center gap-1 rounded-md bg-volt/10 px-1.5 py-0.5 tabular-nums text-volt" title="Low stock">
          <TriangleAlert aria-hidden className="size-3.5" />
          {info.getValue()}
          <span className="sr-only"> (low stock)</span>
        </span>
      ) : (
        <span className="tabular-nums text-ice">{info.getValue()}</span>
      ),
  }),
  col.accessor('variantCount', {
    header: 'Variants',
    enableSorting: false,
    meta: { width: '92px', align: 'right' },
    cell: (info) => <span className="tabular-nums text-ice">{info.getValue()}</span>,
  }),
  col.accessor('updatedAt', {
    header: 'Updated',
    enableSorting: false,
    meta: { width: '120px' },
    cell: (info) => (
      <time dateTime={info.getValue()} title={formatDateTime(info.getValue())} className="text-[13px] text-mist">
        {timeAgo(info.getValue())}
      </time>
    ),
  }),
]

function ProductsList() {
  const router = useRouter()
  const { me, canView, canEdit } = useCatalogPermissions()
  const { params, update, active } = useProductListParams()
  const list = useProductList(params, canView)
  const categories = useCategories(canView)
  const brands = useBrands(canView)

  const rows = list.data?.items ?? []
  const total = list.data?.total ?? 0
  const page = params.page ?? 1
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE))

  // A page past the end (rows deleted, or an old link) moves back to the last page that has rows
  useEffect(() => {
    if (list.data && !list.isPlaceholderData && page > lastPage) update({ page: lastPage })
  }, [list.data, list.isPlaceholderData, page, lastPage, update])

  const goTo = (next: number) => {
    update({ page: next })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (!me) return null
  if (!canView || (isApiError(list.error) && list.error.status === 403)) return <ForbiddenView />

  return (
    <div className="flex w-full flex-col gap-5">
      <PageHeader
        eyebrow="Catalog"
        title="Products"
        description={list.data ? `${total} ${total === 1 ? 'product' : 'products'}${active ? ' match' : ''}` : 'Laptops, PCs and displays.'}
        actions={
          canEdit ? (
            <>
              <Link
                href="/products/import"
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-4 text-sm font-medium text-bone transition-colors hover:border-white/20 hover:bg-white/[0.08]"
              >
                <FileSpreadsheet aria-hidden className="size-4" />
                Upload sheet
              </Link>
              <Link
                href="/products/new"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-ember px-4 text-sm font-medium text-ink shadow-[0_0_0_1px_rgba(255,122,26,0.4),0_8px_24px_-8px_rgba(255,122,26,0.55)] transition-colors hover:bg-ember-soft"
              >
                <Plus aria-hidden className="size-4" />
                New product
              </Link>
            </>
          ) : null
        }
      />

      <ProductFilters categories={categories.data?.items ?? []} brands={brands.data?.items ?? []} />

      {list.isError && !list.data ? (
        <div role="alert" className="flex items-center gap-3 text-sm text-ember-soft">
          <span>{list.error.message}</span>
          <Button size="sm" variant="secondary" icon={<RefreshCw aria-hidden className="size-3.5" />} onClick={() => void list.refetch()}>
            Retry
          </Button>
        </div>
      ) : null}

      <VirtualTable
        caption="Products"
        columns={columns}
        data={rows}
        loading={list.isPending}
        fetching={list.isFetching}
        getRowId={(p) => p.id}
        onRowClick={(p) => router.push(`/products/${p.id}`)}
        rowLabel={(p) => `Open ${p.name}`}
        rowHeight={64}
        minWidth={1120}
        height="auto"
        emptyState={
          active ? (
            <>
              <Package aria-hidden className="size-7 text-mist" />
              <p className="mt-3 text-sm font-medium">No products match</p>
              <p className="mt-1 text-[13px] text-mist">Try another search or clear the filters.</p>
            </>
          ) : (
            <>
              <Package aria-hidden className="size-7 text-mist" />
              <p className="mt-3 text-sm font-medium">No products yet</p>
              <p className="mt-1 text-[13px] text-mist">{canEdit ? 'Create your first laptop listing.' : 'A manager or the owner adds them.'}</p>
            </>
          )
        }
      />

      {list.data ? <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={goTo} disabled={list.isPlaceholderData} /> : null}
    </div>
  )
}

export default function ProductsPage() {
  return (
    <Suspense fallback={null}>
      <ProductsList />
    </Suspense>
  )
}
